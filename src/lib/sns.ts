import { PublicKey } from '@solana/web3.js';

/**
 * .sol primary-domain reverse lookup (Solana Name Service, mainnet).
 * Uses Bonfida's public SNS proxy: GET /favorite-domain/:owner → { s: 'ok', result: { reverse: 'name' } }.
 * Results are cached in memory and localStorage; in-flight requests are shared.
 */
const PROXY = 'https://sns-sdk-proxy.bonfida.workers.dev';
const STORE_KEY = 'hitz:sns:v1';
const HIT_TTL = 6 * 60 * 60_000; // found names: 6h
const MISS_TTL = 30 * 60_000; // no primary domain: 30 min
const ERROR_TTL = 60_000; // network failure: retry after 1 min

interface Entry {
  name: string | null;
  at: number;
  ttl: number;
}

const mem = new Map<string, Entry>();
const inflight = new Map<string, Promise<string | null>>();
const listeners = new Set<() => void>();

try {
  const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as Record<string, Entry>;
  for (const [k, v] of Object.entries(saved)) mem.set(k, v);
} catch {
  /* storage unavailable or corrupt: start empty */
}

function persist() {
  try {
    const fresh = [...mem.entries()].filter(([, e]) => e.ttl !== ERROR_TTL);
    localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(fresh.slice(-300))));
  } catch {
    /* ignore quota errors */
  }
}

export const isWalletAddress = (a: string) => {
  try {
    return new PublicKey(a).toBytes().length === 32;
  } catch {
    return false;
  }
};

/** Cached name for an address: string = found, null = known none, undefined = not looked up yet. */
export function peekDomain(address?: string): string | null | undefined {
  if (!address) return null;
  const e = mem.get(address);
  if (!e || Date.now() - e.at > e.ttl) return undefined;
  return e.name;
}

export function lookupDomain(address: string): Promise<string | null> {
  const cached = peekDomain(address);
  if (cached !== undefined) return Promise.resolve(cached);
  if (!isWalletAddress(address)) return Promise.resolve(null);
  const pending = inflight.get(address);
  if (pending) return pending;

  const p = (async () => {
    let entry: Entry;
    try {
      const res = await fetch(`${PROXY}/favorite-domain/${address}`);
      const body = (await res.json().catch(() => null)) as { s?: string; result?: { reverse?: string } | string } | null;
      const reverse = body?.s === 'ok' && typeof body.result === 'object' ? body.result?.reverse : undefined;
      entry = reverse
        ? { name: `${reverse}.sol`, at: Date.now(), ttl: HIT_TTL }
        : { name: null, at: Date.now(), ttl: res.status >= 500 ? ERROR_TTL : MISS_TTL };
    } catch {
      entry = { name: null, at: Date.now(), ttl: ERROR_TTL };
    }
    mem.set(address, entry);
    persist();
    inflight.delete(address);
    listeners.forEach((l) => l());
    return entry.name;
  })();
  inflight.set(address, p);
  return p;
}

/** Forward lookup: "name.sol" → wallet address, or null. */
export async function resolveDomain(name: string): Promise<string | null> {
  const bare = name.replace(/\.sol$/i, '').toLowerCase();
  if (!/^[a-z0-9-_]{1,63}$/.test(bare)) return null;
  try {
    const res = await fetch(`${PROXY}/resolve/${bare}`);
    const body = (await res.json().catch(() => null)) as { s?: string; result?: unknown } | null;
    return body?.s === 'ok' && typeof body.result === 'string' && isWalletAddress(body.result) ? body.result : null;
  } catch {
    return null;
  }
}

export function subscribeDomains(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
