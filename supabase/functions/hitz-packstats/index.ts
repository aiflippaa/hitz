// Pack stats from HITZ's own settled markets (settled_rips, source = onchain), plus reaction totals per pack.
//   stats {} -> { stats: { [packId]: PackStats } }   (cached 30s per instance)
// PackStats: rips, hits, chases, hitRate (0..1), avgValue, avgPrice, best, last (5 newest pulls), reactions, reactionTotal.
import { createClient } from 'npm:@supabase/supabase-js@2.57.4';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const KINDS = ['flame', 'brick', 'skull', 'crown'] as const;
type Kind = (typeof KINDS)[number];

interface Row {
  session_id: string;
  pack_id: string | null;
  pack_price: number | string;
  card_name: string;
  card_grade: string | null;
  card_image: string | null;
  card_value: number | string;
  hit: boolean;
  chase: boolean;
  settled_at: string;
}
interface Pull {
  session_id: string;
  name: string;
  grade: string | null;
  image: string | null;
  value: number;
  hit: boolean;
  chase: boolean;
  at: string;
}

let cache: { at: number; stats: Record<string, unknown> } | null = null;

async function build() {
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const rows: Row[] = [];
  // PostgREST caps a page at 1000 rows: read newest first, up to 5 pages.
  for (let page = 0; page < 5; page++) {
    const { data, error } = await sb
      .from('settled_rips')
      .select('session_id,pack_id,pack_price,card_name,card_grade,card_image,card_value,hit,chase,settled_at')
      .eq('source', 'onchain')
      .not('pack_id', 'is', null)
      .order('settled_at', { ascending: false })
      .range(page * 1000, page * 1000 + 999);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as Row[]));
    if ((data ?? []).length < 1000) break;
  }

  const rx: Record<string, Record<Kind, number>> = {};
  const { data: rxRows } = await sb.rpc('hitz_pack_reaction_counts');
  for (const r of (rxRows ?? []) as { pack_id: string; kind: Kind; n: number | string }[]) {
    if (!KINDS.includes(r.kind)) continue;
    (rx[r.pack_id] ??= { flame: 0, brick: 0, skull: 0, crown: 0 })[r.kind] = Number(r.n) || 0;
  }

  const by = new Map<string, Row[]>();
  for (const r of rows) {
    if (!r.pack_id) continue;
    const l = by.get(r.pack_id);
    if (l) l.push(r);
    else by.set(r.pack_id, [r]);
  }

  const stats: Record<string, unknown> = {};
  for (const [packId, list] of by) {
    const pull = (r: Row): Pull => ({ session_id: r.session_id, name: r.card_name, grade: r.card_grade, image: r.card_image, value: Number(r.card_value) || 0, hit: r.hit, chase: r.chase, at: r.settled_at });
    const pulls = list.map(pull);
    const n = pulls.length;
    const best = pulls.reduce((a, b) => (b.value > a.value ? b : a), pulls[0]);
    const reactions = rx[packId] ?? { flame: 0, brick: 0, skull: 0, crown: 0 };
    stats[packId] = {
      rips: n,
      hits: pulls.filter((p) => p.hit).length,
      chases: pulls.filter((p) => p.chase).length,
      hitRate: n ? pulls.filter((p) => p.hit).length / n : 0,
      avgValue: n ? pulls.reduce((s, p) => s + p.value, 0) / n : 0,
      avgPrice: n ? list.reduce((s, r) => s + (Number(r.pack_price) || 0), 0) / n : 0,
      best,
      last: pulls.slice(0, 5),
      reactions,
      reactionTotal: KINDS.reduce((s, k) => s + reactions[k], 0),
    };
  }
  return stats;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'POST only.' }, 405);
  try {
    if (!cache || Date.now() - cache.at > 30_000) cache = { at: Date.now(), stats: await build() };
    return json({ ok: true, stats: cache.stats });
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
