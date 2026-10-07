import 'server-only';
import { z } from 'zod';
import { githubConfig } from './config';
import { digest, seal, secret, unseal } from './security';
import { ConnectionError, connectionDb, rateLimit } from './store';
import { githubAuthorizationUrl, githubIdentity, githubRepository, githubRequest, tokenResponse } from './github-api';
import type { Repository } from './types';

export async function beginGitHub(userId: string, privateAccess: boolean): Promise<string> {
  const config = githubConfig();
  await rateLimit(`github-start:${userId}`, 10);
  const state = secret(), verifier = secret();
  const sql = connectionDb();
  await sql`DELETE FROM connection_oauth_states WHERE expires_at <= NOW()`;
  await sql`INSERT INTO connection_oauth_states (state_hash, user_id, verifier_encrypted, expires_at)
    VALUES (${digest(state)}, ${userId}, ${seal(verifier, config.key, `oauth:${userId}`)}, NOW() + INTERVAL '10 minutes')`;
  return githubAuthorizationUrl(config, state, verifier, privateAccess);
}

/** Claim once; retain the attempt until persistence so disconnect can cancel it. */
export async function completeGitHub(userId: string, code: string | null, state: string): Promise<'connected' | 'cancelled'> {
  if (!/^[\w-]{43}$/.test(state)) throw new ConnectionError('Authorization expired. Connect GitHub again.');
  const sql = connectionDb();
  const config = githubConfig();
  const rows = await sql`UPDATE connection_oauth_states SET claimed = TRUE
    WHERE state_hash = ${digest(state)} AND user_id = ${userId} AND expires_at > NOW() AND NOT claimed
    RETURNING verifier_encrypted`;
  if (!rows.length) throw new ConnectionError('Authorization expired. Connect GitHub again.');
  if (!code) {
    await sql`DELETE FROM connection_oauth_states WHERE state_hash = ${digest(state)} AND user_id = ${userId}`;
    return 'cancelled';
  }
  if (code.length > 512) throw new ConnectionError('Invalid authorization code.');
  const verifier = unseal(rows[0].verifier_encrypted, config.key, `oauth:${userId}`);
  const response = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: config.clientId, client_secret: config.clientSecret, code,
      redirect_uri: config.callback, code_verifier: verifier }),
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new ConnectionError('GitHub authorization failed. Please connect again.');
  const token = tokenResponse(await response.json());
  const identity = githubIdentity.parse(await githubRequest('/user', token.token));
  const saved = await sql`WITH authorized AS (
    DELETE FROM connection_oauth_states WHERE state_hash = ${digest(state)} AND user_id = ${userId} AND claimed AND expires_at > NOW()
    RETURNING user_id
  ) INSERT INTO github_connections (user_id, login, account_id, token_encrypted, scopes, expires_at, checked_at)
    SELECT user_id, ${identity.login}, ${String(identity.id)}, ${seal(token.token, config.key, `github:${userId}`)}, ${token.scopes}, ${token.expiresAt}, NOW() FROM authorized
    ON CONFLICT (user_id) DO UPDATE SET login = EXCLUDED.login, account_id = EXCLUDED.account_id,
      token_encrypted = EXCLUDED.token_encrypted, scopes = EXCLUDED.scopes, expires_at = EXCLUDED.expires_at,
      repositories = '[]'::jsonb, status = 'connected', checked_at = NOW(), updated_at = NOW() RETURNING user_id`;
  if (!saved.length) throw new ConnectionError('GitHub authorization expired or was disconnected. Connect again.');
  return 'connected';
}

async function credential(userId: string) {
  const sql = connectionDb();
  const rows = await sql`SELECT token_encrypted, expires_at, account_id, status FROM github_connections WHERE user_id = ${userId}`;
  if (!rows.length) throw new ConnectionError('Connect GitHub first.', 404);
  if (rows[0].status === 'reconnect' || (rows[0].expires_at && new Date(rows[0].expires_at).getTime() <= Date.now())) {
    throw new ConnectionError('Reconnect GitHub to renew access.', 401);
  }
  return { token: unseal(rows[0].token_encrypted, githubConfig().key, `github:${userId}`), accountId: rows[0].account_id,
    encrypted: rows[0].token_encrypted };
}

async function withCredential<T>(userId: string, operation: (token: string, accountId: string, encrypted: string) => Promise<T>): Promise<T> {
  const saved = await credential(userId);
  try { return await operation(saved.token, saved.accountId, saved.encrypted); }
  catch (error) {
    if (error instanceof ConnectionError && error.status === 401) {
      const sql = connectionDb();
      await sql`UPDATE github_connections SET status = 'reconnect'
        WHERE user_id = ${userId} AND token_encrypted = ${saved.encrypted}`;
    }
    throw error;
  }
}

export async function checkGitHub(userId: string): Promise<void> {
  await rateLimit(`github-check:${userId}`, 10);
  await withCredential(userId, async (token, accountId, encrypted) => {
    const identity = githubIdentity.parse(await githubRequest('/user', token));
    if (String(identity.id) !== accountId) throw new ConnectionError('GitHub account changed. Reconnect to confirm the account.', 401);
    const sql = connectionDb();
    await sql`UPDATE github_connections SET login = ${identity.login}, checked_at = NOW(), status = 'connected'
      WHERE user_id = ${userId} AND token_encrypted = ${encrypted}`;
  });
}

export async function listRepositories(userId: string, page: number): Promise<{ repositories: Repository[]; hasMore: boolean }> {
  z.number().int().min(1).max(100).parse(page);
  await rateLimit(`github-list:${userId}`, 30);
  return withCredential(userId, async token => {
    const repositories = z.array(githubRepository).parse(await githubRequest(`/user/repos?per_page=100&sort=updated&page=${page}`, token));
    return { repositories, hasMore: repositories.length === 100 && page < 100 };
  });
}

export async function saveRepositories(userId: string, ids: number[]): Promise<void> {
  const selected = [...new Set(z.array(z.number().int().positive()).max(50).parse(ids))];
  await rateLimit(`github-save:${userId}`, 10);
  await withCredential(userId, async (token, _accountId, encrypted) => {
    const repositories: Repository[] = [];
    // Verify each choice at GitHub; the browser cannot invent a repository DTO.
    for (let i = 0; i < selected.length; i += 5) {
      repositories.push(...await Promise.all(selected.slice(i, i + 5).map(async id =>
        githubRepository.parse(await githubRequest(`/repositories/${id}`, token)))));
    }
    const sql = connectionDb();
    const rows = await sql`UPDATE github_connections SET repositories = ${JSON.stringify(repositories)}::jsonb, updated_at = NOW()
      WHERE user_id = ${userId} AND token_encrypted = ${encrypted} RETURNING user_id`;
    if (!rows.length) throw new ConnectionError('The connection changed. Reload and select repositories again.');
  });
}

export async function disconnectGitHub(userId: string): Promise<void> {
  const sql = connectionDb();
  // Remove local access even if GitHub is unreachable. The UI links to GitHub's
  // authorized-apps page for provider-side revocation, explicitly.
  await sql.transaction([
    sql`DELETE FROM connection_oauth_states WHERE user_id = ${userId}`,
    sql`DELETE FROM github_connections WHERE user_id = ${userId}`,
  ]);
}
