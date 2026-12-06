import { RipError } from './errors';

/** Mainnet: reads Collector Crypt rips. */
export const HELIUS_RPC_MAINNET = import.meta.env.VITE_HELIUS_RPC_MAINNET?.trim() || undefined;
/** Devnet: the HITZ market program. */
export const HELIUS_RPC_DEVNET = import.meta.env.VITE_HELIUS_RPC_DEVNET?.trim() || undefined;

export function mainnetEndpoint(): string {
  if (!HELIUS_RPC_MAINNET) {
    throw new RipError('RPC_MISSING', 'Set VITE_HELIUS_RPC_MAINNET in .env to your Helius mainnet RPC URL.');
  }
  return HELIUS_RPC_MAINNET;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let nextId = 1;

/** Minimal JSON-RPC client with retry on rate limits / 5xx / network drops. */
export async function rpc<T>(endpoint: string, method: string, params: unknown, retries = 2): Promise<T> {
  let last = '';
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt) await sleep(400 * 2 ** (attempt - 1));

    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, params }),
      });
    } catch {
      last = 'network error';
      continue;
    }

    if (res.status === 429 || res.status >= 500) {
      last = `HTTP ${res.status}${res.status === 429 ? ' rate limited' : ''}`;
      continue;
    }
    if (!res.ok) {
      const hint = res.status === 401 || res.status === 403 ? ' (check the Helius API key and allowed domains)' : '';
      throw new RipError('RPC_FAILED', `${method} failed: HTTP ${res.status}${hint}.`);
    }

    const body = (await res.json()) as { result?: T; error?: { message?: string } };
    if (body.error) throw new RipError('RPC_FAILED', `${method}: ${body.error.message ?? 'unknown RPC error'}`);
    return body.result as T;
  }
  throw new RipError('RPC_FAILED', `${method} failed after ${retries + 1} attempts (${last}).`);
}
