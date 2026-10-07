import './helpers/connection-loader.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
const { githubAuthorizationUrl, githubRequest, tokenResponse } = await import('../lib/connections/github-api.ts');

test('GitHub authorization uses PKCE and only requests private access explicitly', () => {
  const config = { clientId: 'client', callback: 'https://example.com/api/connections/github/callback' };
  const url = new URL(githubAuthorizationUrl(config, 'state', 'verifier', false));
  assert.equal(url.origin, 'https://github.com');
  assert.equal(url.searchParams.get('scope'), 'read:user');
  assert.equal(url.searchParams.get('state'), 'state');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.notEqual(url.searchParams.get('code_challenge'), 'verifier');
  assert.equal(new URL(githubAuthorizationUrl(config, 'state', 'verifier', true)).searchParams.get('scope'), 'read:user repo');
});

test('GitHub API errors never reflect provider response bodies or credentials', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('sensitive-provider-detail', { status: 401 }));
  await assert.rejects(githubRequest('/user', 'secret'), error => error.message.includes('Reconnect') && !error.message.includes('sensitive'));
});

test('GitHub requests remain on the fixed API origin and do not follow redirects', async t => {
  let request;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    request = { url, options }; return Response.json({ login: 'person' });
  });
  assert.deepEqual(await githubRequest('/user', 'secret'), { login: 'person' });
  assert.equal(request.url, 'https://api.github.com/user');
  assert.equal(request.options.redirect, 'error');
  await assert.rejects(githubRequest('https://evil.test', 'secret'));
});

test('token responses reject missing tokens and preserve actual scope/expiry', () => {
  assert.throws(() => tokenResponse({ error: 'bad_verification_code' }));
  const token = tokenResponse({ access_token: 'abc', token_type: 'bearer', scope: 'read:user,repo', expires_in: 60 }, 1_000);
  assert.deepEqual(token.scopes, ['read:user', 'repo']);
  assert.equal(token.expiresAt, new Date(61_000).toISOString());
  assert.equal(tokenResponse({ access_token: 'abc', token_type: 'bearer' }).expiresAt, null);
});
