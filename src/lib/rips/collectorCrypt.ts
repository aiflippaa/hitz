/**
 * Collector Crypt rip detection. Every address, program ID and parsing rule lives in this file.
 *
 * One rip = several mainnet transactions linked by a single memo "<slug>-<uuid>". The slug is the partner /
 * API-key slug ("cc" = Collector Crypt's own site, "comic" = a partner site), NOT the pack type. The pack type
 * comes from the Collector Crypt API (GET /api/pack/status); chain data decides money and wins disagreements.
 *
 *   1. Pack purchase  ripper → Gacha USDC account, memo attached.    Starts the rip. Price + fairness slot.
 *   2. Opened         prize wallet → ripper, card NFT, memo attached. The result: which card was pulled.
 *   3. Buyback        Gacha → ripper USDC, card → prize wallet.       Card value = USDC paid.
 *
 * The Gacha wallet pays fees on all of them, so the ripper is never the fee payer.
 * Pokémon cards are Token Metadata pNFTs; comic cards are Metaplex Core assets.
 */
import {
  fetchBuybackAvailable,
  fetchBuybackCheck,
  fetchPackStatus,
  findWinnerByMint,
  winnerCard,
  type PackStatus,
} from '../ccApi';
import { getMachine, humanizeCode, loadMachines } from '../machines';
import { RipError, toRipError } from './errors';
import { mainnetEndpoint, rpc } from './rpc';

// ───────────────────────────── Addresses (edit here) ─────────────────────────────

export const CC = {
  /** Receives pack payments, pays buybacks, fee payer on every rip tx. */
  GACHA_WALLETS: ['GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3'],
  /** Gacha's USDC token account(s). */
  GACHA_USDC_ACCOUNTS: ['D9CEogjHA6CpS12F8St9zpSco7pQKJB5uR1RqDsuzQZk'],
  /** Hold unopened prize cards. Pokémon (pNFT) and comics (Core). */
  PRIZE_WALLETS: ['HiGHqwYddP5N2waqUmXPdaASpMpUEvfqPr2fSawctEb', 'coMiCPLD4P8NV9Q6VDhwYUn9pkkgPwp74VyWdU7kMpA'],
  /** Metaplex Core collection for Collector Crypt cards. */
  COLLECTIONS: ['CCryptUfeFSZ3Fgc9FLeKrhLVAP67FSqi1GuVoj9CRac'],
  USDC_MINT: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  PROGRAMS: {
    MEMO: 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
    MEMO_V1: 'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo',
    MPL_CORE: 'CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d',
    TOKEN_METADATA: 'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s',
  },
  /** Public read-only API, used as a fallback for locating parts and buyback value. */
  API_BASE: 'https://gacha.collectorcrypt.com',
} as const;

const GACHA = new Set<string>(CC.GACHA_WALLETS);
const GACHA_USDC = new Set<string>(CC.GACHA_USDC_ACCOUNTS);
const CC_ADDRESSES = new Set<string>([...CC.GACHA_WALLETS, ...CC.GACHA_USDC_ACCOUNTS, ...CC.PRIZE_WALLETS, ...CC.COLLECTIONS]);
const MEMO_PROGRAMS = new Set<string>([CC.PROGRAMS.MEMO, CC.PROGRAMS.MEMO_V1]);

// ───────────────────────────── Public types ─────────────────────────────

export interface MemoInfo {
  /** Linking key "<slug>-<uuid>" without any ":suffix". */
  key: string;
  /** Partner / API-key slug ("cc", "comic"). Not the pack type. */
  prefix: string;
  uuid: string;
  /** Text after ":" (e.g. "buyback"), if any. */
  suffix?: string;
  raw: string;
}

interface PartBase {
  signature: string;
  slot: number;
  /** ms since epoch, null if the RPC didn't return a block time. */
  timestamp: number | null;
  memo: MemoInfo;
}
export interface PurchasePart extends PartBase {
  kind: 'purchase';
  ripper: string;
  priceUsdc: number;
}
export interface OpenedPart extends PartBase {
  kind: 'opened';
  ripper: string;
  cardMint: string;
  standard: 'pnft' | 'core';
}
export interface BuybackPart extends PartBase {
  kind: 'buyback';
  ripper: string;
  amountUsdc: number;
  cardMint?: string;
}
export type RipPart = PurchasePart | OpenedPart | BuybackPart;

export interface CardMeta {
  mint: string;
  name: string;
  image?: string;
  grade?: string;
  set?: string;
  attributes: Record<string, string>;
}

export type CardValueSource = 'buyback_tx' | 'cc_api';
export interface CardValue {
  usd: number;
  source: CardValueSource;
  signature?: string;
}

export interface ParsedRip {
  memo: string;
  /** Partner slug from the memo ("cc", "comic"). Informational only. */
  slug: string;
  /** packType from /api/pack/status, e.g. "pokemon_50". Undefined if the API had no answer. */
  packType?: string;
  /** Official pack name from /api/machines. */
  packName: string;
  /** "Pokemon $50 Pack" style label: name plus the price paid. */
  packLabel: string;
  /** Disagreements between API and chain. Chain wins; show these as warnings. */
  flags: string[];
  ripper: string;
  packPriceUsdc: number;
  card: CardMeta;
  cardValueUsd: number;
  valueSource: CardValueSource;
  outcome: 'HIT' | 'BRICK';
  /** card value / pack price */
  multiple: number;
  /** Pack purchase slot: the fairness slot compared against a market's lock slot. */
  slot: number;
  /** Pack purchase time, ms. */
  timestamp: number | null;
  openedSlot: number;
  openedAt: number | null;
  txs: { purchase: string; opened: string; buyback?: string };
}

// ───────────────────────────── Memo ─────────────────────────────

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const MEMO_RE = new RegExp(`^([a-z0-9_]+(?:-[a-z0-9_]+)*?)-(${UUID})(?::(.*))?$`, 'i');
const HAS_UUID_RE = new RegExp(UUID, 'i');

export function parseMemo(raw: string): MemoInfo | null {
  const m = MEMO_RE.exec(raw.trim());
  if (!m) return null;
  return { key: `${m[1]}-${m[2]}`, prefix: m[1], uuid: m[2], suffix: m[3] || undefined, raw };
}

const priceText = (n: number) => `$${n % 1 === 0 ? n.toFixed(0) : n.toFixed(2)}`;
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

// ───────────────────────────── Raw RPC shapes ─────────────────────────────

interface RawIx {
  programId: string;
  program?: string;
  parsed?: unknown;
  accounts?: string[];
}
interface RawTokenBalance {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string; decimals: number };
}
interface RawTx {
  slot: number;
  blockTime: number | null;
  meta: {
    err: unknown;
    preTokenBalances?: RawTokenBalance[];
    postTokenBalances?: RawTokenBalance[];
    logMessages?: string[];
    innerInstructions?: { index: number; instructions: RawIx[] }[];
  } | null;
  transaction: { signatures: string[]; message: { accountKeys: { pubkey: string }[]; instructions: RawIx[] } };
}
interface RawSig {
  signature: string;
  slot: number;
  err: unknown;
  memo: string | null;
  blockTime: number | null;
}

// ───────────────────────────── RPC helpers ─────────────────────────────

const B58_RE = /^[1-9A-HJ-NP-Za-km-z]+$/;
export const isSignature = (s: string) => B58_RE.test(s) && s.length >= 64 && s.length <= 90;
export const isAddress = (s: string) => B58_RE.test(s) && s.length >= 32 && s.length <= 44;

/** Confirmed transactions never change, so cache them for the session. */
const txCache = new Map<string, RawTx>();

async function getTx(signature: string): Promise<RawTx> {
  const hit = txCache.get(signature);
  if (hit) return hit;
  const tx = await rpc<RawTx | null>(mainnetEndpoint(), 'getTransaction', [
    signature,
    { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' },
  ]);
  if (!tx) throw new RipError('TX_NOT_FOUND', `No mainnet transaction ${signature.slice(0, 8)}… (wrong network, or not confirmed yet).`);
  txCache.set(signature, tx);
  return tx;
}

function getSigs(address: string, opts: { limit: number; before?: string; until?: string }) {
  return rpc<RawSig[]>(mainnetEndpoint(), 'getSignaturesForAddress', [address, { commitment: 'confirmed', ...opts }]);
}

export async function getMainnetSlot(): Promise<number> {
  return rpc<number>(mainnetEndpoint(), 'getSlot', [{ commitment: 'confirmed' }]);
}

// ───────────────────────────── Transaction parsing ─────────────────────────────

function allInstructions(tx: RawTx): RawIx[] {
  const inner = (tx.meta?.innerInstructions ?? []).flatMap((i) => i.instructions);
  return [...tx.transaction.message.instructions, ...inner];
}

function memosOf(tx: RawTx): string[] {
  const out = new Set<string>();
  for (const ix of allInstructions(tx)) {
    if ((MEMO_PROGRAMS.has(ix.programId) || ix.program === 'spl-memo') && typeof ix.parsed === 'string') out.add(ix.parsed);
  }
  for (const log of tx.meta?.logMessages ?? []) {
    const m = /^Program log: Memo \(len \d+\): "(.*)"$/.exec(log);
    if (m) out.add(m[1]);
  }
  return [...out];
}

interface Delta {
  account: string;
  owner: string;
  mint: string;
  decimals: number;
  delta: number;
}

/** Per token account balance change, in UI units. */
function tokenDeltas(tx: RawTx): Delta[] {
  const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey);
  const rows = new Map<number, Delta>();
  const apply = (list: RawTokenBalance[] | undefined, sign: 1 | -1) => {
    for (const b of list ?? []) {
      const ui = Number(b.uiTokenAmount.amount) / 10 ** b.uiTokenAmount.decimals;
      const row = rows.get(b.accountIndex) ?? {
        account: keys[b.accountIndex],
        owner: b.owner ?? '',
        mint: b.mint,
        decimals: b.uiTokenAmount.decimals,
        delta: 0,
      };
      if (!row.owner && b.owner) row.owner = b.owner;
      row.delta = round6(row.delta + sign * ui);
      rows.set(b.accountIndex, row);
    }
  };
  apply(tx.meta?.preTokenBalances, -1);
  apply(tx.meta?.postTokenBalances, 1);
  return [...rows.values()].filter((r) => r.delta !== 0);
}

/** Card movement: pNFT via token balances, Core via the transfer instruction (asset=0, new owner=4). */
function nftMove(tx: RawTx, deltas: Delta[]): { mint: string; to: string; from?: string; standard: 'pnft' | 'core' } | null {
  const nfts = deltas.filter((d) => d.mint !== CC.USDC_MINT && d.decimals === 0);
  const incoming = nfts.find((d) => d.delta > 0);
  if (incoming) return { mint: incoming.mint, to: incoming.owner, from: nfts.find((d) => d.delta < 0)?.owner, standard: 'pnft' };

  for (const ix of allInstructions(tx)) {
    if (ix.programId === CC.PROGRAMS.MPL_CORE && ix.accounts && ix.accounts.length >= 5) {
      return { mint: ix.accounts[0], to: ix.accounts[4], standard: 'core' };
    }
  }
  return null;
}

/** Classify one transaction as a rip part, or null if it isn't one. */
export function classifyRipTx(tx: RawTx, signature: string): RipPart | null {
  if (!tx.meta || tx.meta.err) return null;
  const memo = memosOf(tx).map(parseMemo).find((m): m is MemoInfo => !!m);
  if (!memo) return null;
  if (!tx.transaction.message.accountKeys.some((k) => GACHA.has(k.pubkey))) return null;

  const base = { signature, slot: tx.slot, timestamp: tx.blockTime ? tx.blockTime * 1000 : null, memo };
  const deltas = tokenDeltas(tx);
  const usdc = deltas.filter((d) => d.mint === CC.USDC_MINT);
  const isGacha = (d: Delta) => GACHA.has(d.owner) || GACHA_USDC.has(d.account);
  const gachaDelta = round6(usdc.filter(isGacha).reduce((s, d) => s + d.delta, 0));
  const nft = nftMove(tx, deltas);

  if (gachaDelta > 0) {
    const payer = usdc.find((d) => !isGacha(d) && d.delta < 0);
    return payer ? { ...base, kind: 'purchase', ripper: payer.owner, priceUsdc: gachaDelta } : null;
  }
  if (gachaDelta < 0) {
    const recipient = usdc.find((d) => !isGacha(d) && d.delta > 0);
    return recipient ? { ...base, kind: 'buyback', ripper: recipient.owner, amountUsdc: -gachaDelta, cardMint: nft?.mint } : null;
  }
  if (nft && nft.to && !CC_ADDRESSES.has(nft.to)) {
    return { ...base, kind: 'opened', ripper: nft.to, cardMint: nft.mint, standard: nft.standard };
  }
  return null;
}

/** Fetch + classify. Missing txs resolve to null; RPC failures still throw. */
async function getPartSafe(signature: string): Promise<RipPart | null> {
  try {
    return classifyRipTx(await getTx(signature), signature);
  } catch (e) {
    if (e instanceof RipError && e.code === 'TX_NOT_FOUND') return null;
    throw e;
  }
}

/** Signatures on `address` whose memo carries `key`, searched on both sides of an anchor tx. */
async function memoSignatures(address: string, key: string, anchor?: { signature: string; slot: number }): Promise<string[]> {
  const lists = anchor
    ? await Promise.all([getSigs(address, { limit: 100, before: anchor.signature }), getSigs(address, { limit: 100, until: anchor.signature })])
    : [await getSigs(address, { limit: 100 })];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of lists.flat()) {
    if (s.err || seen.has(s.signature) || s.signature === anchor?.signature) continue;
    // Some RPCs omit the memo field; then only look at txs within ~3 minutes of the anchor.
    const match = s.memo ? s.memo.includes(key) : !!anchor && Math.abs(s.slot - anchor.slot) < 450;
    if (match) {
      seen.add(s.signature);
      out.push(s.signature);
    }
  }
  return out;
}

// ───────────────────────────── Collector Crypt API (fallback) ─────────────────────────────

const ccPackStatus = (memo: string): Promise<PackStatus> => fetchPackStatus({ memo });

/** Pack identity from the API, plus any disagreement with what the chain shows. */
async function apiIdentity(memo: string, paidUsdc: number, openedMint: string) {
  const flags: string[] = [];
  const st = await ccPackStatus(memo).catch(() => null);
  await loadMachines().catch(() => undefined);
  const packType = st?.pack?.pack_type ?? undefined;
  const machine = packType ? getMachine(packType) : undefined;
  if (machine && Math.abs(machine.price - paidUsdc) > 0.005) {
    flags.push(`Collector Crypt lists ${machine.name} at ${priceText(machine.price)}, but ${priceText(paidUsdc)} was paid onchain. Using the onchain amount.`);
  }
  if (st?.send?.nft_address && st.send.nft_address !== openedMint) {
    flags.push('Collector Crypt reports a different card than the onchain delivery. Using the onchain card.');
  }
  const name = machine?.name ?? (packType ? humanizeCode(packType) : '');
  const packLabel = !name ? priceText(paidUsdc) : /\$\d/.test(name) ? name : `${name} ${priceText(paidUsdc)}`;
  return { packType, packName: name || priceText(paidUsdc), packLabel, flags };
}

// ───────────────────────────── Card metadata + value ─────────────────────────────

interface DasAsset {
  content?: {
    metadata?: { name?: string; attributes?: { trait_type?: string; value?: unknown }[] };
    links?: { image?: string };
    files?: { uri?: string; cdn_uri?: string; mime?: string }[];
  };
}

const findAttr = (attrs: Record<string, string>, re: RegExp) => Object.entries(attrs).find(([k]) => re.test(k))?.[1];

/** Name, image and grading info via Helius DAS (works for both pNFTs and Core assets). */
export async function getCardMeta(mint: string): Promise<CardMeta> {
  const asset = await rpc<DasAsset | null>(mainnetEndpoint(), 'getAsset', { id: mint });
  if (!asset?.content) throw new RipError('INCOMPLETE', `No metadata found for card ${mint}.`);

  const attributes: Record<string, string> = {};
  for (const a of asset.content.metadata?.attributes ?? []) {
    if (a.trait_type) attributes[String(a.trait_type)] = String(a.value ?? '');
  }
  const name = asset.content.metadata?.name?.trim() || mint;
  const files = asset.content.files ?? [];
  const image =
    asset.content.links?.image ||
    files.find((f) => f.mime?.startsWith('image'))?.cdn_uri ||
    files.find((f) => f.mime?.startsWith('image'))?.uri ||
    files[0]?.uri;

  const company = findAttr(attributes, /grading company|grader|^company$/i);
  const gradeNum = findAttr(attributes, /^(the )?grade$/i);
  const fromName = /\b(PSA|BGS|CGC|SGC|CBCS|TAG|Beckett)\s*([\d.]+)/i.exec(name);
  const grade = company && gradeNum ? `${company} ${gradeNum}` : fromName ? `${fromName[1].toUpperCase()} ${fromName[2]}` : gradeNum;

  return { mint, name, image, grade, set: findAttr(attributes, /^set$|set name/i), attributes };
}

/**
 * Card value = Collector Crypt's buyback price, in USD.
 * Sources, in order:
 *   1. Onchain buyback tx for this card (USDC paid by the Gacha wallet). Chain always wins.
 *   2. GET /api/buyback/check?memo=   (buybackAmount, 6 decimals)
 *   3. GET /api/pack/status buyback row
 *   4. GET /api/buyback/available?nft= (offer still open: amount, 6 decimals)
 * Without a memo, the most recent buyback of this card is used.
 */
export async function getCardValue(mint: string, opts: { memo?: string } = {}): Promise<CardValue> {
  const sigs = await getSigs(mint, { limit: 50 });
  for (const s of sigs) {
    if (s.err || !s.memo) continue;
    if (opts.memo ? !s.memo.includes(opts.memo) : !HAS_UUID_RE.test(s.memo)) continue;
    const part = await getPartSafe(s.signature);
    if (part?.kind === 'buyback' && (!part.cardMint || part.cardMint === mint)) {
      return { usd: part.amountUsdc, source: 'buyback_tx', signature: part.signature };
    }
  }

  let insured: number | null | undefined;
  let apiNote = '';
  if (opts.memo) {
    try {
      const chk = await fetchBuybackCheck(opts.memo);
      if (chk) return { usd: chk.usd, source: 'cc_api', signature: chk.signature };
      const st = await ccPackStatus(opts.memo);
      const bb = st.buyback?.find((b) => b.status === 'confirmed' || b.webhook_confirmed) ?? st.buyback?.[0];
      if (bb?.refund_amount) {
        return { usd: Number(bb.refund_amount) / 1e6, source: 'cc_api', signature: bb.transaction_signature ?? undefined };
      }
      insured = st.send?.insured_value;
    } catch {
      apiNote = ' The Collector Crypt API was unreachable from the browser.';
    }
  }
  try {
    const offer = await fetchBuybackAvailable(mint);
    if (offer != null) return { usd: offer, source: 'cc_api' };
  } catch {
    /* fall through to VALUE_NOT_FOUND */
  }

  throw new RipError(
    'VALUE_NOT_FOUND',
    `No buyback found for card ${mint.slice(0, 6)}… yet.` +
      (insured ? ` Collector Crypt lists an insured value of $${insured}, but HITZ settles on the buyback price.` : '') +
      apiNote,
  );
}

// ───────────────────────────── Rip assembly ─────────────────────────────

type Found = { purchase?: PurchasePart; opened?: OpenedPart; buyback?: BuybackPart };

async function collectParts(first: RipPart): Promise<Found> {
  const found: Found = {};
  const key = first.memo.key;
  const add = (p: RipPart | null) => {
    if (!p || p.memo.key !== key) return;
    if (p.kind === 'purchase' && !found.purchase) found.purchase = p;
    if (p.kind === 'opened' && !found.opened) found.opened = p;
    if (p.kind === 'buyback' && !found.buyback) found.buyback = p;
  };
  const complete = () => !!(found.purchase && found.opened && found.buyback);
  add(first);

  // 1. Ripper's history around the anchor tx.
  for (const sig of await memoSignatures(first.ripper, key, first)) {
    if (complete()) break;
    add(await getPartSafe(sig));
  }

  // 2. Card's history (catches buybacks long after the rip).
  const mint = found.opened?.cardMint ?? found.buyback?.cardMint;
  if (mint && !complete()) {
    for (const sig of await memoSignatures(mint, key)) {
      if (complete()) break;
      add(await getPartSafe(sig));
    }
  }

  // 3. Collector Crypt API as a last resort for locating the purchase / open.
  if (!found.purchase || !found.opened) {
    const st = await ccPackStatus(key).catch(() => null);
    const sigs = [st?.pack?.transaction_signature, st?.send?.transaction_signature, ...(st?.buyback ?? []).map((b) => b.transaction_signature)];
    for (const sig of sigs) if (sig && isSignature(sig)) add(await getPartSafe(sig));
  }
  return found;
}

/**
 * Parse a rip from any of its transactions (pack purchase, opened or buyback).
 * Fairness: with `afterSlot`, a rip whose pack purchase slot is ≤ afterSlot is rejected (TOO_EARLY).
 */
export async function getRipResult(signature: string, opts: { afterSlot?: number } = {}): Promise<ParsedRip> {
  const sig = signature.trim();
  if (!isSignature(sig)) throw new RipError('BAD_INPUT', 'That doesn’t look like a Solana transaction signature.');

  const first = classifyRipTx(await getTx(sig), sig);
  if (!first) {
    throw new RipError(
      'NOT_A_RIP',
      'This transaction has no Collector Crypt memo paired with a pack payment, card delivery or buyback from the Gacha wallet.',
    );
  }

  const { purchase, opened, buyback } = await collectParts(first);
  const key = first.memo.key;

  if (!purchase) throw new RipError('INCOMPLETE', `Found the ${first.kind} tx for ${key}, but not its pack purchase.`);
  if (opts.afterSlot != null && purchase.slot <= opts.afterSlot) {
    throw new RipError('TOO_EARLY', `Pack bought at slot ${purchase.slot}, at or before the lock slot ${opts.afterSlot}. Ignored.`);
  }
  if (!opened) throw new RipError('NOT_OPENED', `Pack ${key} is paid for but the card hasn’t been delivered yet.`);

  const [das, winner, value, identity] = await Promise.all([
    getCardMeta(opened.cardMint).catch(() => null),
    findWinnerByMint(purchase.ripper, opened.cardMint).catch(() => null),
    buyback
      ? Promise.resolve<CardValue>({ usd: buyback.amountUsdc, source: 'buyback_tx', signature: buyback.signature })
      : getCardValue(opened.cardMint, { memo: key }),
    apiIdentity(key, purchase.priceUsdc, opened.cardMint),
  ]);

  // Card art, name and grade from getAllWinners (cc_cdn first); the onchain asset is the fallback.
  const wc = winner ? winnerCard(winner) : null;
  if (!das && !wc) throw new RipError('INCOMPLETE', `No metadata found for card ${opened.cardMint}.`);
  const card: CardMeta = {
    mint: opened.cardMint,
    name: wc?.name ?? das?.name ?? opened.cardMint,
    image: wc?.image ?? das?.image,
    grade: wc?.grade ?? das?.grade,
    set: das?.set,
    attributes: das?.attributes ?? {},
  };

  const flags = [...identity.flags];
  if (buyback) {
    const api = await fetchBuybackCheck(key).catch(() => null);
    if (api && Math.abs(api.usd - buyback.amountUsdc) > 0.01) {
      flags.push(`Collector Crypt reports a ${priceText(api.usd)} buyback, but ${priceText(buyback.amountUsdc)} was paid onchain. Using the onchain amount.`);
    }
  }

  return {
    memo: key,
    slug: purchase.memo.prefix,
    packType: identity.packType,
    packName: identity.packName,
    packLabel: identity.packLabel,
    flags,
    ripper: purchase.ripper,
    packPriceUsdc: purchase.priceUsdc,
    card,
    cardValueUsd: value.usd,
    valueSource: value.source,
    outcome: value.usd > purchase.priceUsdc ? 'HIT' : 'BRICK',
    multiple: purchase.priceUsdc > 0 ? value.usd / purchase.priceUsdc : 0,
    slot: purchase.slot,
    timestamp: purchase.timestamp,
    openedSlot: opened.slot,
    openedAt: opened.timestamp,
    txs: { purchase: purchase.signature, opened: opened.signature, buyback: value.signature ?? buyback?.signature },
  };
}

// ───────────────────────────── Wallet scanning + watching ─────────────────────────────

/** Pack purchases by `wallet` with slot > afterSlot, oldest first. */
async function purchasesAfter(wallet: string, afterSlot: number, limit = 100): Promise<PurchasePart[]> {
  const sigs = (await getSigs(wallet, { limit }))
    .filter((s) => !s.err && s.slot > afterSlot && (s.memo == null || HAS_UUID_RE.test(s.memo)))
    .sort((a, b) => a.slot - b.slot);
  const out: PurchasePart[] = [];
  for (const s of sigs) {
    const p = await getPartSafe(s.signature);
    if (p?.kind === 'purchase' && p.ripper === wallet && p.slot > afterSlot) out.push(p);
  }
  return out;
}

/** Most recent pack purchases by a wallet, newest first. */
export async function findRecentRips(wallet: string, max = 6): Promise<PurchasePart[]> {
  if (!isAddress(wallet)) throw new RipError('BAD_INPUT', 'That doesn’t look like a Solana wallet address.');
  const all = await purchasesAfter(wallet, 0);
  return all.reverse().slice(0, max);
}

export type WatchStage = 'waiting' | 'purchased' | 'valuing';
export interface WatchStatus {
  stage: WatchStage;
  message: string;
  purchase?: PurchasePart;
}
export interface WatchOptions {
  intervalMs?: number;
  /** Stop with TIMEOUT after this long. Default 15 min. */
  timeoutMs?: number;
  onStatus?: (s: WatchStatus) => void;
  /** Transient RPC errors are reported and polling continues; anything else stops the watch. */
  onError?: (e: RipError) => void;
}

/**
 * Fires `callback` once, with the ripper's FIRST Collector Crypt rip whose pack purchase slot > afterSlot,
 * after the card is delivered and its value is known. Rips at or before afterSlot are ignored.
 * Returns a stop function.
 */
export function watchRipper(
  wallet: string,
  afterSlot: number,
  callback: (rip: ParsedRip) => void,
  opts: WatchOptions = {},
): () => void {
  const { intervalMs = 4000, timeoutMs = 15 * 60_000, onStatus, onError } = opts;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let purchase: PurchasePart | null = null;
  const startedAt = Date.now();

  const stop = () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };

  if (!isAddress(wallet)) {
    queueMicrotask(() => onError?.(new RipError('BAD_INPUT', 'That doesn’t look like a Solana wallet address.')));
    return stop;
  }

  const tick = async () => {
    if (stopped) return;
    try {
      if (!purchase) {
        purchase = (await purchasesAfter(wallet, afterSlot, 50))[0] ?? null;
        if (purchase && !stopped) {
          onStatus?.({ stage: 'purchased', purchase, message: `${priceText(purchase.priceUsdc)} pack bought at slot ${purchase.slot}. Waiting for the card…` });
        }
      }
      if (purchase) {
        try {
          const rip = await getRipResult(purchase.signature, { afterSlot });
          if (!stopped) {
            stop();
            callback(rip);
          }
          return;
        } catch (e) {
          const err = toRipError(e);
          if (err.code === 'NOT_OPENED') {
            onStatus?.({ stage: 'purchased', purchase, message: 'Pack bought. Waiting for the card to be delivered…' });
          } else if (err.code === 'VALUE_NOT_FOUND') {
            onStatus?.({ stage: 'valuing', purchase, message: 'Card delivered. Waiting for its buyback value…' });
          } else {
            throw err;
          }
        }
      }
    } catch (e) {
      const err = toRipError(e);
      onError?.(err);
      if (err.code !== 'RPC_FAILED') {
        stop();
        return;
      }
    }

    if (Date.now() - startedAt > timeoutMs) {
      stop();
      onError?.(new RipError('TIMEOUT', `No complete rip after slot ${afterSlot} within ${Math.round(timeoutMs / 60000)} min.`));
      return;
    }
    if (!stopped) timer = setTimeout(tick, intervalMs);
  };

  onStatus?.({ stage: 'waiting', message: `Watching for the first pack purchase after slot ${afterSlot.toLocaleString('en-US')}…` });
  void tick();
  return stop;
}
