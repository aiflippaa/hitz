/**
 * HITZ usernames. Shared cache + batched lookups against the hitz-profile function, so every screen
 * (feed, leaders, live cards, share cards) can show a username without its own request.
 * Claiming signs a free off-chain message: no transaction, no fee.
 */
import { callFn, toBase64 } from './fns';

const names = new Map<string, string | null>();
const asked = new Set<string>();
const queue = new Set<string>();
const subs = new Set<() => void>();
let version = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

const bump = () => {
  version++;
  subs.forEach((fn) => fn());
};

export const subscribeNames = (fn: () => void) => {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
};
export const namesVersion = () => version;

/** undefined = not looked up yet, null = no username. */
export const peekUsername = (address?: string): string | null | undefined => (address ? names.get(address) : null);

async function flush() {
  timer = undefined;
  const batch = [...queue].slice(0, 200);
  batch.forEach((w) => queue.delete(w));
  if (!batch.length) return;
  const r = await callFn<{ names: Record<string, string> }>('hitz-profile', { action: 'lookup', wallets: batch });
  if (r.ok) batch.forEach((w) => names.set(w, r.names?.[w] ?? null));
  else batch.forEach((w) => asked.delete(w)); // allow a retry on the next render
  if (r.ok) bump();
  if (queue.size) timer = setTimeout(() => void flush(), 50);
}

export function requestUsername(address?: string) {
  if (!address || names.has(address) || asked.has(address)) return;
  asked.add(address);
  queue.add(address);
  if (!timer) timer = setTimeout(() => void flush(), 50);
}

export const USERNAME_RE = /^[A-Za-z0-9_]{3,15}$/;

export type ClaimResult = { ok: true; username: string } | { ok: false; error: string };

export async function claimUsername(o: { wallet: string; username: string; signMessage: (m: Uint8Array) => Promise<Uint8Array> }): Promise<ClaimResult> {
  if (!USERNAME_RE.test(o.username)) return { ok: false, error: 'Use 3 to 15 letters, numbers or underscores.' };
  const message = `HITZ username\nwallet: ${o.wallet}\nusername: ${o.username}\nts: ${Date.now()}`;
  let signature: string;
  try {
    signature = toBase64(await o.signMessage(new TextEncoder().encode(message)));
  } catch {
    return { ok: false, error: 'The message was not signed. Approve the free signature in Solflare (no transaction, no fee).' };
  }
  const r = await callFn<{ username: string }>('hitz-profile', { action: 'claim', wallet: o.wallet, username: o.username, message, signature });
  if (!r.ok) return { ok: false, error: r.error };
  names.set(o.wallet, r.username);
  asked.add(o.wallet);
  bump();
  return { ok: true, username: r.username };
}

/** Username (case-insensitive) → wallet, or null. */
export async function resolveUsername(username: string): Promise<string | null> {
  if (!USERNAME_RE.test(username)) return null;
  const r = await callFn<{ wallet?: string; username?: string }>('hitz-profile', { action: 'resolve', username });
  if (!r.ok || !r.wallet) return null;
  names.set(r.wallet, r.username ?? username);
  asked.add(r.wallet);
  bump();
  return r.wallet;
}
