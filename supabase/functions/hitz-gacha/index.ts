// HITZ in-app ripping through the official Collector Crypt Gacha API (docs.collectorcrypt.com/gacha/api).
// Every Collector Crypt call happens here so COLLECTORCRYPT_API_KEY (optional, sent as x-api-key) never reaches a browser.
//
// Actions (POST JSON { action, ... }):
//   generate { rip, mode, player, packType, cheaper? } -> checks the rip onchain (caller is the ripper, rip is LOCKED, pack and
//            price match the market), calls /api/generatePack (turbo off), stores the memo in rip_packs, THEN returns
//            { memo, transaction } for the ripper to sign. The market is bound to the memos stored here.
//            Test mode: an empty dev machine is skipped for another dev machine at the same price; if all are empty the
//            answer is code MACHINES_EMPTY. `cheaper` (Test mode only) buys a cheaper dev pack that cannot settle the market.
//            Every response carries `debug`: each step, plus the generatePack request and response.
//   submit   { memo, signedTransaction }  -> /api/submitTransaction, records the purchase signature.
//   open     { memo }                     -> /api/openPack; WAITING_FOR_WEBHOOK / 404 come back as { state: 'waiting' }.
//   rip      { rip }                      -> the HITZ packs for a rip (public data: memo, mode, card) for the live preview.
// Modes: 'test' = dev-gacha.collectorcrypt.com (devnet, USDC-Dev); 'real' = gacha.collectorcrypt.com (mainnet USDC).
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.57.4';
import bs58 from 'npm:bs58@5.0.0';

const PROGRAM_ID = 'Bg9ft6e39EqEZ8xz1fizuUZx8tFdm7UDtrTKc7YDUVGa';
const DEVNET_RPC = Deno.env.get('HELIUS_RPC_DEVNET') ?? '';
const BASES = { test: 'https://dev-gacha.collectorcrypt.com', real: 'https://gacha.collectorcrypt.com' } as const;
type Mode = keyof typeof BASES;
/** The resolver refunds a locked rip with no purchase after 15 minutes; stop issuing packs 60s before that. */
const PACK_WINDOW_SEC = 15 * 60 - 60;
const USDC = 1e6;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const fail = (error: string, status = 400, extra: Record<string, unknown> = {}) => json({ ok: false, error, ...extra }, status);
const usdText = (n: unknown) => '$' + String(n);

function ccHeaders(): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  const key = Deno.env.get('COLLECTORCRYPT_API_KEY')?.trim();
  if (key) h['x-api-key'] = key;
  return h;
}

async function cc(mode: Mode, path: string, body?: unknown, timeoutMs = 25_000): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(`${BASES[mode]}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: ccHeaders(),
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    let v: unknown = text ? JSON.parse(text) : {};
    // Some responses arrive double-encoded (a JSON string, or a one-element array holding the JSON string).
    if (Array.isArray(v) && typeof v[0] === 'string') v = v[0];
    if (typeof v === 'string') v = JSON.parse(v);
    parsed = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  } catch {
    parsed = { error: text.slice(0, 200) };
  }
  return { status: res.status, body: parsed };
}
const ccError = (b: Record<string, unknown>, fallback: string) =>
  [b.error, b.details, b.reason].filter((x) => typeof x === 'string' && x).join(' — ') || fallback;

// ───────── Rip account (devnet) ─────────
async function sha8(s: string) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).slice(0, 8);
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
interface Rip { ripper: string; packName: string; packPrice: number; status: number; lockedAt: number; refundMode: boolean }

/** Step-by-step trace returned to the app on every generate call, so a failure shows its real cause. */
class Ctx {
  steps: { step: string; ok: boolean; detail?: string }[] = [];
  request: unknown = null;
  response: unknown = null;
  step(step: string, ok: boolean, detail?: string) {
    this.steps.push({ step, ok, detail });
  }
  out() {
    return { steps: this.steps, generatePack: { request: this.request, response: this.response } };
  }
}

const RIP_RPCS = [DEVNET_RPC, 'https://api.devnet.solana.com'];

/** Reads the rip account, trying each devnet RPC. A failing RPC is reported as such, never as a missing market. */
async function loadRip(address: string, ctx: Ctx): Promise<{ rip: Rip } | { error: string }> {
  const problems: string[] = [];
  let data: Uint8Array | null = null;
  for (const url of RIP_RPCS) {
    const label = url === DEVNET_RPC ? 'Helius devnet' : 'public devnet';
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [address, { encoding: 'base64', commitment: 'confirmed' }] }),
        signal: AbortSignal.timeout(10_000),
      });
      const text = await res.text();
      let body: { result?: { value?: { owner: string; data: [string, string] } | null }; error?: { message?: string } } | null = null;
      try {
        body = JSON.parse(text);
      } catch {
        body = null;
      }
      if (!res.ok || !body || body.error) {
        problems.push(`${label}: HTTP ${res.status} ${body?.error?.message ?? text.slice(0, 120)}`);
        continue;
      }
      const acc = body.result?.value;
      if (!acc) {
        problems.push(`${label}: account does not exist`);
        continue;
      }
      if (acc.owner !== PROGRAM_ID) {
        ctx.step('rip account', false, `${label}: owner ${acc.owner}`);
        return { error: `Account ${address} is owned by ${acc.owner}, not the HITZ program ${PROGRAM_ID}.` };
      }
      data = Uint8Array.from(atob(acc.data[0]), (c) => c.charCodeAt(0));
      ctx.step('rip account', true, `read from ${label}`);
      break;
    } catch (e) {
      problems.push(`${label}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (!data) {
    const detail = problems.join(' | ');
    ctx.step('rip account', false, detail);
    return {
      error: problems.every((p) => p.endsWith('account does not exist'))
        ? `Market account ${address} does not exist on devnet (${detail}).`
        : `Could not read the market account ${address} from devnet: ${detail}`,
    };
  }
  const disc = await sha8('account:Rip');
  if (!disc.every((b, i) => data![i] === b)) return { error: `Account ${address} is not a HITZ rip account (wrong discriminator).` };
  const r = new Reader(data.slice(8));
  r.u64(); // id
  const ripper = r.pk();
  const packName = r.str();
  const packPrice = Number(r.u64()) / USDC;
  r.u64(); // chase threshold
  const status = r.u8();
  r.i64(); // created_at
  r.u64(); // lock_slot
  const lockedAt = Number(r.i64());
  r.pk(); // resolver
  r.u64(); // pulled value
  r.bytes(64); // rip signature
  const refundMode = r.bool();
  return { rip: { ripper, packName, packPrice, status, lockedAt, refundMode } };
}

const isPubkey = (s: unknown): s is string => {
  if (typeof s !== 'string') return false;
  try {
    return bs58.decode(s).length === 32;
  } catch {
    return false;
  }
};
const isMode = (m: unknown): m is Mode => m === 'test' || m === 'real';

// ───────── Card metadata from openPack.nftWon ─────────
interface NftWon {
  content?: { metadata?: { name?: string; attributes?: { trait_type?: string; value?: unknown }[] }; files?: { cc_cdn?: string; cdn_uri?: string; uri?: string }[] };
}
function parseCard(n: NftWon | undefined) {
  const attrs: Record<string, string> = {};
  for (const a of n?.content?.metadata?.attributes ?? []) if (a.trait_type) attrs[String(a.trait_type)] = String(a.value ?? '');
  const find = (re: RegExp) => Object.entries(attrs).find(([k]) => re.test(k))?.[1];
  const name = n?.content?.metadata?.name?.trim() || 'Card';
  const f = n?.content?.files?.[0];
  const company = find(/grading company|grader|^company$/i);
  const gradeNum = find(/^(the )?grade$/i);
  const fromName = /\b(PSA|BGS|CGC|SGC|CBCS|TAG|Beckett)\s*([\d.]+)/i.exec(name);
  const grade = company && gradeNum ? `${company} ${gradeNum}` : fromName ? `${fromName[1].toUpperCase()} ${fromName[2]}` : gradeNum;
  return { name, image: f?.cc_cdn || f?.cdn_uri || f?.uri || null, grade: grade ?? null, cert: find(/cert/i) ?? find(/grading id/i) ?? null };
}

const PUBLIC_COLS = 'memo,rip,mode,pack_type,price,purchase_sig,submitted_at,card_mint,card_name,card_image,card_grade,card_cert,rarity,insured_value,transfer_sig,vrf_proof,roll,opened_at,created_at';

function kickResolver() {
  const url = `${Deno.env.get('SUPABASE_URL')}/functions/v1/hitz-resolver`;
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, 'x-hitz-internal': '1' },
    body: JSON.stringify({ force: true }),
  }).catch(() => null);
}

// ───────── Actions ─────────
async function generate(sb: SupabaseClient, p: Record<string, unknown>) {
  const ctx = new Ctx();
  try {
    return await generateInner(sb, p, ctx);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    ctx.step('exception', false, msg);
    return fail(/timed? ?out|abort/i.test(msg) ? `Collector Crypt did not respond in time (${msg}).` : msg, 500, { debug: ctx.out() });
  }
}

async function generateInner(sb: SupabaseClient, p: Record<string, unknown>, ctx: Ctx) {
  const { rip: ripAddr, mode, player, packType } = p;
  const bad = (msg: string, status = 400, extra: Record<string, unknown> = {}) => {
    ctx.step('stopped', false, msg);
    return fail(msg, status, { debug: ctx.out(), ...extra });
  };
  ctx.step('input', isPubkey(ripAddr) && isPubkey(player) && isMode(mode) && typeof packType === 'string', JSON.stringify({ rip: ripAddr, mode, player, packType }));
  if (!isPubkey(ripAddr) || !isPubkey(player) || !isMode(mode) || typeof packType !== 'string') return bad('Missing rip, player, mode or packType.');

  const loaded = await loadRip(ripAddr, ctx);
  if ('error' in loaded) return bad(loaded.error, 404);
  const rip = loaded.rip;
  ctx.step('rip state', true, `ripper=${rip.ripper} status=${rip.status} (1 = locked) refundMode=${rip.refundMode} pack=${rip.packName} price=${usdText(rip.packPrice)} lockedAt=${rip.lockedAt}`);
  if (rip.ripper !== player) return bad(`Only the ripper can buy the pack for this market, from the wallet that went live (${rip.ripper}). Connected: ${player}.`, 403);
  if (rip.status !== 1 || rip.refundMode) return bad(`This market is not locked (status ${rip.status}, refundMode ${rip.refundMode}). Lock it before ripping.`, 409);
  if (Date.now() / 1000 - rip.lockedAt > PACK_WINDOW_SEC) return bad('The 15-minute rip window for this market has closed. Bets will be refunded.', 409);

  // One paid pack per market: once any HITZ memo for this rip is paid, no more packs.
  const { data: rows } = await sb.from('rip_packs').select('memo,mode,purchase_sig').eq('rip', ripAddr);
  for (const r of rows ?? []) {
    if (r.purchase_sig) return fail('A pack for this market has already been bought. Open it below.', 409, { memo: r.memo });
    const st = await cc(r.mode as Mode, `/api/pack/status?memo=${encodeURIComponent(r.memo)}`, undefined, 8000).catch(() => null);
    const pack = st?.body?.pack as { transaction_signature?: string | null; status?: string | null } | null | undefined;
    if (pack?.transaction_signature || pack?.status === 'confirmed') {
      await sb.from('rip_packs').update({ purchase_sig: pack.transaction_signature ?? null, submitted_at: new Date().toISOString() }).eq('memo', r.memo);
      return fail('A pack for this market has already been bought. Open it below.', 409, { memo: r.memo });
    }
  }

  // The machine must exist in THIS environment (dev-gacha for test, mainnet for real) and cost what the market says.
  const env = mode === 'test' ? 'Test mode (dev-gacha)' : 'Real mode (mainnet)';
  const m = await cc(mode, '/api/machines', undefined, 10_000);
  const list = (m.body.machines as { code?: string; price?: number | string }[] | undefined) ?? [];
  ctx.step('machines', m.status === 200 && list.length > 0, `GET ${BASES[mode]}/api/machines -> HTTP ${m.status}, ${list.length} machines`);
  const machine = list.find((x) => x.code === packType);
  if (!machine) return bad(`Not available in ${env}: no "${packType}" machine (${list.length} listed).`, 404);
  // Test mode only: after "no test packs at this price" the ripper may buy a cheaper dev pack anyway. It can't settle the
  // market (the resolver checks the price), so the market refunds after its timeout. Never allowed in Real mode.
  const cheaper = mode === 'test' && p.cheaper === true && Number(machine.price) < rip.packPrice;
  if (cheaper) ctx.step('cheaper pack', true, 'buying "' + packType + '" (' + usdText(machine.price) + ') for a ' + usdText(rip.packPrice) + ' market: it will not settle, bets refund after the timeout');
  if (!cheaper && Math.abs(Number(machine.price) - rip.packPrice) > 0.005) {
    return bad(packType + ' costs ' + usdText(machine.price) + ' in ' + env + ', the market is for ' + usdText(rip.packPrice) + '.', 409);
  }
  if (packType !== rip.packName) {
    // Test mode only: the market's pack has no dev equivalent, so a dev pack at the same price stands in for it.
    if (mode !== 'test') return bad(`This market is for "${rip.packName}", not "${packType}".`, 409);
    ctx.step('substitute', true, 'market pack "' + rip.packName + '" -> dev pack "' + packType + '" at the same ' + usdText(rip.packPrice));
  }

  // Turbo stays off: the ripper decides about buybacks.
  // In Test mode an empty dev machine is skipped for another dev machine at the same price (dev stock is small), max 6 tries.
  const samePrice = (x: { price?: number | string }) => Math.abs(Number(x.price) - Number(machine.price)) < 0.005;
  const candidates = [
    packType,
    ...(mode === 'test' && !cheaper ? list.filter((x) => x.code && x.code !== packType && samePrice(x)).map((x) => x.code as string) : []),
  ].slice(0, 6);
  let g: { status: number; body: Record<string, unknown> } = { status: 0, body: {} };
  let usedType: string = packType;
  let emptyCount = 0;
  for (const code of candidates) {
    ctx.request = { method: 'POST', url: `${BASES[mode]}/api/generatePack`, body: { playerAddress: player, packType: code, turbo: false } };
    try {
      g = await cc(mode, '/api/generatePack', { playerAddress: player, packType: code, turbo: false }, 15_000);
    } catch (e) {
      g = { status: 504, body: { error: e instanceof Error ? e.message : String(e) } };
    }
    usedType = code;
    const text = ccError(g.body, '');
    ctx.step(`generatePack ${code}`, g.status === 200, `HTTP ${g.status}${text ? ` ${text}` : ''}`);
    if (g.status === 200 && typeof g.body.memo === 'string') break;
    if (g.status === 503 || /empty|out of stock|sold out|no stock/i.test(text)) emptyCount++;
    else break;
  }
  if (g.status !== 200 && emptyCount === candidates.length) {
    ctx.response = { status: g.status, body: g.body };
    const msg = mode === 'test' ? 'No test packs available at ' + usdText(machine.price) + ' right now' : '"' + packType + '" is empty right now';
    return bad(msg, 409, { code: 'MACHINES_EMPTY', price: Number(machine.price), tried: candidates });
  }
  const memo = g.body.memo;
  const transaction = g.body.transaction;
  // The signable transaction is long base64; keep only its length in the trace.
  ctx.response = { status: g.status, body: { ...g.body, ...(typeof transaction === 'string' ? { transaction: `<base64, ${transaction.length} chars>` } : {}) } };
  ctx.step('generatePack', g.status === 200 && typeof memo === 'string' && typeof transaction === 'string', `HTTP ${g.status}`);
  if (g.status !== 200 || typeof memo !== 'string' || typeof transaction !== 'string') {
    const msg = g.status === 503 ? 'This machine is out of stock right now.' : g.status === 429 ? 'Too many requests. Wait a few seconds and try again.' : ccError(g.body, `Collector Crypt returned HTTP ${g.status}.`);
    return bad(`generatePack failed (HTTP ${g.status}): ${msg}`, g.status === 200 ? 502 : g.status);
  }

  // Bind BEFORE the ripper signs. If this fails, the transaction is never handed out.
  const { error } = await sb.from('rip_packs').insert({ memo, rip: ripAddr, mode, player, pack_type: usedType, price: Number(machine.price) });
  ctx.step('bind memo', !error, error ? error.message : memo);
  if (error) return bad(`Could not record the pack: ${error.message}`, 500);
  return json({ ok: true, memo, transaction, mode, packType: usedType, price: Number(machine.price), debug: ctx.out() });
}

async function submit(sb: SupabaseClient, p: Record<string, unknown>) {
  const { memo, signedTransaction } = p;
  if (typeof memo !== 'string' || typeof signedTransaction !== 'string') return fail('Missing memo or signedTransaction.');
  const { data: row } = await sb.from('rip_packs').select('mode').eq('memo', memo).maybeSingle();
  if (!row) return fail('Unknown pack.', 404);

  const s = await cc(row.mode as Mode, '/api/submitTransaction', { signedTransaction }, 60_000);
  const signature = typeof s.body.signature === 'string' ? s.body.signature : null;
  if (s.status !== 200 || !s.body.success || !signature) {
    return fail(ccError(s.body, `Collector Crypt returned HTTP ${s.status}.`), s.status === 200 ? 502 : s.status, { code: s.body.code ?? null, signature });
  }
  await sb.from('rip_packs').update({ purchase_sig: signature, submitted_at: new Date().toISOString() }).eq('memo', memo);
  return json({ ok: true, signature, confirmationStatus: s.body.confirmationStatus ?? null });
}

async function open(sb: SupabaseClient, p: Record<string, unknown>) {
  const { memo } = p;
  if (typeof memo !== 'string') return fail('Missing memo.');
  const { data: row } = await sb.from('rip_packs').select(PUBLIC_COLS).eq('memo', memo).maybeSingle();
  if (!row) return fail('Unknown pack.', 404);
  if (row.opened_at && row.card_mint) return json({ ok: true, state: 'ready', pack: row });

  const o = await cc(row.mode as Mode, '/api/openPack', { memo }, 30_000);
  if (o.body.code === 'WAITING_FOR_WEBHOOK' || o.status === 404) return json({ ok: true, state: 'waiting' });
  const nft = typeof o.body.nft_address === 'string' ? o.body.nft_address : null;
  if (o.status !== 200 || !o.body.success || !nft) {
    return fail(ccError(o.body, `Collector Crypt returned HTTP ${o.status}.`), o.status === 200 ? 502 : o.status);
  }
  const card = parseCard(o.body.nftWon as NftWon | undefined);
  const update = {
    card_mint: nft,
    card_name: card.name,
    card_image: card.image,
    card_grade: card.grade,
    card_cert: card.cert,
    rarity: typeof o.body.rarity === 'string' ? o.body.rarity : null,
    insured_value: o.body.insuredValue != null ? Number(o.body.insuredValue) : null,
    transfer_sig: typeof o.body.transactionSignature === 'string' ? o.body.transactionSignature : null,
    vrf_proof: typeof o.body.vrfProof === 'string' ? o.body.vrfProof : null,
    roll: o.body.roll != null && Number.isFinite(Number(o.body.roll)) ? Number(o.body.roll) : null,
    opened_at: new Date().toISOString(),
  };
  const { data: saved } = await sb.from('rip_packs').update(update).eq('memo', memo).select(PUBLIC_COLS).maybeSingle();
  // Settle as fast as possible; the resolver re-checks everything against the chain.
  void kickResolver();
  return json({ ok: true, state: 'ready', pack: saved ?? { ...row, ...update } });
}

async function ripPacks(sb: SupabaseClient, p: Record<string, unknown>) {
  if (!isPubkey(p.rip)) return fail('Missing rip.');
  const { data } = await sb.from('rip_packs').select(PUBLIC_COLS).eq('rip', p.rip).order('created_at', { ascending: true });
  return json({ ok: true, packs: data ?? [] });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail('POST only.', 405);
  try {
    const p = (await req.json()) as Record<string, unknown>;
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    switch (p.action) {
      case 'generate': return await generate(sb, p);
      case 'submit': return await submit(sb, p);
      case 'open': return await open(sb, p);
      case 'rip': return await ripPacks(sb, p);
      default: return fail('Unknown action.');
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return fail(/timed? ?out|abort/i.test(msg) ? 'Collector Crypt did not respond in time. Try again.' : msg, 500);
  }
});
