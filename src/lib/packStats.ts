/**
 * Pack stats from HITZ's own settled markets, computed by the hitz-packstats edge function
 * (settled_rips + reaction totals) and cached here for a minute.
 */
import { callFn } from './fns';
import type { ReactionCounts } from './reactions';

export interface PackPull {
  session_id: string;
  name: string;
  grade: string | null;
  image: string | null;
  value: number;
  hit: boolean;
  chase: boolean;
  at: string;
}

export interface PackStats {
  rips: number;
  hits: number;
  chases: number;
  /** 0..1 */
  hitRate: number;
  avgValue: number;
  avgPrice: number;
  best: PackPull;
  last: PackPull[];
  reactions: ReactionCounts;
  reactionTotal: number;
}

const TTL = 60_000;
let stats: Record<string, PackStats> | null = null;
let at = 0;
let inflight: Promise<void> | null = null;
let failed = false;
const subs = new Set<() => void>();
let version = 0;

export const subscribePackStats = (fn: () => void) => {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
};
export const packStatsVersion = () => version;
export const packStatsLoaded = () => stats !== null;
export const packStatsFailed = () => failed && stats === null;
export const peekPackStats = (packId?: string): PackStats | undefined => (packId && stats ? stats[packId] : undefined);

export function loadPackStats(force = false): Promise<void> {
  if (!force && stats && Date.now() - at < TTL) return Promise.resolve();
  if (inflight) return inflight;
  inflight = callFn<{ stats: Record<string, PackStats> }>('hitz-packstats', {})
    .then((r) => {
      if (r.ok && r.stats) {
        stats = r.stats;
        at = Date.now();
        failed = false;
      } else failed = true;
      version++;
      subs.forEach((fn) => fn());
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

/** "12 rips · 33% HIT · avg $41", or "First rip on HITZ" before anything has settled. */
export function packLine(s: PackStats | undefined): string {
  if (!s || s.rips <= 0) return 'First rip on HITZ';
  return `${s.rips} ${s.rips === 1 ? 'rip' : 'rips'} · ${Math.round(s.hitRate * 100)}% HIT · avg ${money(s.avgValue)}`;
}
