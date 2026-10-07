import 'server-only';
import { validateEncryptionKey } from './security';

export function appOrigin(): string {
  const raw = process.env.CONNECTIONS_APP_URL || (process.env.NODE_ENV === 'development' ? 'http://localhost:3000' : '');
  const url = new URL(raw);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && local))) {
    throw new Error('CONNECTIONS_APP_URL must be an HTTPS origin (HTTP is allowed on localhost).');
  }
  return url.origin;
}

export function githubSetup(): string[] {
  const missing: string[] = [];
  if (!process.env.DATABASE_URL) missing.push('Database');
  if (!process.env.GITHUB_CONNECTION_CLIENT_ID || !process.env.GITHUB_CONNECTION_CLIENT_SECRET) missing.push('GitHub OAuth app');
  if (!validateEncryptionKey(process.env.CONNECTIONS_ENCRYPTION_KEY || '')) missing.push('Credential encryption');
  try { appOrigin(); } catch { missing.push('Application URL'); }
  return missing;
}

export function githubConfig() {
  if (githubSetup().length) throw new Error('GitHub setup is incomplete. Follow the deployment guide in docs/CONNECTIONS.md.');
  return {
    clientId: process.env.GITHUB_CONNECTION_CLIENT_ID!,
    clientSecret: process.env.GITHUB_CONNECTION_CLIENT_SECRET!,
    key: process.env.CONNECTIONS_ENCRYPTION_KEY!,
    callback: `${appOrigin()}/api/connections/github/callback`,
  };
}
