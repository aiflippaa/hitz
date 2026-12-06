/** Client for the hitz-autorip edge function: the HITZ auto-ripper is the onchain ripper of auto markets. */
export type AutoStep = 'open' | 'locked' | 'bought' | 'opened' | 'settled' | 'failed';

export interface AutoMarket {
  rip: string;
  creator: string;
  auto_ripper: string;
  pack_type: string;
  price: number;
  duration_secs: number;
  step: AutoStep;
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

export class AutoError extends Error {
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const base = import.meta.env.VITE_SUPABASE_URL as string;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
  const res = await fetch(`${base}/functions/v1/hitz-autorip`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => null)) as (T & { ok?: boolean; error?: string; code?: string }) | null;
  if (!json || json.ok === false) throw new AutoError(json?.error ?? `Auto-rip service returned HTTP ${res.status}.`, json?.code);
  return json;
}

export const autoInfo = (price?: number) => call<AutoInfo>({ action: 'info', price });
export const autoList = async (rips?: string[]) => (await call<{ markets: AutoMarket[] }>({ action: 'list', rips })).markets;
/** Fire-and-forget nudge: the server tick is idempotent, so the page can speed it up at 0:00. */
export const autoTick = (rip?: string) => call<Record<string, unknown>>({ action: 'tick', rip }).catch(() => null);

export interface AutoCreateArgs {
  creator: string;
  packType: string;
  price: number;
  chaseThreshold: number;
  durationSecs: number;
  /** Cleaned https stream link. Signed inside the same message as the market, so no second signature. */
  streamUrl?: string | null;
  signMessage: (m: Uint8Array) => Promise<Uint8Array>;
}

/** The identity proof is a free off-chain message (no transaction, nothing that can expire onchain). */
export async function autoCreate(a: AutoCreateArgs): Promise<{ rip: string; streamSaved?: boolean }> {
  const ts = Date.now();
  // Keep identical to proofMessage() in supabase/functions/hitz-autorip: the stream line only exists when there is a link.
  const message = `HITZ auto-rip\nwallet: ${a.creator}\npack: ${a.packType}\nprice: ${a.price}\nduration: ${a.durationSecs}${a.streamUrl ? `\nstream: ${a.streamUrl}` : ''}\nts: ${ts}`;
  const sig = await a.signMessage(new TextEncoder().encode(message));
  const signature = btoa(String.fromCharCode(...sig));
  return call<{ rip: string; streamSaved?: boolean }>({
    action: 'create',
    creator: a.creator,
    packType: a.packType,
    price: a.price,
    chaseThreshold: a.chaseThreshold,
    durationSecs: a.durationSecs,
    streamUrl: a.streamUrl || undefined,
    message,
    signature,
  });
}
