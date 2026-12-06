// HITZ auto-ripper. A server-held devnet wallet (secret AUTO_RIPPER_SECRET_KEY) is the ONCHAIN ripper of auto markets, so
// creating, locking and buying never need the human creator's signature (signatures expire; the creator can't pre-sign).
// The human creator is stored offchain in auto_markets and gets the card through Collector Crypt's altPlayerAddress.
//
//   info   {}                          -> { enabled, address, sol, usdcDev, ready }
//   create { creator, packType, price, chaseThreshold, durationSecs, streamUrl?, message, signature }
//                                      -> creates the rip onchain (create_rip signed by the auto-ripper). The creator only signs
//                                         a free off-chain message to prove the wallet is theirs (no transaction). The optional
//                                         stream link is inside that same signed message and is saved with the market.
//   list   { rips? }                   -> public auto-market state for the UI (creator, step, error)
//   tick   { rip? }                    -> advances every due market: lock_rip -> generatePack(altPlayerAddress=creator) -> sign +
//                                         submit -> openPack -> (resolver settles). Runs from cron every 15s; idempotent.
// Test mode only (dev-gacha, USDC-Dev). Real mode stays manual.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.57.4';
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction, VersionedTransaction } from 'npm:@solana/web3.js@1.98.2';
import bs58 from 'npm:bs58@5.0.0';
import nacl from 'npm:tweetnacl@1.0.3';
import { Buffer } from 'node:buffer';

const PROGRAM_ID = new PublicKey('Bg9ft6e39EqEZ8xz1fizuUZx8tFdm7UDtrTKc7YDUVGa');
const CONFIG_PDA = new PublicKey('2nMnz2KmUN4DZWfeoKAruwLx1gMRnrbLTDn9tTJyqhwT');
const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const USDC_DEV_MINT = 'Gh9ZwEmdLJ8DscKNTkTqPbNwLNNBjuSzaG9Vp2KGtKJr';
const DEV_GACHA = 'https://dev-gacha.collectorcrypt.com';
const DEVNET_RPC = Deno.env.get('HELIUS_RPC_DEVNET') ?? '';
const MIN_DURATION = 60;
const MAX_DURATION = 24 * 60 * 60;
const validDuration = (n: number) => Number.isInteger(n) && n >= MIN_DURATION && n <= MAX_DURATION;
const MIN_SOL = 0.05;
const MAX_ATTEMPTS = 8;
const USDC = 1e6;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const fail = (error: string, status = 400, extra: Record<string, unknown> = {}) => json({ ok: false, error, ...extra }, status);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function loadKey(): Keypair | null {
  const raw = (Deno.env.get('AUTO_RIPPER_SECRET_KEY') ?? '').trim();
  if (!raw) return null;
  try {
    return Keypair.fromSecretKey(raw.startsWith('[') ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw));
  } catch {
    return null;
  }
}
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
const u64 = (n: number | bigint) => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt(n), true);
  return b;
};
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};

// ───────── Collector Crypt (dev-gacha) ─────────
async function cc(path: string, body?: unknown, timeoutMs = 20_000): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const key = Deno.env.get('COLLECTORCRYPT_API_KEY')?.trim();
  if (key) headers['x-api-key'] = key;
  const res = await fetch(`${DEV_GACHA}${path}`, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    let v: unknown = text ? JSON.parse(text) : {};
    if (Array.isArray(v) && typeof v[0] === 'string') v = v[0];
    if (typeof v === 'string') v = JSON.parse(v);
    parsed = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  } catch {
    parsed = { error: text.slice(0, 200) };
  }
  return { status: res.status, body: parsed };
}
const ccError = (b: Record<string, unknown>, fallback: string) => [b.error, b.details, b.reason].filter((x) => typeof x === 'string' && x).join(' — ') || fallback;
async function devMachines(): Promise<{ code: string; price: number }[]> {
  const m = await cc('/api/machines', undefined, 10_000);
  return ((m.body.machines as { code?: string; price?: number | string }[] | undefined) ?? []).filter((x) => x.code && Number(x.price) > 0).map((x) => ({ code: x.code!, price: Number(x.price) }));
}
/** Calls hitz-gacha (submit / open) with the service key, so the purchase bookkeeping stays in one place. */
async function gacha(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/hitz-gacha`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(70_000),
  });
  return (await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))) as Record<string, unknown>;
}

// ───────── Chain ─────────
const conn = () => new Connection(DEVNET_RPC, 'confirmed');
async function balances(c: Connection, owner: PublicKey) {
  const sol = (await c.getBalance(owner, 'confirmed')) / 1e9;
  const tokens = await c.getParsedTokenAccountsByOwner(owner, { mint: new PublicKey(USDC_DEV_MINT) }, 'confirmed').catch(() => ({ value: [] as { account: { data: { parsed: { info: { tokenAmount: { uiAmount: number | null } } } } } }[] }));
  const usdcDev = tokens.value.reduce((s, t) => s + (t.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0);
  return { sol, usdcDev };
}
async function sendIx(c: Connection, kp: Keypair, ix: TransactionInstruction): Promise<string> {
  const { blockhash, lastValidBlockHeight } = await c.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: kp.publicKey, blockhash, lastValidBlockHeight }).add(ix);
  tx.sign(kp);
  const sig = await c.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  const res = await c.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed');
  if (res.value.err) throw new Error(`Transaction failed: ${JSON.stringify(res.value.err)}`);
  return sig;
}
/** status: 0 open, 1 locked, 2 resolved. */
async function readRip(c: Connection, address: string) {
  const info = await c.getAccountInfo(new PublicKey(address), 'confirmed');
  if (!info) return null;
  const d = info.data;
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
  let o = 8 + 8 + 32;
  o += 4 + dv.getUint32(o, true) + 8 + 8;
  const status = d[o];
  o += 1 + 8 + 8;
  const lockedAt = Number(dv.getBigInt64(o, true));
  o += 8 + 32 + 8 + 64;
  return { status, lockedAt, refundMode: d[o] !== 0 };
}

// ───────── Identity proof (free off-chain message, no transaction) ─────────
// The optional stream line is part of what the creator signs, so the link is bound to their verified wallet.
const proofMessage = (p: { creator: string; packType: string; price: number; durationSecs: number; ts: number; streamUrl?: string | null }) =>
  `HITZ auto-rip\nwallet: ${p.creator}\npack: ${p.packType}\nprice: ${p.price}\nduration: ${p.durationSecs}${p.streamUrl ? `\nstream: ${p.streamUrl}` : ''}\nts: ${p.ts}`;

function cleanStream(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s || s.length > 500) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && u.hostname.includes('.') ? u.toString() : null;
  } catch {
    return null;
  }
}

function verifyProof(creator: string, message: string, signature: string): boolean {
  try {
    const ts = Number(/\nts: (\d+)$/.exec(message)?.[1]);
    if (!ts || Math.abs(Date.now() - ts) > 10 * 60_000) return false;
    const sig = Uint8Array.from(atob(signature), (ch) => ch.charCodeAt(0));
    return nacl.sign.detached.verify(new TextEncoder().encode(message), sig, new PublicKey(creator).toBytes());
  } catch {
    return false;
  }
}

const ACTIVE = '(settled,failed)';

// ───────── Actions ─────────
async function info(p: Record<string, unknown>) {
  const kp = loadKey();
  if (!kp) return json({ ok: true, enabled: false, ready: false });
  const b = await balances(conn(), kp.publicKey);
  const price = Number(p.price) || 0;
  return json({ ok: true, enabled: true, address: kp.publicKey.toBase58(), ...b, minSol: MIN_SOL, ready: b.sol >= MIN_SOL && b.usdcDev >= price });
}

async function create(sb: SupabaseClient, p: Record<string, unknown>) {
  const kp = loadKey();
  if (!kp) return fail('Auto-rip is not set up on this deployment.', 503, { code: 'NO_KEY' });
  const { creator, packType, message, signature } = p;
  const price = Number(p.price);
  const chase = Number(p.chaseThreshold);
  const durationSecs = Number(p.durationSecs);
  if (!isPubkey(creator) || typeof packType !== 'string' || !packType || !(price > 0) || !(chase >= price) || !validDuration(durationSecs)) return fail('Bad market settings. The timer must be a whole number of seconds from 1 minute to 24 hours.');
  if (typeof message !== 'string' || typeof signature !== 'string' || !verifyProof(creator, message, signature)) return fail('Wallet signature check failed. Sign the free message again.', 401);
  const ts = Number(/\nts: (\d+)$/.exec(message)?.[1]);
  const hasStream = typeof p.streamUrl === 'string' && p.streamUrl.trim() !== '';
  const streamUrl = hasStream ? cleanStream(p.streamUrl) : null;
  if (hasStream && !streamUrl) return fail('Use a full https:// stream link, up to 500 characters.');
  if (message !== proofMessage({ creator, packType, price, durationSecs, ts, streamUrl })) return fail('The signed message does not match these market settings.', 401);

  const { data: active } = await sb.from('auto_markets').select('rip').eq('creator', creator).not('step', 'in', ACTIVE).limit(1);
  if (active?.length) return fail('You already have an auto-ripped market running. Wait for it to settle.', 409, { code: 'ACTIVE', rip: active[0].rip });

  const dev = await devMachines();
  if (!dev.some((m) => Math.abs(m.price - price) < 0.005)) return fail(`No test pack exists at $${price}. Pick a pack that Test mode offers.`, 409, { code: 'NO_TEST_PACK' });

  const c = conn();
  const bal = await balances(c, kp.publicKey);
  const { data: pending } = await sb.from('auto_markets').select('price').in('step', ['open', 'locking', 'locked', 'buying']);
  const reserved = (pending ?? []).reduce((s: number, r: { price: number }) => s + Number(r.price), 0);
  if (bal.sol < MIN_SOL || bal.usdcDev < price + reserved) {
    return fail(`The auto-ripper is low on funds (${bal.sol.toFixed(3)} SOL, ${bal.usdcDev.toFixed(2)} USDC-Dev).`, 409, { code: 'LOW_BALANCE', ...bal, address: kp.publicKey.toBase58() });
  }

  const cfg = await c.getAccountInfo(CONFIG_PDA, 'confirmed');
  if (!cfg) return fail('Config account not found on devnet.', 502);
  const usdcMint = new PublicKey(cfg.data.slice(76, 108));
  const count = new DataView(cfg.data.buffer, cfg.data.byteOffset, cfg.data.byteLength).getBigUint64(108, true);
  const rip = PublicKey.findProgramAddressSync([Buffer.from('rip'), u64(count)], PROGRAM_ID)[0];
  const market = (k: number) => PublicKey.findProgramAddressSync([Buffer.from('market'), rip.toBuffer(), Buffer.from([k])], PROGRAM_ID)[0];
  const vault = (m: PublicKey) => PublicKey.findProgramAddressSync([Buffer.from('vault'), m.toBuffer()], PROGRAM_ID)[0];
  const hit = market(0);
  const chaseM = market(1);
  const nameBytes = new TextEncoder().encode(packType);
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, nameBytes.length, true);
  const ix = new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: CONFIG_PDA, isSigner: false, isWritable: true },
      { pubkey: usdcMint, isSigner: false, isWritable: false },
      { pubkey: rip, isSigner: false, isWritable: true },
      { pubkey: hit, isSigner: false, isWritable: true },
      { pubkey: chaseM, isSigner: false, isWritable: true },
      { pubkey: vault(hit), isSigner: false, isWritable: true },
      { pubkey: vault(chaseM), isSigner: false, isWritable: true },
      { pubkey: kp.publicKey, isSigner: true, isWritable: true },
      { pubkey: TOKEN_PROGRAM, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(concat(await sha8('global:create_rip'), len, nameBytes, u64(Math.round(price * USDC)), u64(Math.round(chase * USDC)))),
  });
  let sig: string;
  try {
    sig = await sendIx(c, kp, ix);
  } catch (e) {
    return fail(`Could not create the market onchain: ${e instanceof Error ? e.message : String(e)}`, 502);
  }
  const { error } = await sb.from('auto_markets').insert({ rip: rip.toBase58(), creator, auto_ripper: kp.publicKey.toBase58(), pack_type: packType, price, duration_secs: durationSecs });
  if (error) return fail(`Market created onchain (${rip.toBase58()}) but not recorded: ${error.message}`, 500);
  await sb.from('market_timers').upsert({ rip: rip.toBase58(), duration_secs: durationSecs }, { onConflict: 'rip', ignoreDuplicates: true });
  // Stream link, signed in the same message as the market: stored for the verified creator, never blocks going live.
  let streamSaved = false;
  if (streamUrl) {
    const { error: se } = await sb.from('market_streams').upsert({ rip: rip.toBase58(), url: streamUrl, creator, updated_at: new Date().toISOString() }, { onConflict: 'rip' });
    streamSaved = !se;
  }
  return json({ ok: true, rip: rip.toBase58(), signature: sig, autoRipper: kp.publicKey.toBase58(), streamSaved });
}

async function list(sb: SupabaseClient, p: Record<string, unknown>) {
  const cols = 'rip,creator,auto_ripper,pack_type,price,duration_secs,step,error,attempts,lock_sig,purchase_sig,created_at,updated_at';
  let q = sb.from('auto_markets').select(cols).order('created_at', { ascending: false }).limit(200);
  if (Array.isArray(p.rips) && p.rips.length) q = q.in('rip', p.rips.filter(isPubkey).slice(0, 100));
  const { data } = await q;
  return json({ ok: true, markets: data ?? [] });
}

// ───────── Tick: lock -> buy -> open -> settled ─────────
interface Row { rip: string; creator: string; pack_type: string; price: number; duration_secs: number; step: string; attempts: number; created_at: string; memo: string | null }

async function lock(c: Connection, kp: Keypair, rip: string) {
  const ix = new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: new PublicKey(rip), isSigner: false, isWritable: true },
      { pubkey: kp.publicKey, isSigner: true, isWritable: false },
    ],
    data: Buffer.from(await sha8('global:lock_rip')),
  });
  return sendIx(c, kp, ix);
}

/** Buys the dev pack as the auto-ripper; the card goes to the creator (altPlayerAddress). Returns memo + a note. */
async function buy(sb: SupabaseClient, kp: Keypair, row: Row): Promise<{ memo: string; purchaseSig: string | null; note: string | null }> {
  const { data: packs } = await sb.from('rip_packs').select('memo,purchase_sig').eq('rip', row.rip);
  const paid = packs?.find((x: { purchase_sig: string | null }) => x.purchase_sig);
  if (paid) return { memo: paid.memo, purchaseSig: paid.purchase_sig, note: null };

  const list = await devMachines();
  const same = list.filter((m) => Math.abs(m.price - Number(row.price)) < 0.005).map((m) => m.code);
  const candidates = [...new Set([...(same.includes(row.pack_type) ? [row.pack_type] : []), ...same])].slice(0, 6);
  if (!candidates.length) throw new Error(`No test pack at $${row.price} right now.`);

  let g: { status: number; body: Record<string, unknown> } = { status: 0, body: {} };
  let used = candidates[0];
  let note: string | null = null;
  let useAlt = true;
  for (let i = 0; i < candidates.length; i++) {
    used = candidates[i];
    const body: Record<string, unknown> = { playerAddress: kp.publicKey.toBase58(), packType: used, turbo: false };
    if (useAlt) body.altPlayerAddress = row.creator;
    g = await cc('/api/generatePack', body, 20_000).catch((e) => ({ status: 504, body: { error: e instanceof Error ? e.message : String(e) } }));
    const text = ccError(g.body, '');
    if (g.status === 200 && typeof g.body.memo === 'string') break;
    if (useAlt && g.status === 400 && /alt/i.test(text)) {
      // dev-gacha rejected altPlayerAddress: settle anyway (the dev card has no value) and say so.
      useAlt = false;
      note = 'dev-gacha rejected altPlayerAddress, so the card was credited to the auto-ripper instead of the creator.';
      i--;
      continue;
    }
    if (g.status === 503 || /empty|out of stock|sold out|no stock/i.test(text)) continue;
    throw new Error(`generatePack failed (HTTP ${g.status}): ${text}`);
  }
  const memo = g.body.memo;
  const transaction = g.body.transaction;
  if (g.status !== 200 || typeof memo !== 'string' || typeof transaction !== 'string') throw new Error(`No test packs available at $${row.price} right now.`);

  const { error } = await sb.from('rip_packs').insert({ memo, rip: row.rip, mode: 'test', player: kp.publicKey.toBase58(), pack_type: used, price: Number(row.price) });
  if (error) throw new Error(`Could not record the pack: ${error.message}`);
  const vt = VersionedTransaction.deserialize(Buffer.from(transaction, 'base64'));
  vt.sign([kp]);
  const s = await gacha({ action: 'submit', memo, signedTransaction: Buffer.from(vt.serialize()).toString('base64') });
  if (!s.ok) throw new Error(`Pack payment failed: ${String(s.error ?? 'unknown error')}`);
  return { memo, purchaseSig: typeof s.signature === 'string' ? s.signature : null, note };
}

async function openCard(memo: string) {
  for (let i = 0; i < 10; i++) {
    const o = await gacha({ action: 'open', memo });
    if (o.ok && o.state === 'ready') return;
    if (!o.ok) throw new Error(`Opening the pack failed: ${String(o.error ?? 'unknown error')}`);
    await sleep(5000);
  }
  throw new Error('Collector Crypt is still preparing the card.');
}

async function advance(sb: SupabaseClient, kp: Keypair, row: Row) {
  const c = conn();
  const save = (patch: Record<string, unknown>) => sb.from('auto_markets').update({ ...patch, updated_at: new Date().toISOString() }).eq('rip', row.rip);
  const chain = await readRip(c, row.rip);
  if (!chain) throw new Error('Market account not found onchain.');
  if (chain.status === 2) {
    await save({ step: chain.refundMode ? 'failed' : 'settled', error: chain.refundMode ? 'The market was refunded; every bet comes back.' : null });
    return;
  }
  let step = row.step;
  if (step === 'open') {
    const due = Date.now() >= new Date(row.created_at).getTime() + row.duration_secs * 1000;
    if (chain.status === 0) {
      if (!due) return;
      await save({ step: 'locking' });
      const sig = await lock(c, kp, row.rip);
      await save({ step: 'locked', lock_sig: sig, error: null });
    } else await save({ step: 'locked' });
    step = 'locked';
  }
  if (step === 'locking') {
    if (chain.status === 0) await save({ step: 'locked', lock_sig: await lock(c, kp, row.rip) });
    else await save({ step: 'locked' });
    step = 'locked';
  }
  let memo = row.memo;
  if (step === 'locked' || step === 'buying') {
    await save({ step: 'buying' });
    const b = await buy(sb, kp, row);
    memo = b.memo;
    await save({ step: 'bought', memo, purchase_sig: b.purchaseSig, error: b.note });
    step = 'bought';
  }
  if (step === 'bought' && memo) {
    await openCard(memo);
    // Do not touch `error` here: it may hold the altPlayerAddress fallback note set when the pack was bought.
    await save({ step: 'opened' });
  }
}

async function tick(sb: SupabaseClient, p: Record<string, unknown>) {
  const kp = loadKey();
  if (!kp) return json({ ok: true, skipped: 'no key' });
  // Every unfinished market is looked at, however old, and only the ones whose lock time has passed (or that are already
  // mid-flight) are worked on. Picking the 5 oldest rows first would let a few 24h markets that are still waiting starve
  // every newer market that is already due. Least recently touched first keeps one stuck market from blocking the rest.
  let q = sb.from('auto_markets').select('*').not('step', 'in', ACTIVE).order('updated_at', { ascending: true }).limit(500);
  if (isPubkey(p.rip)) q = q.eq('rip', p.rip);
  const { data: all } = await q;
  const nowMs = Date.now();
  const rows = ((all ?? []) as Row[])
    .filter((r) => r.step !== 'open' || nowMs >= new Date(r.created_at).getTime() + Number(r.duration_secs) * 1000)
    .slice(0, 5);
  const out: { rip: string; step: string; error?: string }[] = [];
  for (const row of rows) {
    const nowIso = new Date().toISOString();
    const { data: claimed } = await sb
      .from('auto_markets')
      .update({ busy_until: new Date(Date.now() + 130_000).toISOString() })
      .eq('rip', row.rip)
      .or(`busy_until.is.null,busy_until.lt.${nowIso}`)
      .select('*')
      .maybeSingle();
    if (!claimed) continue;
    try {
      await advance(sb, kp, claimed as Row);
      out.push({ rip: row.rip, step: 'ok' });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const attempts = Number(claimed.attempts) + 1;
      const giveUp = attempts >= MAX_ATTEMPTS && claimed.step !== 'open';
      await sb
        .from('auto_markets')
        .update({ attempts, error: giveUp ? `${msg} Bets refund automatically about 15 minutes after the lock.` : msg, ...(giveUp ? { step: 'failed' } : {}), updated_at: new Date().toISOString() })
        .eq('rip', row.rip);
      out.push({ rip: row.rip, step: 'error', error: msg });
    } finally {
      await sb.from('auto_markets').update({ busy_until: null }).eq('rip', row.rip);
    }
  }
  return json({ ok: true, results: out });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail('POST only.', 405);
  try {
    const p = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    switch (p.action) {
      case 'info': return await info(p);
      case 'create': return await create(sb, p);
      case 'list': return await list(sb, p);
      case 'tick': return await tick(sb, p);
      default: return fail('Unknown action.');
    }
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e), 500);
  }
});
