import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

// Pure primitives: callers supply keys and account-bound context. Only the
// server-only connection modules load deployment secrets.
function encryptionKey(value: string): Buffer {
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32 || key.toString('base64') !== value) {
    throw new Error('Connections need a valid 32-byte encryption key.');
  }
  return key;
}

export function seal(value: string, key: string, context: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(key), iv);
  cipher.setAAD(Buffer.from(context));
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
}

export function unseal(value: string, key: string, context: string): string {
  const [version, iv, tag, data, extra] = value.split('.');
  if (version !== 'v1' || !iv || !tag || !data || extra !== undefined) throw new Error('Invalid encrypted credential.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(key), Buffer.from(iv, 'base64url'));
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}

export function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function secret(): string { return randomBytes(32).toString('base64url'); }

export function normalizeCode(value: string): string {
  const code = value.trim().replaceAll('-', '').toUpperCase();
  if (!/^[A-F0-9]{12}$/.test(code)) throw new Error('Enter the 12-character code shown in your terminal.');
  return code;
}

export function validateEncryptionKey(value: string): boolean {
  try { encryptionKey(value); return true; } catch { return false; }
}
