/**
 * GET /api/keepalive
 *
 * Called once a day by Vercel Cron (see vercel.json) so the Supabase project
 * keeps seeing activity and is not paused for inactivity on the free plan.
 * It calls the public.keepalive() database function, which only updates a
 * single heartbeat timestamp and touches no user data.
 *
 * If CRON_SECRET is set in Vercel, Vercel sends it as a Bearer token and
 * other callers are refused.
 */
export const config = { runtime: 'edge' };

// Vercel provides process.env in edge functions; declared here so no Node types are needed.
declare const process: { env: Record<string, string | undefined> };

export default async function handler(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const key = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !key) {
    return Response.json({ ok: false, error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const res = await fetch(`${url}/rest/v1/rpc/keepalive`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 200);
      return Response.json({ ok: false, status: res.status, detail }, { status: 502 });
    }
    const lastSeen = await res.json();
    return Response.json({ ok: true, lastSeen }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof Error ? e.message : 'Request failed' }, { status: 502 });
  }
}
