import 'server-only';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { ConnectionError } from './store';

export function githubAuthorizationUrl(config: { clientId: string; callback: string }, state: string, verifier: string, privateAccess: boolean): string {
  const url = new URL('https://github.com/login/oauth/authorize');
  url.search = new URLSearchParams({
    client_id: config.clientId, redirect_uri: config.callback, state,
    scope: privateAccess ? 'read:user repo' : 'read:user',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString();
  return url.toString();
}

export async function githubRequest(path: string, token: string): Promise<unknown> {
  if (!path.startsWith('/') || path.startsWith('//')) throw new ConnectionError('Invalid GitHub request.');
  let response: Response;
  try {
    response = await fetch(`https://api.github.com${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12_000),
    });
  } catch { throw new ConnectionError('GitHub did not respond. Try again.', 502); }
  if (response.status === 401) throw new ConnectionError('Reconnect GitHub to renew access.', 401);
  if (response.status === 403 || response.status === 429) throw new ConnectionError('GitHub restricted this request. Check account access or try again later.', 403);
  if (!response.ok) throw new ConnectionError('GitHub could not complete this request. Check your repository access.', 502);
  return response.json();
}

export function tokenResponse(value: unknown, now = Date.now()) {
  const parsed = z.object({
    access_token: z.string().min(1), token_type: z.string().refine(value => value.toLowerCase() === 'bearer'),
    scope: z.string().optional(), expires_in: z.number().positive().optional(),
  }).safeParse(value);
  if (!parsed.success) throw new ConnectionError('GitHub authorization could not be completed. Please connect again.');
  return {
    token: parsed.data.access_token,
    scopes: (parsed.data.scope || '').split(/[ ,]+/).filter(Boolean),
    expiresAt: parsed.data.expires_in ? new Date(now + parsed.data.expires_in * 1000).toISOString() : null,
  };
}

export const githubIdentity = z.object({ id: z.number().int().positive(), login: z.string().min(1).max(100) });
export const githubRepository = z.object({ id: z.number().int().positive(), full_name: z.string(), private: z.boolean() })
  .transform(repo => ({ id: repo.id, name: repo.full_name, private: repo.private }));
