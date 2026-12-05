import 'server-only';
import { z } from 'zod';
import { ConnectionError } from './store';

export function safeError(error: unknown): { error: string; status: number } {
  if (error instanceof ConnectionError) return { error: error.message, status: error.status };
  if (error instanceof z.ZodError) return { error: error.issues[0]?.message || 'Check the form and try again.', status: 400 };
  return { error: 'Could not complete the connection request. Check setup and try again.', status: 503 };
}

export function jsonResponse(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}

export async function smallJson(request: Request): Promise<unknown> {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new ConnectionError('Expected JSON.', 415);
  const reader = request.body?.getReader();
  if (!reader) throw new ConnectionError('Missing request body.');
  let size = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 8192) { await reader.cancel(); throw new ConnectionError('Request too large.', 413); }
    chunks.push(value);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new ConnectionError('Invalid JSON.'); }
}
