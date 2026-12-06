// Betting timer per market (UI countdown only; the onchain program accepts bets until the ripper locks).
//   set { rip, durationSecs } -> stores a whole number of seconds from 1 minute to 24 hours, once, only for a real, still-OPEN rip created in the last 10 minutes.
//   get { rips: string[] }    -> { timers: { [rip]: durationSecs } }
import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import bs58 from 'npm:bs58@5.0.0';

const PROGRAM_ID = 'Bg9ft6e39EqEZ8xz1fizuUZx8tFdm7UDtrTKc7YDUVGa';
const DEVNET_RPC = Deno.env.get('HELIUS_RPC_DEVNET') ?? '';
const MIN_DURATION = 60;
const MAX_DURATION = 24 * 60 * 60;
const validDuration = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= MIN_DURATION && n <= MAX_DURATION;
const SET_WINDOW_SEC = 10 * 60;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const isPubkey = (s: unknown): s is string => {
  if (typeof s !== 'string') return false;
  try {
    return bs58.decode(s).length === 32;
  } catch {
    return false;
  }
};

async function sha8(s: string) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).slice(0, 8);
}

/** Open (status 0) rip account of the HITZ program, with its creation time; null if it is anything else. */
async function openRipCreatedAt(address: string): Promise<number | null> {
  const res = await fetch(DEVNET_RPC, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [address, { encoding: 'base64', commitment: 'confirmed' }] }),
  });
  const acc = (await res.json())?.result?.value as { owner: string; data: [string, string] } | null;
  if (!acc || acc.owner !== PROGRAM_ID) return null;
  const data = Uint8Array.from(atob(acc.data[0]), (c) => c.charCodeAt(0));
  const disc = await sha8('account:Rip');
  if (!disc.every((b, i) => data[i] === b)) return null;
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let o = 8 + 8 + 32; // discriminator, id, ripper
  const nameLen = dv.getUint32(o, true);
  o += 4 + nameLen + 8 + 8; // pack name, pack price, chase threshold
  const status = data[o];
  o += 1;
  const createdAt = Number(dv.getBigInt64(o, true));
  return status === 0 ? createdAt : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'POST only.' }, 405);
  try {
    const p = (await req.json()) as Record<string, unknown>;
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

    if (p.action === 'get') {
      const rips = Array.isArray(p.rips) ? p.rips.filter(isPubkey).slice(0, 100) : [];
      if (!rips.length) return json({ ok: true, timers: {} });
      const { data } = await sb.from('market_timers').select('rip,duration_secs').in('rip', rips);
      return json({ ok: true, timers: Object.fromEntries((data ?? []).map((r: { rip: string; duration_secs: number }) => [r.rip, r.duration_secs])) });
    }

    if (p.action === 'set') {
      const { rip, durationSecs } = p;
      if (!isPubkey(rip) || !validDuration(durationSecs)) return json({ ok: false, error: 'Bad rip, or a duration outside 1 minute to 24 hours.' }, 400);
      const createdAt = await openRipCreatedAt(rip);
      if (createdAt == null) return json({ ok: false, error: 'Rip not found or no longer open.' }, 409);
      if (Date.now() / 1000 - createdAt > SET_WINDOW_SEC) return json({ ok: false, error: 'Too late to set a timer for this rip.' }, 409);
      // First write wins; the timer can't be changed afterwards.
      const { error } = await sb.from('market_timers').upsert({ rip, duration_secs: durationSecs }, { onConflict: 'rip', ignoreDuplicates: true });
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true });
    }

    return json({ ok: false, error: 'Unknown action.' }, 400);
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
