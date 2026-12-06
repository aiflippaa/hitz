import { PublicKey, TransactionInstruction } from '@solana/web3.js';
import { useEffect, useSyncExternalStore } from 'react';

/**
 * Stream links per market (hitz-stream edge function). A small shared store: any component can ask for a market's
 * link with useStream(id); all asked-for ids are fetched together and refreshed every 20 seconds.
 */
export type StreamPlatform = 'twitch' | 'youtube' | 'kick' | 'x' | 'tiktok' | 'other';

export interface StreamInfo {
  url: string;
  platform: StreamPlatform;
  /** "Twitch", "YouTube", ... for button labels. */
  label: string;
  /** Inline player URL, or null when the platform does not allow embedding (open in a new tab instead). */
  embed: string | null;
}

const LABELS: Record<StreamPlatform, string> = { twitch: 'Twitch', youtube: 'YouTube', kick: 'Kick', x: 'X', tiktok: 'TikTok', other: 'stream' };

/** Normalises a pasted link. Returns null for anything that is not a full https URL (500 chars max). */
export function cleanStreamUrl(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;
  if (!/^[a-z]+:\/\//i.test(s)) s = `https://${s}`;
  if (s.length > 500) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && u.hostname.includes('.') ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Works out the platform and, where allowed, the inline player URL. */
export function parseStream(url: string): StreamInfo {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { url, platform: 'other', label: LABELS.other, embed: null };
  }
  const host = u.hostname.replace(/^(www\.|m\.|mobile\.)/, '');
  const parts = u.pathname.split('/').filter(Boolean);
  // Twitch refuses to play unless every embedding hostname is listed: the live site, www, and whichever preview/dev host this is.
  const parent = [...new Set([typeof window !== 'undefined' ? window.location.hostname : 'hitz.rip', 'hitz.rip', 'www.hitz.rip'])].join('&parent=');
  const make = (platform: StreamPlatform, embed: string | null): StreamInfo => ({ url, platform, label: LABELS[platform], embed });

  if (host === 'twitch.tv' || host.endsWith('.twitch.tv')) {
    // Twitch requires the embedding site's hostname as `parent`.
    if (parts[0] === 'videos' && parts[1]) return make('twitch', `https://player.twitch.tv/?video=v${parts[1]}&parent=${parent}&autoplay=true&muted=true`);
    if (parts[0] && !['directory', 'videos', 'p', 'settings'].includes(parts[0])) {
      return make('twitch', `https://player.twitch.tv/?channel=${encodeURIComponent(parts[0])}&parent=${parent}&autoplay=true&muted=true`);
    }
    return make('twitch', null);
  }
  if (host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
    let id: string | null = null;
    if (host === 'youtu.be') id = parts[0] ?? null;
    else if (parts[0] === 'watch') id = u.searchParams.get('v');
    else if (['live', 'shorts', 'embed'].includes(parts[0] ?? '')) id = parts[1] ?? null;
    // Channel links (youtube.com/@name/live) have no video id, so they open in a new tab.
    return make('youtube', id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&playsinline=1` : null);
  }
  if (host === 'kick.com') {
    return make('kick', parts[0] && /^[\w-]+$/.test(parts[0]) ? `https://player.kick.com/${parts[0]}?autoplay=true&muted=true` : null);
  }
  if (host === 'x.com' || host === 'twitter.com') return make('x', null);
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return make('tiktok', null);
  return make('other', null);
}

const MEMO_PROGRAM = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

/**
 * Memo instruction carrying the stream link. It is added to the create_rip transaction, so going live with a link is
 * still one signature. hitz-indexer reads it from that transaction and stores it for the signing wallet.
 * Must match STREAM_MEMO in supabase/functions/hitz-indexer.
 */
export const streamMemoIx = (creator: PublicKey, url: string) =>
  new TransactionInstruction({
    programId: MEMO_PROGRAM,
    keys: [{ pubkey: creator, isSigner: true, isWritable: false }],
    data: Buffer.from(`hitz-stream:${url}`, 'utf8'),
  });

/** Must match supabase/functions/hitz-stream streamMessage(). */
export const streamMessage = (rip: string, url: string, ts: number) => `HITZ stream link\nrip: ${rip}\nurl: ${url || 'none'}\nts: ${ts}`;

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const base = import.meta.env.VITE_SUPABASE_URL as string;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
  const res = await fetch(`${base}/functions/v1/hitz-stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null;
  if (!json || json.ok === false) throw new Error(json?.error ?? `Stream service returned HTTP ${res.status}.`);
  return json;
}

// ───────── Shared store ─────────
const urls = new Map<string, string | null>();
const wanted = new Set<string>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let poll: ReturnType<typeof setInterval> | null = null;

const emit = () => listeners.forEach((l) => l());

/** Links just set from this device. Kept for 2 minutes so the badge doesn't flicker while the indexer catches up. */
const pending = new Map<string, number>();

async function fetchAll() {
  timer = null;
  const ids = [...wanted].slice(-200);
  if (!ids.length) return;
  try {
    const { streams } = await call<{ streams: Record<string, string> }>({ action: 'get', rips: ids });
    let changed = false;
    for (const id of ids) {
      if (!streams[id] && (pending.get(id) ?? 0) > Date.now()) continue;
      pending.delete(id);
      const next = streams[id] ?? null;
      if (urls.get(id) !== next) {
        urls.set(id, next);
        changed = true;
      }
    }
    if (changed) emit();
  } catch {
    /* keep the last known links; the next poll retries */
  }
}

const schedule = (ms = 150) => {
  if (!timer) timer = setTimeout(() => void fetchAll(), ms);
};

function want(id: string) {
  if (!wanted.has(id)) {
    wanted.add(id);
    schedule();
  }
  if (!poll) poll = setInterval(() => schedule(0), 20_000);
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** The market's stream link (null if none or not loaded yet). Pass null/undefined to skip. */
export function useStream(id: string | null | undefined): StreamInfo | null {
  useEffect(() => {
    if (id) want(id);
  }, [id]);
  const url = useSyncExternalStore(
    subscribe,
    () => (id ? (urls.get(id) ?? null) : null),
    () => null,
  );
  return url ? parseStream(url) : null;
}

/** Shows a link right away after going live with it; the server copy follows within seconds. */
export function rememberStream(rip: string, url: string) {
  pending.set(rip, Date.now() + 120_000);
  urls.set(rip, url);
  wanted.add(rip);
  emit();
  schedule(4000);
}

/** Fetches right away (used by the overlay and after saving). */
export const refreshStreams = () => schedule(0);

/** Saves (url) or removes (null) a market's stream link. The creator signs a free message; no transaction. */
export async function saveStream(a: { rip: string; url: string | null; wallet: string; signMessage: (m: Uint8Array) => Promise<Uint8Array> }): Promise<string | null> {
  const url = a.url ? cleanStreamUrl(a.url) : '';
  if (url === null) throw new Error('Paste a full link, for example https://twitch.tv/yourname');
  const ts = Date.now();
  const message = streamMessage(a.rip, url, ts);
  const sig = await a.signMessage(new TextEncoder().encode(message));
  const signature = btoa(String.fromCharCode(...sig));
  const res = await call<{ url: string | null }>({ action: 'set', rip: a.rip, url: url || null, wallet: a.wallet, message, signature });
  urls.set(a.rip, res.url ?? null);
  wanted.add(a.rip);
  emit();
  return res.url ?? null;
}
