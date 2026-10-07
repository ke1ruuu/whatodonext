import { appOrigin } from '@/lib/connections/config';
import { completeGitHub } from '@/lib/connections/github';
import { requireConnectionUser } from '@/lib/connections/auth';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  let result = 'failed';
  try {
    const userId = await requireConnectionUser();
    result = await completeGitHub(userId, params.has('error') ? null : params.get('code'), params.get('state') || '');
  } catch { /* Only a fixed status crosses the redirect. No provider errors or tokens. */ }
  let origin: string;
  try { origin = appOrigin(); } catch { return new Response('Connections application URL is not configured.', { status: 503 }); }
  return new Response(null, { status: 303, headers: {
    Location: `${origin}/space/settings?section=connections&github=${result}`,
    'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
  } });
}
