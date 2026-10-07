import { z } from 'zod';
import { startPairing, pollPairing, heartbeat, finishCheck, checkResult } from '@/lib/connections/connector';
import { jsonResponse, safeError, smallJson } from '@/lib/connections/http';
import { ConnectionError } from '@/lib/connections/store';

export async function POST(request: Request, context: { params: Promise<{ operation: string }> }) {
  try {
    // The connector is a CLI, not a browser client. Do not expose its protocol
    // as a cross-origin browser bridge to somebody else's terminal.
    if (request.headers.has('origin')) throw new ConnectionError('Use the connector CLI for this request.', 403);
    const { operation } = await context.params;
    const input = await smallJson(request);
    if (operation === 'pair') {
      const { name } = z.object({ name: z.string() }).parse(input);
      // Global limiting remains effective even behind an untrusted forwarded IP.
      const source = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
      return jsonResponse(await startPairing(name, source));
    }
    if (operation === 'poll') {
      const { deviceSecret } = z.object({ deviceSecret: z.string() }).parse(input);
      return jsonResponse(await pollPairing(deviceSecret));
    }
    const token = request.headers.get('authorization')?.match(/^Bearer ([\w-]{43})$/)?.[1];
    if (!token) throw new ConnectionError('A connector credential is required.', 401);
    if (operation === 'heartbeat') return jsonResponse(await heartbeat(token));
    if (operation === 'result') {
      const { id, result } = z.object({ id: z.string().uuid(), result: checkResult }).parse(input);
      await finishCheck(token, id, result);
      return jsonResponse({ ok: true });
    }
    return jsonResponse({ error: 'Unknown connector operation.' }, 404);
  } catch (error) { const failure = safeError(error); return jsonResponse({ error: failure.error }, failure.status); }
}
