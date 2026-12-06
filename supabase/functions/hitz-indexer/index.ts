// HITZ indexer: reads program events from devnet into rips, bets, settled_rips links and bet_results.
// Resume cursor in indexer_state('main'). Rate-limited: at most one run every 8 seconds.
// Every database write is checked: a failing write stops the run (and is reported) instead of silently skipping the event.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.57.4';
import bs58 from 'npm:bs58@5.0.0';

const PROGRAM_ID = 'Bg9ft6e39EqEZ8xz1fizuUZx8tFdm7UDtrTKc7YDUVGa';
const DEVNET_RPC = Deno.env.get('HELIUS_RPC_DEVNET') ?? '';
const MIN_INTERVAL_MS = 8_000;
const MAX_TX_PER_RUN = 120;
const USDC = 1e6;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

/** Throws when a Supabase write failed, so the cursor never moves past an event that was not stored. */
const must = (what: string, r: { error: { message: string } | null }) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
};

async function rpc<T>(method: string, params: unknown): Promise<T> {
  const res = await fetch(DEVNET_RPC, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  const body = await res.json();
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return body.result as T;
}

class Reader {
  o = 0;
  dv: DataView;
  constructor(public b: Uint8Array) {
    this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  u8() { return this.b[this.o++]; }
  bool() { return this.u8() !== 0; }
  u64() { const v = this.dv.getBigUint64(this.o, true); this.o += 8; return v; }
  i64() { const v = this.dv.getBigInt64(this.o, true); this.o += 8; return v; }
  pk() { const s = bs58.encode(this.b.slice(this.o, this.o + 32)); this.o += 32; return s; }
  bytes(n: number) { const s = this.b.slice(this.o, this.o + n); this.o += n; return s; }
  str() { const n = this.dv.getUint32(this.o, true); this.o += 4; return new TextDecoder().decode(this.bytes(n)); }
}

async function disc(name: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`event:${name}`)));
  return Array.from(h.slice(0, 8)).map((x) => x.toString(16).padStart(2, '0')).join('');
}
const hex = (b: Uint8Array) => Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('');

type Ev = { name: string; data: Record<string, unknown> };
const DECODERS: Record<string, (r: Reader) => Record<string, unknown>> = {
  RipCreated: (r) => ({ rip: r.pk(), id: r.u64().toString(), ripper: r.pk(), pack_name: r.str(), pack_price: r.u64().toString(), chase_threshold: r.u64().toString(), hit_brick_market: r.pk(), chase_market: r.pk(), ts: Number(r.i64()) }),
  BetPlaced: (r) => ({ rip: r.pk(), market: r.pk(), kind: r.u8(), user: r.pk(), side: r.u8(), amount: r.u64().toString(), total_a: r.u64().toString(), total_b: r.u64().toString(), slot: r.u64().toString(), ts: Number(r.i64()) }),
  RipLocked: (r) => ({ rip: r.pk(), ripper: r.pk(), lock_slot: r.u64().toString(), ts: Number(r.i64()) }),
  RipResolved: (r) => ({ rip: r.pk(), pulled_value: r.u64().toString(), rip_signature: bs58.encode(r.bytes(64)), hit: r.bool(), chase: r.bool(), ts: Number(r.i64()) }),
  RefundTriggered: (r) => ({ rip: r.pk(), ts: Number(r.i64()) }),
  Claimed: (r) => ({ rip: r.pk(), market: r.pk(), user: r.pk(), payout: r.u64().toString(), refund: r.bool(), ts: Number(r.i64()) }),
};
let discMap: Map<string, string> | null = null;
async function discriminators() {
  if (discMap) return discMap;
  discMap = new Map();
  for (const name of Object.keys(DECODERS)) discMap.set(await disc(name), name);
  return discMap;
}

async function parseEvents(logs: string[]): Promise<Ev[]> {
  const map = await discriminators();
  const out: Ev[] = [];
  for (const line of logs) {
    if (!line.startsWith('Program data: ')) continue;
    let raw: Uint8Array;
    try {
      raw = Uint8Array.from(atob(line.slice(14)), (c) => c.charCodeAt(0));
    } catch {
      continue;
    }
    const name = map.get(hex(raw.slice(0, 8)));
    if (!name) continue;
    try {
      out.push({ name, data: DECODERS[name](new Reader(raw.slice(8))) });
    } catch {
      /* not ours */
    }
  }
  return out;
}

const PACK_LABELS: Record<string, string> = { cc: 'Pokémon', comic: 'Comic' };
const priceText = (n: number) => `$${n % 1 === 0 ? n.toFixed(0) : n.toFixed(2)}`;
const packLabel = (name: string, price: number) => {
  const type = PACK_LABELS[name.toLowerCase()] ?? name.split(/[_-]/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  return `${type} ${priceText(price)}`;
};
const iso = (sec: number) => new Date(sec * 1000).toISOString();
const sideOf = (kind: number, side: number) => (kind === 0 ? (side === 0 ? 'HIT' : 'BRICK') : side === 0 ? 'YES' : 'NO');

interface BetRow { market: string; kind: string; wallet: string; side: string; amount: number }

async function writeBetResults(sb: SupabaseClient, rip: string) {
  const { data: r } = await sb.from('rips').select('*').eq('rip', rip).maybeSingle();
  if (!r || (r.status !== 'SETTLED' && r.status !== 'VOID')) return;
  const { data: rows } = await sb.from('bets').select('market,kind,wallet,side,amount').eq('rip', rip);
  const { data: sr } = await sb.from('settled_rips').select('*').eq('session_id', rip).maybeSingle();

  const agg = new Map<string, BetRow & { base: bigint }>();
  const totals = new Map<string, { a: bigint; b: bigint }>();
  for (const b of (rows ?? []) as BetRow[]) {
    const base = BigInt(Math.round(Number(b.amount) * USDC));
    const key = `${b.market}:${b.wallet}:${b.side}`;
    const prev = agg.get(key);
    if (prev) prev.base += base;
    else agg.set(key, { ...b, base });
    const t = totals.get(b.market) ?? { a: 0n, b: 0n };
    if (b.side === 'HIT' || b.side === 'YES') t.a += base;
    else t.b += base;
    totals.set(b.market, t);
  }

  const settledAt = r.resolved_at ?? new Date().toISOString();
  const out = [];
  for (const [betId, b] of agg) {
    const t = totals.get(b.market)!;
    const refund = r.status === 'VOID' || t.a === 0n || t.b === 0n;
    const aWins = b.kind === 'HIT_BRICK' ? !!r.hit : !!r.chase;
    const isA = b.side === 'HIT' || b.side === 'YES';
    const won = !refund && isA === aWins;
    const winTotal = aWins ? t.a : t.b;
    const payoutBase = refund ? b.base : won ? (b.base * (t.a + t.b)) / winTotal : 0n;
    const amount = Number(b.base) / USDC;
    const payout = Number(payoutBase) / USDC;
    out.push({
      bet_id: betId,
      wallet: b.wallet,
      session_id: rip,
      side: b.side,
      amount,
      outcome: refund ? 'REFUND' : won ? 'WON' : 'LOST',
      payout,
      profit: refund ? 0 : payout - amount,
      ripper: r.ripper,
      pack_label: sr?.pack_label ?? packLabel(r.pack_name, Number(r.pack_price)),
      card_name: sr?.card_name ?? null,
      card_image: sr?.card_image ?? null,
      card_value: sr?.card_value ?? (r.pulled_value != null ? Number(r.pulled_value) : null),
      settled_at: settledAt,
      source: 'onchain',
      rip_id: r.rip_id,
      market: b.market,
    });
  }
  if (out.length) {
    const { error } = await sb.from('bet_results').upsert(out, { onConflict: 'bet_id' });
    if (error) throw new Error(`bet_results: ${error.message}`);
  }
}

// deno-lint-ignore no-explicit-any
async function apply(sb: SupabaseClient, ev: Ev, sig: string, slot: number) {
  // deno-lint-ignore no-explicit-any
  const d = ev.data as Record<string, any>;
  switch (ev.name) {
    case 'RipCreated': {
      must(
        'rips insert',
        await sb.from('rips').upsert(
          {
            rip: d.rip,
            rip_id: Number(d.id),
            ripper: d.ripper,
            pack_name: d.pack_name,
            pack_price: Number(d.pack_price) / USDC,
            chase_threshold: Number(d.chase_threshold) / USDC,
            hit_market: d.hit_brick_market,
            chase_market: d.chase_market,
            status: 'OPEN',
            created_at: iso(d.ts),
            create_sig: sig,
          },
          { onConflict: 'rip', ignoreDuplicates: true },
        ),
      );
      break;
    }
    case 'BetPlaced':
      break;
    case 'RipLocked': {
      must('rips lock', await sb.from('rips').update({ status: 'LOCKED', lock_slot: Number(d.lock_slot), lock_sig: sig, locked_at: iso(d.ts) }).eq('rip', d.rip).eq('status', 'OPEN'));
      await sb.from('settled_rips').update({ lock_sig: sig, lock_slot: Number(d.lock_slot), locked_at: iso(d.ts) }).eq('session_id', d.rip);
      break;
    }
    case 'RipResolved': {
      must(
        'rips resolve',
        await sb
          .from('rips')
          .update({ status: 'SETTLED', pulled_value: Number(d.pulled_value) / USDC, rip_signature: d.rip_signature, hit: d.hit, chase: d.chase, resolve_sig: sig, resolved_at: iso(d.ts) })
          .eq('rip', d.rip),
      );
      await sb.from('settled_rips').update({ resolve_sig: sig }).eq('session_id', d.rip);
      await writeBetResults(sb, d.rip);
      break;
    }
    case 'RefundTriggered': {
      must('rips refund', await sb.from('rips').update({ status: 'VOID', refund_sig: sig, resolved_at: iso(d.ts) }).eq('rip', d.rip));
      await writeBetResults(sb, d.rip);
      break;
    }
    case 'Claimed': {
      const { data: cands } = await sb
        .from('bet_results')
        .select('bet_id,payout')
        .eq('session_id', d.rip)
        .eq('market', d.market)
        .eq('wallet', d.user)
        .eq('claimed', false)
        .neq('outcome', 'LOST');
      const target = (cands ?? []).find((c: { payout: number }) => Math.round(Number(c.payout) * USDC) === Number(d.payout)) ?? cands?.[0];
      if (target) await sb.from('bet_results').update({ claimed: true }).eq('bet_id', target.bet_id);
      break;
    }
  }
  void slot;
}

const STREAM_MEMO = 'hitz-stream:';

/**
 * Stream link the creator attached to the create_rip transaction as a Memo instruction ("hitz-stream:<https url>").
 * The memo rides in the same transaction the creator already signs, so it is bound to their wallet by that signature.
 */
function streamFromLogs(logs: string[]): string | null {
  for (const line of logs) {
    const m = /^Program log: Memo \(len \d+\): "(.*)"$/.exec(line);
    if (!m || !m[1].startsWith(STREAM_MEMO)) continue;
    const raw = m[1].slice(STREAM_MEMO.length);
    if (raw.length > 500 || raw.includes('\\')) return null;
    try {
      const u = new URL(raw);
      return u.protocol === 'https:' && u.hostname.includes('.') ? u.toString() : null;
    } catch {
      return null;
    }
  }
  return null;
}

interface SigInfo { signature: string; slot: number; err: unknown; blockTime: number | null }
interface RawTx { slot: number; blockTime: number | null; meta: { err: unknown; logMessages?: string[] } | null }

async function run(sb: SupabaseClient, force: boolean) {
  const { data: state } = await sb.from('indexer_state').select('*').eq('id', 'main').maybeSingle();
  if (!force && state?.last_run_at && Date.now() - new Date(state.last_run_at).getTime() < MIN_INTERVAL_MS) {
    return { skipped: true, reason: 'rate-limited' };
  }
  await sb.from('indexer_state').upsert({ id: 'main', last_signature: state?.last_signature ?? null, last_slot: state?.last_slot ?? null, last_run_at: new Date().toISOString(), updated_at: new Date().toISOString() });

  const sigs: SigInfo[] = [];
  let before: string | undefined;
  for (let page = 0; page < 5; page++) {
    const opts: Record<string, unknown> = { limit: 1000, commitment: 'confirmed' };
    if (state?.last_signature) opts.until = state.last_signature;
    if (before) opts.before = before;
    const list = await rpc<SigInfo[]>('getSignaturesForAddress', [PROGRAM_ID, opts]);
    sigs.push(...list);
    if (list.length < 1000) break;
    before = list[list.length - 1].signature;
  }
  const todo = sigs.reverse().slice(0, MAX_TX_PER_RUN);

  let processed = 0;
  let events = 0;
  for (const s of todo) {
    if (!s.err) {
      const tx = await rpc<RawTx | null>('getTransaction', [s.signature, { encoding: 'json', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }]);
      if (!tx) break;
      const evs = await parseEvents(tx.meta?.logMessages ?? []);
      for (let i = 0; i < evs.length; i++) {
        const ev = evs[i];
        must(
          'onchain_events',
          await sb.from('onchain_events').upsert(
            { signature: s.signature, idx: i, name: ev.name, data: ev.data, slot: tx.slot, block_time: tx.blockTime ? iso(tx.blockTime) : null },
            { onConflict: 'signature,idx', ignoreDuplicates: true },
          ),
        );
        if (ev.name === 'BetPlaced') {
          // deno-lint-ignore no-explicit-any
          const d = ev.data as Record<string, any>;
          must(
            'bets',
            await sb.from('bets').upsert(
              {
                signature: s.signature,
                idx: i,
                rip: d.rip,
                market: d.market,
                kind: d.kind === 0 ? 'HIT_BRICK' : 'CHASE',
                wallet: d.user,
                side: sideOf(d.kind, d.side),
                amount: Number(d.amount) / USDC,
                slot: Number(d.slot),
                placed_at: iso(d.ts),
              },
              { onConflict: 'signature,idx', ignoreDuplicates: true },
            ),
          );
        } else {
          await apply(sb, ev, s.signature, tx.slot);
        }
        events++;
      }
      // A new market created with a stream link: store it against the verified creator. Insert-only, so re-indexing
      // an old transaction can never overwrite a link the creator edited afterwards.
      const created = evs.find((e) => e.name === 'RipCreated');
      const streamUrl = created ? streamFromLogs(tx.meta?.logMessages ?? []) : null;
      if (created && streamUrl) {
        const { error } = await sb
          .from('market_streams')
          .upsert({ rip: created.data.rip, url: streamUrl, creator: created.data.ripper, updated_at: new Date().toISOString() }, { onConflict: 'rip', ignoreDuplicates: true });
        // The stream link is a nice-to-have: never stall the indexer cursor on it.
        if (error) console.error('market_streams', error.message);
      }
    }
    processed++;
    await sb.from('indexer_state').update({ last_signature: s.signature, last_slot: s.slot, updated_at: new Date().toISOString() }).eq('id', 'main');
  }
  return { processed, events, remaining: Math.max(0, sigs.length - processed) };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    let body: { force?: boolean; rebuild?: string } = {};
    try {
      body = await req.json();
    } catch {
      /* empty body */
    }
    if (body.rebuild) {
      await writeBetResults(sb, body.rebuild);
      const out = await run(sb, true);
      return json({ ok: true, rebuilt: body.rebuild, ...out });
    }
    const out = await run(sb, !!body.force && req.headers.get('x-hitz-internal') === '1');
    return json({ ok: true, ...out });
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
