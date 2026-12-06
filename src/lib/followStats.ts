/**
 * Followers / Following counts per wallet, from the follows table. A follow or unfollow adjusts the cached counts
 * straight away (bumpFollow), so every profile on screen updates without a reload.
 */
import { supabase } from './supabase';

export interface FollowStats {
  followers: number;
  following: number;
}

const cache = new Map<string, FollowStats>();
const subs = new Set<() => void>();
let version = 0;

const bump = () => {
  version++;
  subs.forEach((fn) => fn());
};
export const subscribeFollowStats = (fn: () => void) => {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
};
export const followStatsVersion = () => version;
export const peekFollowStats = (wallet?: string): FollowStats | undefined => (wallet ? cache.get(wallet) : undefined);

/** Real counts from the database (two head-only count queries). */
export async function loadFollowStats(wallet: string): Promise<FollowStats | null> {
  const [a, b] = await Promise.all([
    supabase.from('follows').select('follower', { count: 'exact', head: true }).eq('ripper', wallet),
    supabase.from('follows').select('ripper', { count: 'exact', head: true }).eq('follower', wallet),
  ]);
  if (a.error || b.error) return null;
  const s = { followers: a.count ?? 0, following: b.count ?? 0 };
  cache.set(wallet, s);
  bump();
  return s;
}

/** Wallets on one side of a profile's follow graph, newest first. */
export async function loadFollowList(wallet: string, kind: 'followers' | 'following'): Promise<string[]> {
  const q =
    kind === 'followers'
      ? supabase.from('follows').select('follower').eq('ripper', wallet)
      : supabase.from('follows').select('ripper').eq('follower', wallet);
  const { data, error } = await q.order('created_at', { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  return ((data ?? []) as { follower?: string; ripper?: string }[]).map((r) => (kind === 'followers' ? r.follower : r.ripper)).filter((w): w is string => !!w);
}

/** Adjust the cached counts the moment someone follows (on = true) or unfollows. */
export function bumpFollow(follower: string, ripper: string, on: boolean) {
  const d = on ? 1 : -1;
  const r = cache.get(ripper);
  if (r) cache.set(ripper, { ...r, followers: Math.max(0, r.followers + d) });
  const f = cache.get(follower);
  if (f) cache.set(follower, { ...f, following: Math.max(0, f.following + d) });
  bump();
}
