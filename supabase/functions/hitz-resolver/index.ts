// HITZ resolver. For every locked rip on devnet:
//   A. In-app rips (rip_packs, written by hitz-gacha before signing): the earliest PAID memo, verified onchain on the
//      mode's cluster (test = devnet / dev-gacha, real = mainnet / gacha). Card from pack/status + the card transfer tx,
//      value from /api/buyback/check?memo= (6 decimals).
//   B. Fallback ("Open Collector Crypt"): the ripper's first mainnet pack purchase with blockTime > the devnet lock time.
//   Whichever purchase landed first after the lock wins, so buying two packs can't pick the better card.
//   Then resolve_rip(pulled_value, rip_signature) signed by RESOLVER_SECRET_KEY (or the devnet deploy wallet fallback) and the settled_rips record.
// No purchase within 15 minutes of lock (or the wrong pack) -> trigger_refund. A paid pack that never gets valued
// is refunded after 60 minutes. Rate-limited to one run every 8 seconds (hitz-gacha may force a run).
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.57.4';
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from 'npm:@solana/web3.js@1.98.2';
import bs58 from 'npm:bs58@5.0.0';
import { Buffer } from 'node:buffer';

const PROGRAM_ID = new PublicKey('Bg9ft6e39EqEZ8xz1fizuUZx8tFdm7UDtrTKc7YDUVGa');
const CONFIG_PDA = new PublicKey('2nMnz2KmUN4DZWfeoKAruwLx1gMRnrbLTDn9tTJyqhwT');
const DEVNET_RPC = Deno.env.get('HELIUS_RPC_DEVNET') ?? '';
const MAINNET_RPC = Deno.env.get('HELIUS_RPC_MAINNET') ?? '';
const MIN_INTERVAL_MS = 8_000;
const NO_RIP_REFUND_SEC = 15 * 60;
const UNVALUED_REFUND_SEC = 60 * 60;
const USDC = 1e6;

const CC = {
  GACHA_WALLETS: ['GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3'],
  GACHA_USDC_ACCOUNTS: ['D9CEogjHA6CpS12F8St9zpSco7pQKJB5uR1RqDsuzQZk'],
  PRIZE_WALLETS: ['HiGHqwYddP5N2waqUmXPdaASpMpUEvfqPr2fSawctEb', 'coMiCPLD4P8NV9Q6VDhwYUn9pkkgPwp74VyWdU7kMpA'],
  COLLECTIONS: ['CCryptUfeFSZ3Fgc9FLeKrhLVAP67FSqi1GuVoj9CRac'],
  USDC_MINT: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  /** USDC-Dev (spl-token-faucet), charged by dev-gacha on devnet. */
  USDC_DEV_MINT: 'Gh9ZwEmdLJ8DscKNTkTqPbNwLNNBjuSzaG9Vp2KGtKJr',
  MEMO: ['MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr', 'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo'],
  MPL_CORE: 'CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d',
  API_BASE: 'https://gacha.collectorcrypt.com',
};
type Mode = 'test' | 'real';
const BASES: Record<Mode, string> = { test: 'https://dev-gacha.collectorcrypt.com', real: CC.API_BASE };
const RPCS: Record<Mode, string> = { test: DEVNET_RPC, real: MAINNET_RPC };
const GACHA = new Set(CC.GACHA_WALLETS);
const GACHA_USDC = new Set(CC.GACHA_USDC_ACCOUNTS);
const CC_ADDRESSES = new Set([...CC.GACHA_WALLETS, ...CC.GACHA_USDC_ACCOUNTS, ...CC.PRIZE_WALLETS, ...CC.COLLECTIONS]);
const MEMO_PROGRAMS = new Set(CC.MEMO);

// The memo is "<slug>-<uuid>"; the slug is the partner / API-key slug, NOT the pack type. Pack identity comes from
// GET /api/pack/status (pack_type) and GET /api/machines (name, price). There is no hardcoded pack list.
interface Machine { code: string; name: string; price: number }
const machinesCache = new Map<string, { at: number; list: Machine[] }>();
async function machines(base = CC.API_BASE): Promise<Machine[]> {
  const hit = machinesCache.get(base);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.list;
  try {
    const res = await fetch(`${base}/api/machines`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { machines?: { code?: string; name?: string; shortName?: string; price?: number | string }[] };
    const list = (body.machines ?? [])
      .filter((m) => m.code && Number(m.price) > 0)
      .map((m) => ({ code: m.code!, name: (m.name || m.shortName || m.code!).trim(), price: Number(m.price) }));
    if (list.length) machinesCache.set(base, { at: Date.now(), list });
    return list.length ? list : (hit?.list ?? []);
  } catch {
    return hit?.list ?? [];
  }
}
const humanize = (code: string) => code.split(/[_-]/).filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-hitz-internal',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function rpc<T>(url: string, method: string, params: unknown): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
    if (res.status === 429 && attempt < 3) {
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
      continue;
    }
    const body = await res.json();
    if (body.error) throw new Error(`${method}: ${body.error.message}`);
    return body.result as T;
  }
}
const main = <T>(method: string, params: unknown) => rpc<T>(MAINNET_RPC, method, params);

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

interface RipAcc {
  address: string;
  id: bigint;
  ripper: string;
  packName: string;
  packPrice: bigint;
  chaseThreshold: bigint;
  status: number;
  createdAt: number;
  lockSlot: bigint;
  lockedAt: number;
  pulledValue: bigint;
  refundMode: boolean;
  hitMarket: string;
  chaseMarket: string;
}
function decodeRip(address: string, data: Uint8Array): RipAcc {
  const r = new Reader(data.slice(8));
  const id = r.u64();
  const ripper = r.pk();
  const packName = r.str();
  const packPrice = r.u64();
  const chaseThreshold = r.u64();
  const status = r.u8();
  const createdAt = Number(r.i64());
  const lockSlot = r.u64();
  const lockedAt = Number(r.i64());
  r.pk();
  const pulledValue = r.u64();
  r.bytes(64);
  const refundMode = r.bool();
  const hitMarket = r.pk();
  const chaseMarket = r.pk();
  return { address, id, ripper, packName, packPrice, chaseThreshold, status, createdAt, lockSlot, lockedAt, pulledValue, refundMode, hitMarket, chaseMarket };
}

async function loadRips(): Promise<RipAcc[]> {
  const d = await sha8('account:Rip');
  const list = await rpc<{ pubkey: string; account: { data: [string, string] } }[]>(DEVNET_RPC, 'getProgramAccounts', [
    PROGRAM_ID.toBase58(),
    { encoding: 'base64', commitment: 'confirmed', filters: [{ memcmp: { offset: 0, bytes: bs58.encode(d) } }] },
  ]);
  return list.map((a) => decodeRip(a.pubkey, Uint8Array.from(atob(a.account.data[0]), (c) => c.charCodeAt(0))));
}

// The resolver signs with RESOLVER_SECRET_KEY from Supabase function secrets (devnet only).

function loadKeypair(): Keypair {
  const raw = (Deno.env.get('RESOLVER_SECRET_KEY') ?? '').trim();
  if (!raw) {
    throw new Error('RESOLVER_SECRET_KEY is not set. Add it to your Supabase function secrets.');
  }
  const bytes = raw.startsWith('[') ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw);
  return Keypair.fromSecretKey(bytes);
}

interface MemoInfo { key: string; prefix: string; uuid: string }
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const MEMO_RE = new RegExp(`^([a-z0-9_]+(?:-[a-z0-9_]+)*?)-(${UUID})(?::(.*))?$`, 'i');
const HAS_UUID_RE = new RegExp(UUID, 'i');
const parseMemo = (raw: string): MemoInfo | null => {
  const m = MEMO_RE.exec(raw.trim());
  return m ? { key: `${m[1]}-${m[2]}`, prefix: m[1], uuid: m[2] } : null;
};
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

interface RawIx { programId: string; program?: string; parsed?: unknown; accounts?: string[] }
interface RawTB { accountIndex: number; mint: string; owner?: string; uiTokenAmount: { amount: string; decimals: number } }
interface RawTx {
  slot: number;
  blockTime: number | null;
  meta: { err: unknown; preTokenBalances?: RawTB[]; postTokenBalances?: RawTB[]; logMessages?: string[]; innerInstructions?: { instructions: RawIx[] }[] } | null;
  transaction: { message: { accountKeys: { pubkey: string; signer?: boolean }[]; instructions: RawIx[] } };
}
interface RawSig { signature: string; slot: number; err: unknown; memo: string | null; blockTime: number | null }
interface Part { kind: 'purchase' | 'opened' | 'buyback'; signature: string; slot: number; time: number | null; memo: MemoInfo; ripper: string; price?: number; amount?: number; cardMint?: string }

const txCache = new Map<string, RawTx | null>();
async function getTxOn(mode: Mode, sig: string): Promise<RawTx | null> {
  const k = `${mode}:${sig}`;
  if (txCache.has(k)) return txCache.get(k)!;
  const tx = await rpc<RawTx | null>(RPCS[mode], 'getTransaction', [sig, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }]);
  if (tx) txCache.set(k, tx);
  return tx;
}
const getTx = (sig: string) => getTxOn('real', sig);
const getSigs = (address: string, opts: Record<string, unknown>) => main<RawSig[]>('getSignaturesForAddress', [address, { commitment: 'confirmed', ...opts }]);

function classify(tx: RawTx | null, signature: string): Part | null {
  if (!tx?.meta || tx.meta.err) return null;
  const ixs = [...tx.transaction.message.instructions, ...(tx.meta.innerInstructions ?? []).flatMap((i) => i.instructions)];
  const memos = new Set<string>();
  for (const ix of ixs) if ((MEMO_PROGRAMS.has(ix.programId) || ix.program === 'spl-memo') && typeof ix.parsed === 'string') memos.add(ix.parsed);
  for (const log of tx.meta.logMessages ?? []) {
    const m = /^Program log: Memo \(len \d+\): "(.*)"$/.exec(log);
    if (m) memos.add(m[1]);
  }
  const memo = [...memos].map(parseMemo).find((m): m is MemoInfo => !!m);
  if (!memo) return null;
  const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey);
  if (!keys.some((k) => GACHA.has(k))) return null;

  const rows = new Map<number, { account: string; owner: string; mint: string; decimals: number; delta: number }>();
  const applyBal = (list: RawTB[] | undefined, sign: 1 | -1) => {
    for (const b of list ?? []) {
      const ui = Number(b.uiTokenAmount.amount) / 10 ** b.uiTokenAmount.decimals;
      const row = rows.get(b.accountIndex) ?? { account: keys[b.accountIndex], owner: b.owner ?? '', mint: b.mint, decimals: b.uiTokenAmount.decimals, delta: 0 };
      if (!row.owner && b.owner) row.owner = b.owner;
      row.delta = round6(row.delta + sign * ui);
      rows.set(b.accountIndex, row);
    }
  };
  applyBal(tx.meta.preTokenBalances, -1);
  applyBal(tx.meta.postTokenBalances, 1);
  const deltas = [...rows.values()].filter((r) => r.delta !== 0);
  const usdc = deltas.filter((d) => d.mint === CC.USDC_MINT);
  const isGacha = (d: { owner: string; account: string }) => GACHA.has(d.owner) || GACHA_USDC.has(d.account);
  const gachaDelta = round6(usdc.filter(isGacha).reduce((s, d) => s + d.delta, 0));

  let nft: { mint: string; to: string } | null = null;
  const incoming = deltas.find((d) => d.mint !== CC.USDC_MINT && d.decimals === 0 && d.delta > 0);
  if (incoming) nft = { mint: incoming.mint, to: incoming.owner };
  else {
    const core = ixs.find((ix) => ix.programId === CC.MPL_CORE && ix.accounts && ix.accounts.length >= 5);
    if (core?.accounts) nft = { mint: core.accounts[0], to: core.accounts[4] };
  }

  const base = { signature, slot: tx.slot, time: tx.blockTime, memo };
  if (gachaDelta > 0) {
    const payer = usdc.find((d) => !isGacha(d) && d.delta < 0);
    return payer ? { ...base, kind: 'purchase', ripper: payer.owner, price: gachaDelta } : null;
  }
  if (gachaDelta < 0) {
    const to = usdc.find((d) => !isGacha(d) && d.delta > 0);
    return to ? { ...base, kind: 'buyback', ripper: to.owner, amount: -gachaDelta, cardMint: nft?.mint } : null;
  }
  if (nft && nft.to && !CC_ADDRESSES.has(nft.to)) return { ...base, kind: 'opened', ripper: nft.to, cardMint: nft.mint };
  return null;
}

type PackStatus = {
  pack: { transaction_signature: string | null; pack_type?: string | null; status?: string | null } | null;
  send: { transaction_signature: string | null; nft_address?: string | null } | null;
  buyback: { refund_amount: string | null; transaction_signature: string | null; status: string | null; webhook_confirmed?: boolean }[];
};
async function ccStatus(memo: string, base = CC.API_BASE): Promise<PackStatus | null> {
  try {
    const res = await fetch(`${base}/api/pack/status?memo=${encodeURIComponent(memo)}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    return (await res.json()) as PackStatus;
  } catch {
    return null;
  }
}

/** GET /api/buyback/check?memo= (buybackAmount is a 6-decimal string). */
async function ccBuybackCheck(memo: string, base = CC.API_BASE): Promise<{ usd: number; signature?: string } | null> {
  try {
    const res = await fetch(`${base}/api/buyback/check?memo=${encodeURIComponent(memo)}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const j = (await res.json()) as { exists?: boolean; buybackAmount?: string | number; transactionSignature?: string };
    return j.exists && j.buybackAmount != null ? { usd: Number(j.buybackAmount) / USDC, signature: j.transactionSignature } : null;
  } catch {
    return null;
  }
}

/** GET /api/buyback/available?nft= (amount is 6 decimals; only while the offer is open). */
async function ccBuybackAvailable(nft: string, base = CC.API_BASE): Promise<number | null> {
  try {
    const res = await fetch(`${base}/api/buyback/available?nft=${encodeURIComponent(nft)}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const j = (await res.json()) as { available?: boolean; amount?: number | string };
    return j.available && j.amount != null ? Number(j.amount) / USDC : null;
  } catch {
    return null;
  }
}

/** GET /api/getAllWinners?wallet=. Rows carry no memo, so the win is matched by card mint. files[0] is the card face. */
async function winnerMeta(wallet: string, mint: string, base = CC.API_BASE): Promise<CardMeta | null> {
  try {
    const res = await fetch(`${base}/api/getAllWinners?wallet=${encodeURIComponent(wallet)}`, { signal: AbortSignal.timeout(12000) });
    if (!res.ok) return null;
    const body = (await res.json()) as {
      data?: {
        nft_address: string;
        nft?: { content?: { metadata?: { name?: string; attributes?: { trait_type?: string; value?: unknown }[] }; files?: { cc_cdn?: string; cdn_uri?: string; uri?: string }[] } };
      }[];
    };
    const w = body.data?.find((x) => x.nft_address === mint);
    if (!w) return null;
    const attrs: Record<string, string> = {};
    for (const a of w.nft?.content?.metadata?.attributes ?? []) if (a.trait_type) attrs[String(a.trait_type)] = String(a.value ?? '');
    const find = (re: RegExp) => Object.entries(attrs).find(([k]) => re.test(k))?.[1];
    const name = w.nft?.content?.metadata?.name?.trim() || mint;
    const f = w.nft?.content?.files?.[0];
    const company = find(/grading company|grader|^company$/i);
    const gradeNum = find(/^(the )?grade$/i);
    const fromName = /\b(PSA|BGS|CGC|SGC|CBCS|TAG|Beckett)\s*([\d.]+)/i.exec(name);
    const grade = company && gradeNum ? `${company} ${gradeNum}` : fromName ? `${fromName[1].toUpperCase()} ${fromName[2]}` : gradeNum;
    return { mint, name, image: f?.cc_cdn || f?.cdn_uri || f?.uri || undefined, grade, cert: find(/cert/i) ?? find(/serial/i) };
  } catch {
    return null;
  }
}

interface CardMeta { mint: string; name: string; image?: string; grade?: string; cert?: string; set?: string }
async function cardMeta(mint: string, mode: Mode = 'real'): Promise<CardMeta | null> {
  const asset = await rpc<{
    content?: { metadata?: { name?: string; attributes?: { trait_type?: string; value?: unknown }[] }; links?: { image?: string }; files?: { uri?: string; cdn_uri?: string; mime?: string }[] };
  } | null>(RPCS[mode], 'getAsset', { id: mint });
  if (!asset?.content) return null;
  const attrs: Record<string, string> = {};
  for (const a of asset.content.metadata?.attributes ?? []) if (a.trait_type) attrs[String(a.trait_type)] = String(a.value ?? '');
  const find = (re: RegExp) => Object.entries(attrs).find(([k]) => re.test(k))?.[1];
  const name = asset.content.metadata?.name?.trim() || mint;
  const files = asset.content.files ?? [];
  const img = files.find((f) => f.mime?.startsWith('image'));
  const image = asset.content.links?.image || img?.cdn_uri || img?.uri || files[0]?.uri;
  const company = find(/grading company|grader|^company$/i);
  const gradeNum = find(/^(the )?grade$/i);
  const fromName = /\b(PSA|BGS|CGC|SGC|CBCS|TAG|Beckett)\s*([\d.]+)/i.exec(name);
  const grade = company && gradeNum ? `${company} ${gradeNum}` : fromName ? `${fromName[1].toUpperCase()} ${fromName[2]}` : gradeNum;
  const cert = find(/cert/i) ?? find(/serial/i);
  return { mint, name, image, grade, cert, set: find(/^set$|set name/i) };
}

type Found =
  | { state: 'none'; detail: string }
  | { state: 'mismatch'; detail: string; purchase: Part }
  | { state: 'pending'; detail: string; purchase: Part }
  | {
      state: 'ready';
      mode: Mode;
      purchase: Part;
      opened: Part;
      card: CardMeta;
      value: number;
      buybackSig?: string;
      valueSource: 'buyback_tx' | 'cc_api';
      packType?: string;
      packName: string;
      packLabel: string;
      flags: string[];
    };

/** Pack name and label from /api/machines, plus a flag when the listed price differs from what was paid. */
async function packIdentity(base: string, code: string, paid: number, flags: string[]) {
  const list = await machines(base);
  const machine = list.find((m) => m.code === code);
  if (machine && Math.abs(machine.price - paid) > 0.005) {
    flags.push(`Collector Crypt lists ${machine.name} at ${priceText(machine.price)}, but ${priceText(paid)} was paid onchain. Using the onchain amount.`);
  }
  const packName = machine?.name ?? humanize(code);
  const packLabel = /\$\d/.test(packName) ? packName : `${packName} ${priceText(paid)}`;
  return { machine, packName, packLabel };
}

// ───────── B. Fallback: first mainnet purchase after the lock ─────────
async function firstMainnetPurchase(rip: RipAcc): Promise<Part | null> {
  const sigs = (await getSigs(rip.ripper, { limit: 100 }))
    .filter((s) => !s.err && s.blockTime != null && s.blockTime > rip.lockedAt && (s.memo == null || HAS_UUID_RE.test(s.memo)))
    .sort((a, b) => a.slot - b.slot);
  for (const s of sigs) {
    const p = classify(await getTx(s.signature), s.signature);
    if (p?.kind === 'purchase' && p.ripper === rip.ripper) return p;
  }
  return null;
}

async function settleMainnet(rip: RipAcc, purchase: Part): Promise<Found> {
  const packPrice = Number(rip.packPrice) / USDC;
  if (Math.abs((purchase.price ?? 0) - packPrice) > 0.005) {
    return { state: 'mismatch', detail: `First pack after lock cost $${purchase.price}, market is for $${packPrice}.`, purchase };
  }
  // Pack identity: the API's pack_type, never the memo slug. The market stores the packType as its pack_name.
  const key = purchase.memo.key;
  const flags: string[] = [];
  const st = await ccStatus(key);
  const list = await machines();
  const apiType = st?.pack?.pack_type ?? undefined;
  const marketMachine = list.find((m) => m.code === rip.packName);
  if (apiType && marketMachine && apiType !== rip.packName) {
    return { state: 'mismatch', detail: `First pack after lock is "${apiType}", market is for "${rip.packName}".`, purchase };
  }
  if (marketMachine && !apiType) flags.push('Collector Crypt did not report the pack type, so it could not be cross-checked. The onchain price matched.');
  const { machine, packName, packLabel } = await packIdentity(CC.API_BASE, apiType ?? rip.packName, purchase.price ?? 0, flags);

  let opened: Part | null = null;
  let buyback: Part | null = null;
  const consider = (p: Part | null) => {
    if (!p || p.memo.key !== key) return;
    if (p.kind === 'opened' && !opened) opened = p;
    if (p.kind === 'buyback' && !buyback) buyback = p;
  };
  const later = await getSigs(rip.ripper, { limit: 100, until: purchase.signature });
  for (const s of later) {
    if (opened && buyback) break;
    if (s.err || (s.memo && !s.memo.includes(key))) continue;
    if (!s.memo && Math.abs(s.slot - purchase.slot) > 4500) continue;
    consider(classify(await getTx(s.signature), s.signature));
  }
  const api = st;
  if (!opened && api) {
    for (const sig of [api.send?.transaction_signature, api.pack?.transaction_signature]) if (sig) consider(classify(await getTx(sig), sig));
  }
  if (!opened) return { state: 'pending', detail: 'Pack bought, waiting for the card to be delivered.', purchase };
  const op = opened as Part;

  if (!buyback && op.cardMint) {
    for (const s of await getSigs(op.cardMint, { limit: 50 })) {
      if (s.err || !s.memo || !s.memo.includes(key)) continue;
      consider(classify(await getTx(s.signature), s.signature));
      if (buyback) break;
    }
  }
  // Value = buyback amount. Onchain buyback tx first (chain wins); then buyback/check, pack/status, buyback/available.
  let value: number | null = buyback ? (buyback as Part).amount ?? null : null;
  let buybackSig = buyback ? (buyback as Part).signature : undefined;
  let valueSource: 'buyback_tx' | 'cc_api' = 'buyback_tx';
  const chk = await ccBuybackCheck(key);
  if (value != null) {
    if (chk && Math.abs(chk.usd - value) > 0.01) {
      flags.push(`Collector Crypt reports a ${priceText(chk.usd)} buyback, but ${priceText(value)} was paid onchain. Using the onchain amount.`);
    }
  } else {
    valueSource = 'cc_api';
    if (chk) {
      value = chk.usd;
      buybackSig = chk.signature;
    } else {
      const bb = api?.buyback?.find((b) => b.status === 'confirmed' || b.webhook_confirmed) ?? api?.buyback?.[0];
      if (bb?.refund_amount) {
        value = Number(bb.refund_amount) / USDC;
        buybackSig = bb.transaction_signature ?? undefined;
      } else {
        value = await ccBuybackAvailable(op.cardMint!);
      }
    }
  }
  if (value == null) return { state: 'pending', detail: 'Card delivered, waiting for its buyback value.', purchase };

  // Card art, name and grade: getAllWinners first (cc_cdn), then the onchain asset.
  const [win, das] = await Promise.all([winnerMeta(rip.ripper, op.cardMint!), cardMeta(op.cardMint!).catch(() => null)]);
  if (!win && !das) return { state: 'pending', detail: 'Card delivered, metadata not available yet.', purchase };
  const card: CardMeta = {
    mint: op.cardMint!,
    name: win?.name ?? das!.name,
    image: win?.image ?? das?.image,
    grade: win?.grade ?? das?.grade,
    cert: win?.cert ?? das?.cert,
    set: das?.set,
  };
  if (st?.send?.nft_address && st.send.nft_address !== op.cardMint) {
    flags.push('Collector Crypt reports a different card than the onchain delivery. Using the onchain card.');
  }
  return { state: 'ready', mode: 'real', purchase, opened: op, card, value, buybackSig, valueSource, packType: machine?.code ?? apiType, packName, packLabel, flags };
}

// ───────── A. In-app rips bound through hitz-gacha ─────────
interface PackRow {
  memo: string;
  mode: Mode;
  player: string;
  pack_type: string;
  price: number;
  purchase_sig: string | null;
  card_mint: string | null;
  card_name: string | null;
  card_image: string | null;
  card_grade: string | null;
  card_cert: string | null;
  transfer_sig: string | null;
}
interface HitzPick { row: PackRow; purchase: Part; st: PackStatus | null }

/** The ripper's token change on the payment mint (USDC on mainnet, USDC-Dev on devnet), as a positive price. */
function paidAmount(tx: RawTx, ripper: string): number | null {
  let delta = 0;
  let seen = false;
  const mints = new Set([CC.USDC_MINT, CC.USDC_DEV_MINT]);
  for (const [list, sign] of [[tx.meta?.preTokenBalances, -1], [tx.meta?.postTokenBalances, 1]] as const) {
    for (const b of list ?? []) {
      if (b.owner !== ripper || !mints.has(b.mint)) continue;
      seen = true;
      delta += sign * (Number(b.uiTokenAmount.amount) / 10 ** b.uiTokenAmount.decimals);
    }
  }
  return seen && delta < 0 ? round6(-delta) : null;
}

/** { rows, pick }: every HITZ pack for the rip, and the earliest one paid onchain after the lock by the ripper. */
async function hitzPurchase(sb: SupabaseClient, rip: RipAcc): Promise<{ rows: number; pick: HitzPick | null }> {
  const { data } = await sb.from('rip_packs').select('*').eq('rip', rip.address).order('created_at', { ascending: true });
  const rows = (data ?? []) as PackRow[];
  let pick: HitzPick | null = null;
  for (const row of rows) {
    if (row.player !== rip.ripper) continue;
    const st = await ccStatus(row.memo, BASES[row.mode]);
    const sig = st?.pack?.transaction_signature ?? row.purchase_sig;
    if (!sig) continue;
    const tx = await getTxOn(row.mode, sig).catch(() => null);
    if (!tx?.meta || tx.meta.err || tx.blockTime == null || tx.blockTime <= rip.lockedAt) continue;
    if (!tx.transaction.message.accountKeys.some((k) => k.pubkey === rip.ripper && k.signer)) continue;
    if (!JSON.stringify(tx.meta.logMessages ?? []).includes(row.memo) && !JSON.stringify(tx.transaction.message.instructions).includes(row.memo)) continue;
    const purchase: Part = {
      kind: 'purchase',
      signature: sig,
      slot: tx.slot,
      time: tx.blockTime,
      memo: parseMemo(row.memo) ?? { key: row.memo, prefix: '', uuid: '' },
      ripper: rip.ripper,
      price: paidAmount(tx, rip.ripper) ?? Number(row.price),
    };
    if (!pick || (purchase.time ?? 0) < (pick.purchase.time ?? 0)) pick = { row, purchase, st };
  }
  return { rows: rows.length, pick };
}

async function settleHitz(rip: RipAcc, { row, purchase, st }: HitzPick): Promise<Found> {
  const mode = row.mode;
  const base = BASES[mode];
  const flags: string[] = [];
  const packPrice = Number(rip.packPrice) / USDC;
  if (Math.abs((purchase.price ?? 0) - packPrice) > 0.005) {
    return { state: 'mismatch', detail: `The pack cost $${purchase.price}, market is for $${packPrice}.`, purchase };
  }
  const apiType = st?.pack?.pack_type ?? row.pack_type;
  // Test mode may use a dev pack at the market's price when the market's pack has no dev equivalent (price is checked above).
  if (apiType !== rip.packName) {
    if (mode !== 'test') return { state: 'mismatch', detail: `The pack is "${apiType}", market is for "${rip.packName}".`, purchase };
    flags.push(`Test mode: pulled from the dev pack "${apiType}" (same price) instead of "${rip.packName}".`);
  }
  const { machine, packName, packLabel } = await packIdentity(base, apiType, purchase.price ?? 0, flags);

  // The card: pack/status send record, else what openPack returned. Its transfer tx must be on chain.
  const mint = st?.send?.nft_address ?? row.card_mint;
  const transferSig = st?.send?.transaction_signature ?? row.transfer_sig;
  if (!mint || !transferSig) return { state: 'pending', detail: 'Pack bought, waiting for the card to be delivered.', purchase };
  const ttx = await getTxOn(mode, transferSig).catch(() => null);
  if (!ttx?.meta || ttx.meta.err) return { state: 'pending', detail: 'Card transfer not confirmed onchain yet.', purchase };
  const ttxText = JSON.stringify(ttx);
  if (!ttxText.includes(mint)) return { state: 'pending', detail: 'Card transfer does not reference the pulled card yet.', purchase };
  if (!ttxText.includes(rip.ripper)) flags.push('The card transfer does not show the ripper wallet. Collector Crypt reports it as delivered.');
  if (row.card_mint && row.card_mint !== mint) flags.push('openPack and pack/status disagree on the card. Using pack/status.');
  const opened: Part = { kind: 'opened', signature: transferSig, slot: ttx.slot, time: ttx.blockTime, memo: purchase.memo, ripper: rip.ripper, cardMint: mint };

  // Value: /api/buyback/check?memo= (6 decimals), then a confirmed buyback in pack/status, then the open offer.
  let value: number | null = null;
  let buybackSig: string | undefined;
  const chk = await ccBuybackCheck(row.memo, base);
  if (chk) {
    value = chk.usd;
    buybackSig = chk.signature;
  } else {
    const bb = st?.buyback?.find((b) => b.status === 'confirmed' || b.webhook_confirmed);
    if (bb?.refund_amount) {
      value = Number(bb.refund_amount) / USDC;
      buybackSig = bb.transaction_signature ?? undefined;
    } else {
      value = await ccBuybackAvailable(mint, base);
    }
  }
  if (value == null) return { state: 'pending', detail: 'Card delivered, waiting for its buyback value.', purchase };

  // Card art: openPack's nftWon (cc_cdn), then getAllWinners, then the onchain asset.
  let card: CardMeta | null = row.card_name && row.card_mint === mint ? { mint, name: row.card_name, image: row.card_image ?? undefined, grade: row.card_grade ?? undefined, cert: row.card_cert ?? undefined } : null;
  if (!card?.image) {
    const [win, das] = await Promise.all([winnerMeta(rip.ripper, mint, base), cardMeta(mint, mode).catch(() => null)]);
    const name = card?.name ?? win?.name ?? das?.name;
    if (!name) return { state: 'pending', detail: 'Card delivered, metadata not available yet.', purchase };
    card = { mint, name, image: win?.image ?? das?.image, grade: card?.grade ?? win?.grade ?? das?.grade, cert: card?.cert ?? win?.cert ?? das?.cert, set: das?.set };
  }
  return { state: 'ready', mode, purchase, opened, card, value, buybackSig, valueSource: 'cc_api', packType: machine?.code ?? apiType, packName, packLabel, flags };
}

async function findRip(sb: SupabaseClient, rip: RipAcc): Promise<Found> {
  const [{ rows, pick }, legacy] = await Promise.all([hitzPurchase(sb, rip), firstMainnetPurchase(rip)]);
  // The first purchase after the lock wins. A real-mode HITZ purchase is also the mainnet purchase (same signature).
  if (pick && (!legacy || legacy.signature === pick.purchase.signature || (pick.purchase.time ?? 0) <= (legacy.time ?? Infinity))) {
    return settleHitz(rip, pick);
  }
  if (legacy) return settleMainnet(rip, legacy);
  return { state: 'none', detail: rows ? 'Pack generated in HITZ, waiting for the ripper to pay.' : 'Waiting for a Collector Crypt pack purchase after lock.' };
}

async function sendIx(conn: Connection, kp: Keypair, ix: TransactionInstruction): Promise<string> {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: kp.publicKey, blockhash, lastValidBlockHeight }).add(ix);
  tx.sign(kp);
  const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  const res = await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed');
  if (res.value.err) throw new Error(`Transaction failed: ${JSON.stringify(res.value.err)}`);
  return sig;
}

async function resolveIx(rip: RipAcc, resolver: PublicKey, pulled: bigint, ripSig: Uint8Array) {
  const data = new Uint8Array(8 + 8 + 64);
  data.set(await sha8('global:resolve_rip'), 0);
  new DataView(data.buffer).setBigUint64(8, pulled, true);
  data.set(ripSig, 16);
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: new PublicKey(rip.address), isSigner: false, isWritable: true },
      { pubkey: new PublicKey(rip.hitMarket), isSigner: false, isWritable: true },
      { pubkey: new PublicKey(rip.chaseMarket), isSigner: false, isWritable: true },
      { pubkey: resolver, isSigner: true, isWritable: false },
    ],
    data: Buffer.from(data),
  });
}
async function refundIx(rip: RipAcc, caller: PublicKey) {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: new PublicKey(rip.address), isSigner: false, isWritable: true },
      { pubkey: caller, isSigner: true, isWritable: false },
    ],
    data: Buffer.from(await sha8('global:trigger_refund')),
  });
}

async function lockSig(rip: RipAcc): Promise<string | null> {
  const sigs = await rpc<RawSig[]>(DEVNET_RPC, 'getSignaturesForAddress', [rip.address, { limit: 50, commitment: 'confirmed' }]);
  return sigs.find((s) => BigInt(s.slot) === rip.lockSlot)?.signature ?? null;
}

const priceText = (n: number) => `$${n % 1 === 0 ? n.toFixed(0) : n.toFixed(2)}`;
const iso = (sec: number | null) => (sec ? new Date(sec * 1000).toISOString() : null);

async function writeSettled(sb: SupabaseClient, rip: RipAcc, f: Extract<Found, { state: 'ready' }>, resolveSig: string | null) {
  const packPrice = f.purchase.price!;
  const ripPrice = Number(rip.packPrice) / USDC;
  const row = {
    session_id: rip.address,
    source: 'onchain',
    rip_id: Number(rip.id),
    ripper: rip.ripper,
    rip_mode: f.mode,
    pack_id: f.packType ?? rip.packName,
    pack_name: rip.packName,
    pack_label: f.packLabel,
    pack_type: f.packType ?? null,
    value_source: f.valueSource,
    flags: f.flags.length ? f.flags : null,
    pack_price: packPrice,
    card_mint: f.card.mint,
    card_name: f.card.name,
    card_grade: f.card.grade ?? null,
    card_image: f.card.image ?? null,
    card_cert: f.card.cert ?? null,
    cert_id: f.card.cert ?? null,
    card_value: f.value,
    hit: f.value > ripPrice,
    chase: f.value >= Number(rip.chaseThreshold) / USDC,
    multiplier: packPrice > 0 ? f.value / packPrice : 0,
    memo: f.purchase.memo.key,
    rip_sig: f.opened.signature,
    rip_slot: f.opened.slot,
    ripped_at: iso(f.opened.time),
    purchase_sig: f.purchase.signature,
    purchase_slot: f.purchase.slot,
    purchased_at: iso(f.purchase.time),
    buyback_sig: f.buybackSig ?? null,
    lock_sig: await lockSig(rip),
    lock_slot: Number(rip.lockSlot),
    locked_at: iso(rip.lockedAt),
    resolve_sig: resolveSig,
    settled_at: new Date().toISOString(),
  };
  const { error } = await sb.from('settled_rips').upsert(row, { onConflict: 'session_id' });
  if (error) throw new Error(`settled_rips: ${error.message}`);
  await sb
    .from('bet_results')
    .update({ card_name: row.card_name, card_image: row.card_image, card_value: row.card_value, pack_label: row.pack_label })
    .eq('session_id', rip.address);
}

async function log(sb: SupabaseClient, rip: string, status: string, detail: string) {
  const { data } = await sb.from('resolver_log').select('status,detail').eq('rip', rip).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (data?.status === status && data?.detail === detail) return;
  await sb.from('resolver_log').insert({ rip, status, detail });
}

function kickIndexer(rebuild?: string) {
  const url = `${Deno.env.get('SUPABASE_URL')}/functions/v1/hitz-indexer`;
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, 'x-hitz-internal': '1' },
    body: JSON.stringify(rebuild ? { rebuild } : { force: true }),
  }).catch(() => null);
}

async function run(sb: SupabaseClient, force: boolean) {
  const { data: state } = await sb.from('indexer_state').select('last_run_at').eq('id', 'resolver').maybeSingle();
  if (!force && state?.last_run_at && Date.now() - new Date(state.last_run_at).getTime() < MIN_INTERVAL_MS) return { skipped: true };
  await sb.from('indexer_state').upsert({ id: 'resolver', last_run_at: new Date().toISOString(), updated_at: new Date().toISOString() });

  const kp = loadKeypair();
  const conn = new Connection(DEVNET_RPC, 'confirmed');
  const cfg = await conn.getAccountInfo(CONFIG_PDA);
  if (!cfg) throw new Error('Config account not found on devnet.');
  const onchainResolver = new PublicKey(cfg.data.slice(44, 76));
  const canResolve = onchainResolver.equals(kp.publicKey);

  const now = Math.floor(Date.now() / 1000);
  const rips = await loadRips();
  const results: { rip: string; status: string; detail?: string }[] = [];

  for (const rip of rips.filter((r) => r.status === 1)) {
    const age = now - rip.lockedAt;
    try {
      const f = await findRip(sb, rip);
      if (f.state === 'ready') {
        if (!canResolve) {
          await log(sb, rip.address, 'blocked', `Resolver key ${kp.publicKey.toBase58()} is not the onchain resolver ${onchainResolver.toBase58()}.`);
          results.push({ rip: rip.address, status: 'blocked' });
          continue;
        }
        const pulled = BigInt(Math.round(f.value * USDC));
        const sig = await sendIx(conn, kp, await resolveIx(rip, kp.publicKey, pulled, bs58.decode(f.opened.signature)));
        await writeSettled(sb, rip, f, sig);
        await log(sb, rip.address, 'resolved', `${f.card.name} · $${f.value} · ${f.mode} · ${sig}`);
        await kickIndexer(rip.address);
        results.push({ rip: rip.address, status: 'resolved' });
        continue;
      }
      const deadline = f.state === 'pending' ? UNVALUED_REFUND_SEC : NO_RIP_REFUND_SEC;
      if (age >= deadline) {
        const sig = await sendIx(conn, kp, await refundIx(rip, kp.publicKey));
        await log(sb, rip.address, 'refunded', `${f.detail} Refund mode: ${sig}`);
        await kickIndexer();
        results.push({ rip: rip.address, status: 'refunded', detail: f.detail });
      } else {
        await log(sb, rip.address, f.state, f.detail);
        results.push({ rip: rip.address, status: f.state, detail: f.detail });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await log(sb, rip.address, 'error', msg);
      results.push({ rip: rip.address, status: 'error', detail: msg });
    }
  }

  const resolved = rips.filter((r) => r.status === 2 && !r.refundMode);
  if (resolved.length) {
    const { data: have } = await sb.from('settled_rips').select('session_id').in('session_id', resolved.map((r) => r.address));
    const known = new Set((have ?? []).map((h: { session_id: string }) => h.session_id));
    for (const rip of resolved.filter((r) => !known.has(r.address)).slice(0, 3)) {
      try {
        const f = await findRip(sb, rip);
        if (f.state === 'ready') {
          await writeSettled(sb, rip, f, null);
          await kickIndexer(rip.address);
          results.push({ rip: rip.address, status: 'backfilled' });
        }
      } catch (e) {
        await log(sb, rip.address, 'error', e instanceof Error ? e.message : String(e));
      }
    }
  }
  return { resolver: kp.publicKey.toBase58(), onchainResolver: onchainResolver.toBase58(), results };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    // hitz-gacha forces a run right after a pack opens; everyone else is rate-limited.
    const force = req.headers.get('x-hitz-internal') === '1' && req.headers.get('authorization') === `Bearer ${serviceKey}`;
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey, { auth: { persistSession: false } });
    return json({ ok: true, ...(await run(sb, force)) });
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
