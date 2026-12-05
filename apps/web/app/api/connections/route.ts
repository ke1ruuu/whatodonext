import { snapshot } from '@/lib/connections/store';
import { jsonResponse, safeError } from '@/lib/connections/http';
import { requireConnectionUser } from '@/lib/connections/auth';

export async function GET() {
  try { return jsonResponse(await snapshot(await requireConnectionUser())); }
  catch (error) { const failure = safeError(error); return jsonResponse({ error: failure.error }, failure.status); }
}
