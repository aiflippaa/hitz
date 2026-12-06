// Market reactions (flame, brick, skull, crown). One of each kind per wallet per market; tapping again removes it.
// No signature and no fee: the wallet address is a plain claim, so reactions are social, never money-bearing.
//   counts { session_ids: string[], wallet? } -> { counts: { [sessionId]: { flame, brick, skull, crown } }, mine: { [sessionId]: kind[] } }
//   toggle { session_id, kind, wallet }       -> { on, counts, mine } for that market
// market_reactions is public-read with no client write policy: every write happens here (service role).
// Rate limits: 20 toggles per wallet per minute (hitz_reaction_log) and 120 per IP per minute (in memory).
import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import bs58 from 'npm:bs58@5.0.0';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const fail = (error: string, status = 400, extra: Record<string, unknown> = {}) => json({ ok: false, error, ...extra }, status);

const KINDS = ['flame', 'brick', 'skull', 'crown'] as const;
type Kind = (typeof KINDS)[number];
const WALLET_LIMIT = 20;
const IP_LIMIT = 120;
const WINDOW_MS = 60_000;

const isPubkey = (s: unknown): s is string => {
  if (typeof s !== 'string') return false;
  try {
    return bs58.decode(s).length === 32;
  } catch {
    return false;
  }
};

const ipHits = new Map<string, number[]>();
function ipAllowed(ip: string): boolean {
  const now = Date.now();
  const list = (ipHits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= IP_LIMIT) {
    ipHits.set(ip, list);
    return false;
  }
  list.push(now);
  ipHits.set(ip, list);
  if (ipHits.size > 5000) ipHits.clear();
  return true;
}

const empty = () => ({ flame: 0, brick: 0, skull: 0, crown: 0 }) as Record<Kind, number>;

async function countsFor(sb: ReturnType<typeof createClient>, ids: string[]) {
  const out: Record<string, Record<Kind, number>> = Object.fromEntries(ids.map((i) => [i, empty()]));
  const { data, error } = await sb.rpc('hitz_reaction_counts', { ids });
  if (error) throw new Error(error.message);
  for (const r of (data ?? []) as { session_id: string; kind: Kind; n: number | string }[]) {
    if (out[r.session_id] && KINDS.includes(r.kind)) out[r.session_id][r.kind] = Number(r.n) || 0;
  }
  return out;
}

async function mineFor(sb: ReturnType<typeof createClient>, ids: string[], wallet: string) {
  const out: Record<string, Kind[]> = Object.fromEntries(ids.map((i) => [i, []]));
  const { data } = await sb.from('market_reactions').select('session_id,kind').eq('wallet', wallet).in('session_id', ids);
  for (const r of (data ?? []) as { session_id: string; kind: Kind }[]) out[r.session_id]?.push(r.kind);
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail('POST only.', 405);
  try {
    const ip = (req.headers.get('x-forwarded-for') ?? 'unknown').split(',')[0].trim();
    if (!ipAllowed(ip)) return fail('Too many reactions. Slow down for a minute.', 429, { code: 'RATE' });

    const p = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

    if (p.action === 'counts') {
      const ids = (Array.isArray(p.session_ids) ? p.session_ids : []).filter(isPubkey).slice(0, 60);
      if (!ids.length) return json({ ok: true, counts: {}, mine: {} });
      const counts = await countsFor(sb, ids);
      const mine = isPubkey(p.wallet) ? await mineFor(sb, ids, p.wallet) : {};
      return json({ ok: true, counts, mine });
    }

    if (p.action === 'toggle') {
      const { session_id: sid, kind, wallet } = p;
      if (!isPubkey(sid)) return fail('Bad market.');
      if (!isPubkey(wallet)) return fail('Connect your wallet to react.', 401);
      if (typeof kind !== 'string' || !KINDS.includes(kind as Kind)) return fail('Unknown reaction.');

      const since = new Date(Date.now() - WINDOW_MS).toISOString();
      const { count } = await sb.from('hitz_reaction_log').select('wallet', { count: 'exact', head: true }).eq('wallet', wallet).gte('at', since);
      if ((count ?? 0) >= WALLET_LIMIT) return fail('Too many reactions. Slow down for a minute.', 429, { code: 'RATE' });
      await sb.from('hitz_reaction_log').insert({ wallet });
      // Housekeeping: now and then drop log rows older than an hour.
      if (Math.random() < 0.02) await sb.from('hitz_reaction_log').delete().lt('at', new Date(Date.now() - 3_600_000).toISOString());

      const { data: existing } = await sb.from('market_reactions').select('kind').eq('session_id', sid).eq('kind', kind).eq('wallet', wallet).maybeSingle();
      let on: boolean;
      if (existing) {
        const { error } = await sb.from('market_reactions').delete().eq('session_id', sid).eq('kind', kind).eq('wallet', wallet);
        if (error) return fail(error.message, 500);
        on = false;
      } else {
        const { error } = await sb.from('market_reactions').insert({ session_id: sid, kind, wallet });
        if (error && !/duplicate|unique/i.test(error.message)) return fail(error.message, 500);
        on = true;
      }
      const counts = (await countsFor(sb, [sid]))[sid];
      const mine = (await mineFor(sb, [sid], wallet))[sid];
      return json({ ok: true, on, counts, mine });
    }

    return fail('Unknown action.');
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e), 500);
  }
});
