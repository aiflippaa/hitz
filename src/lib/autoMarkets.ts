/**
 * Auto-rip client. The HITZ auto-ripper wallet (server key) is the onchain ripper for auto markets; the human creator
 * only signs a free off-chain message. hitz-autorip locks, buys (card credited to the creator), opens, and the resolver settles.
 */
import { callFn, toBase64 } from './fns';

export interface AutoMarket {
  rip: string;
  creator: string;
  auto_ripper: string;
  pack_type: string;
  price: number;
  duration_secs: number;
  /** open → locking → locked → buying → bought → opening → opened → settled, or failed. */
  step: string;
  error: string | null;
  attempts: number;
  lock_sig: string | null;
  purchase_sig: string | null;
  created_at: string;
  updated_at: string;
}

export interface AutoInfo {
  enabled: boolean;
  ready: boolean;
  address?: string;
  sol?: number;
  usdcDev?: number;
  minSol?: number;
}

/** Why auto-rip can't be used right now and the market should go live manually instead. */
export const AUTO_FALLBACK_CODES = ['LOW_BALANCE', 'NO_KEY', 'NO_TEST_PACK'];

export async function fetchAutoInfo(price: number): Promise<AutoInfo> {
  const r = await callFn<AutoInfo>('hitz-autorip', { action: 'info', price });
  return r.ok ? r : { enabled: false, ready: false };
}

export async function listAutoMarkets(): Promise<Map<string, AutoMarket>> {
  const r = await callFn<{ markets: AutoMarket[] }>('hitz-autorip', { action: 'list' });
  if (!r.ok) throw new Error(r.error);
  return new Map((r.markets ?? []).map((m) => [m.rip, { ...m, price: Number(m.price) }]));
}

export type CreateAutoResult = { ok: true; rip: string; signature: string; autoRipper: string; streamSaved?: boolean } | { ok: false; error: string; code?: string };

export async function createAutoMarket(o: {
  creator: string;
  packType: string;
  price: number;
  chaseThreshold: number;
  durationSecs: number;
  /** Optional cleaned https stream link. Signed inside the same message, so no second signature is needed. */
  streamUrl?: string | null;
  signMessage: (m: Uint8Array) => Promise<Uint8Array>;
}): Promise<CreateAutoResult> {
  const ts = Date.now();
  // Must match proofMessage() in hitz-autorip exactly.
  const message = `HITZ auto-rip\nwallet: ${o.creator}\npack: ${o.packType}\nprice: ${o.price}\nduration: ${o.durationSecs}${o.streamUrl ? `\nstream: ${o.streamUrl}` : ''}\nts: ${ts}`;
  let signature: string;
  try {
    signature = toBase64(await o.signMessage(new TextEncoder().encode(message)));
  } catch {
    return { ok: false, error: 'The message was not signed. Approve the free signature in Solflare (no transaction, no fee).', code: 'SIGN_REJECTED' };
  }
  const r = await callFn<{ rip: string; signature: string; autoRipper: string; streamSaved?: boolean }>('hitz-autorip', {
    action: 'create',
    creator: o.creator,
    packType: o.packType,
    price: o.price,
    chaseThreshold: o.chaseThreshold,
    durationSecs: o.durationSecs,
    streamUrl: o.streamUrl || undefined,
    message,
    signature,
  });
  return r.ok ? { ok: true, rip: r.rip, signature: r.signature, autoRipper: r.autoRipper, streamSaved: r.streamSaved } : { ok: false, error: r.error, code: r.code };
}
