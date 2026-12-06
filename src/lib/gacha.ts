/**
 * In-app ripping through the official Collector Crypt Gacha API, proxied by the `hitz-gacha` edge function
 * (the optional COLLECTORCRYPT_API_KEY stays server-side). Flow:
 *   generate (memo is bound to the rip BEFORE signing) -> sign in the wallet -> submit -> open (poll until ready).
 * The generated transaction is already partially signed by the Collector Crypt gacha wallet, so it is signed
 * as-is: no compute budget, blockhash or fee payer changes, or the gacha signature would break.
 */
import { Buffer } from 'buffer';
import { PublicKey, VersionedTransaction, type Connection } from '@solana/web3.js';
import { supabase } from './supabase';

export type RipMode = 'test' | 'real';

export const RIP_MODES: Record<RipMode, { label: string; short: string; base: string }> = {
  test: { label: 'TEST RIP — devnet cards', short: 'Test', base: 'https://dev-gacha.collectorcrypt.com' },
  real: { label: 'Real rip — mainnet USDC', short: 'Real', base: 'https://gacha.collectorcrypt.com' },
};

/** USDC-Dev, the devnet token dev-gacha charges. Free from spl-token-faucet.com. */
export const USDC_DEV_MINT = 'Gh9ZwEmdLJ8DscKNTkTqPbNwLNNBjuSzaG9Vp2KGtKJr';
export const USDC_DEV_FAUCET = 'https://spl-token-faucet.com/?token-name=USDC-Dev';

const MODE_KEY = 'hitz.ripMode';
export const loadRipMode = (): RipMode => {
  try {
    return localStorage.getItem(MODE_KEY) === 'real' ? 'real' : 'test';
  } catch {
    return 'test';
  }
};
export const saveRipMode = (m: RipMode) => {
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {
    /* private mode */
  }
};

/** One HITZ-generated pack for a rip (public columns of rip_packs). */
export interface RipPack {
  memo: string;
  rip: string;
  mode: RipMode;
  pack_type: string;
  price: number;
  purchase_sig: string | null;
  submitted_at: string | null;
  card_mint: string | null;
  card_name: string | null;
  card_image: string | null;
  card_grade: string | null;
  card_cert: string | null;
  rarity: string | null;
  insured_value: number | null;
  transfer_sig: string | null;
  vrf_proof: string | null;
  roll: number | null;
  opened_at: string | null;
  created_at: string;
}

export class GachaError extends Error {
  constructor(
    message: string,
    public code?: string | null,
    public memo?: string,
    /** Server trace: each step, plus the generatePack request and response. */
    public debug?: unknown,
  ) {
    super(message);
  }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('hitz-gacha', { body });
  if (error) {
    // Non-2xx: read our { error, code, memo } body from the response.
    const ctx = (error as { context?: Response }).context;
    let parsed: { error?: string; code?: string; memo?: string; debug?: unknown } | null = null;
    try {
      parsed = ctx ? await ctx.json() : null;
    } catch {
      parsed = null;
    }
    throw new GachaError(parsed?.error ?? error.message ?? 'Collector Crypt request failed.', parsed?.code, parsed?.memo, parsed?.debug);
  }
  if (!data?.ok) throw new GachaError(data?.error ?? 'Collector Crypt request failed.', data?.code, data?.memo, data?.debug);
  return data as T;
}

export const fetchRipPacks = (rip: string) => call<{ packs: RipPack[] }>({ action: 'rip', rip }).then((r) => r.packs);

export type RipStage = 'generating' | 'signing' | 'submitting' | 'opening' | 'done';

export interface RipInAppArgs {
  rip: string;
  mode: RipMode;
  packType: string;
  /** Test mode only: buy a cheaper dev pack than the market's (it can't settle the market; bets refund after the timeout). */
  cheaper?: boolean;
  player: string;
  signTransaction: <T extends VersionedTransaction>(tx: T) => Promise<T>;
  onStage?: (s: RipStage, memo?: string) => void;
  /** Server trace of the generate step (also delivered on success). */
  onDebug?: (debug: unknown) => void;
  signal?: AbortSignal;
}

/** Buy the pack (generate -> sign -> submit). Returns the memo the market is bound to. */
export async function buyPack({ rip, mode, packType, cheaper, player, signTransaction, onStage, onDebug }: RipInAppArgs): Promise<string> {
  onStage?.('generating');
  // Never hang on "Getting your pack": the server tries up to 6 machines at 15s each, so give up after 100s.
  const g = await Promise.race([
    call<{ memo: string; transaction: string; debug?: unknown }>({ action: 'generate', rip, mode, packType, cheaper: cheaper === true, player }),
    new Promise<never>((_, reject) => setTimeout(() => reject(new GachaError('Collector Crypt took too long to answer. Nothing was charged. Try again.', 'TIMEOUT')), 100_000)),
  ]);
  onDebug?.(g.debug);

  onStage?.('signing', g.memo);
  const tx = VersionedTransaction.deserialize(Buffer.from(g.transaction, 'base64'));
  let signed: VersionedTransaction;
  try {
    signed = await signTransaction(tx);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new GachaError(/reject|cancel|denied|declin/i.test(msg) ? 'Signature cancelled in the wallet. No USDC was spent.' : msg, 'SIGN', g.memo);
  }

  onStage?.('submitting', g.memo);
  try {
    await call({ action: 'submit', memo: g.memo, signedTransaction: Buffer.from(signed.serialize()).toString('base64') });
  } catch (e) {
    if (e instanceof GachaError && e.code === 'BLOCKHASH_EXPIRED') throw new GachaError('The transaction expired before it landed. Tap Rip again to get a fresh one.', e.code, g.memo);
    throw e;
  }
  return g.memo;
}

/** POST /api/openPack until the card is ready (WAITING_FOR_WEBHOOK / not confirmed yet are retried). */
export async function openPack(memo: string, signal?: AbortSignal, timeoutMs = 120_000): Promise<RipPack> {
  const until = Date.now() + timeoutMs;
  for (let delay = 1000; ; delay = Math.min(delay * 1.3, 3000)) {
    if (signal?.aborted) throw new GachaError('Stopped.');
    const r = await call<{ state: 'ready' | 'waiting'; pack?: RipPack }>({ action: 'open', memo });
    if (r.state === 'ready' && r.pack) return r.pack;
    if (Date.now() > until) throw new GachaError('Rip not found yet: the purchase has not landed on Collector Crypt. Tap Open pack to keep waiting.', 'TIMEOUT', memo);
    await new Promise((res) => setTimeout(res, delay));
  }
}

/** USDC-Dev balance on devnet, for the Test mode check. */
export async function usdcDevBalance(connection: Connection, owner: string): Promise<number> {
  const res = await connection.getParsedTokenAccountsByOwner(new PublicKey(owner), { mint: new PublicKey(USDC_DEV_MINT) });
  return res.value.reduce((s, a) => {
    const info = (a.account.data.parsed as { info?: { tokenAmount?: { uiAmount?: number | null } } }).info;
    return s + (info?.tokenAmount?.uiAmount ?? 0);
  }, 0);
}
