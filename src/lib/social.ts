import { supabase } from './supabase';
import type { Side } from './types';

export type BadgeKey = 'FIRST_CALL' | 'STREAK_X5' | 'CHASE_HUNTER' | 'BRICK_PROPHET';

export interface ResultRow {
  bet_id: string;
  wallet: string;
  session_id: string;
  side: Side;
  amount: number;
  outcome: 'WON' | 'LOST' | 'REFUND';
  payout: number;
  profit: number;
  ripper: string | null;
  pack_label: string | null;
  card_name: string | null;
  card_image: string | null;
  card_value: number | null;
  settled_at: string;
  /** The market's creator betting on their own auto market: kept for the record, never counted in stats. */
  excluded?: boolean | null;
}

export interface Profile {
  wallet: string;
  /** Record per settled market side (a CHASE NO win and a BRICK win are two wins). Refunds excluded. */
  wins: number;
  losses: number;
  /** Whole markets: net profit above / below zero across both of that market's sides. */
  marketsWon: number;
  marketsLost: number;
  winRate: number;
  profit: number;
  biggest?: ResultRow;
  streak: number;
  bestStreak: number;
  badges: BadgeKey[];
}

export const STREAK_MIN = 3;

/** Stats from a set of settled bets. Refunds don't count as calls. */
export function buildProfiles(rows: ResultRow[], badgeRows: ResultRow[] = rows): Map<string, Profile> {
  const byWallet = new Map<string, ResultRow[]>();
  for (const r of rows) {
    if (r.outcome === 'REFUND' || r.excluded) continue;
    const list = byWallet.get(r.wallet);
    if (list) list.push(r);
    else byWallet.set(r.wallet, [r]);
  }
  const allByWallet = new Map<string, ResultRow[]>();
  for (const r of badgeRows) {
    if (r.outcome === 'REFUND' || r.excluded) continue;
    const list = allByWallet.get(r.wallet);
    if (list) list.push(r);
    else allByWallet.set(r.wallet, [r]);
  }

  const out = new Map<string, Profile>();
  for (const [wallet, list] of byWallet) {
    list.sort((a, b) => a.settled_at.localeCompare(b.settled_at));
    let wins = 0;
    let profit = 0;
    let streak = 0;
    let best = 0;
    let biggest: ResultRow | undefined;
    for (const r of list) {
      profit += Number(r.profit);
      if (r.outcome === 'WON') {
        wins++;
        streak++;
        best = Math.max(best, streak);
        if (!biggest || Number(r.card_value ?? 0) > Number(biggest.card_value ?? 0)) biggest = r;
      } else streak = 0;
    }
    const all = allByWallet.get(wallet) ?? list;
    const won = all.filter((r) => r.outcome === 'WON');
    let allStreak = 0;
    let allBest = 0;
    for (const r of [...all].sort((a, b) => a.settled_at.localeCompare(b.settled_at))) {
      allStreak = r.outcome === 'WON' ? allStreak + 1 : 0;
      allBest = Math.max(allBest, allStreak);
    }
    const badges: BadgeKey[] = [];
    if (all.length >= 1) badges.push('FIRST_CALL');
    if (allBest >= 5) badges.push('STREAK_X5');
    if (won.some((r) => r.side === 'YES')) badges.push('CHASE_HUNTER');
    if (won.filter((r) => r.side === 'BRICK').length >= 5) badges.push('BRICK_PROPHET');

    const netByMarket = new Map<string, number>();
    for (const r of list) netByMarket.set(r.session_id, (netByMarket.get(r.session_id) ?? 0) + Number(r.profit));
    let marketsWon = 0;
    let marketsLost = 0;
    for (const net of netByMarket.values()) {
      if (net > 0.000001) marketsWon++;
      else if (net < -0.000001) marketsLost++;
    }

    out.set(wallet, {
      wallet,
      wins,
      marketsWon,
      marketsLost,
      losses: list.length - wins,
      winRate: list.length ? wins / list.length : 0,
      profit,
      biggest,
      streak,
      bestStreak: best,
      badges,
    });
  }
  return out;
}

/** Numbers can arrive as strings (Postgres numeric); every field the stats read is coerced once, here. */
function normalizeRow(r: ResultRow): ResultRow {
  return {
    ...r,
    amount: Number(r.amount) || 0,
    payout: Number(r.payout) || 0,
    profit: Number(r.profit) || 0,
    card_value: r.card_value == null ? null : Number(r.card_value) || 0,
    settled_at: String(r.settled_at ?? ''),
  };
}

interface Snapshot {
  at: number;
  rows: ResultRow[];
  profiles: Map<string, Profile>;
}

const TTL = 60_000;
let snap: Snapshot | null = null;
let inflight: Promise<Snapshot> | null = null;
const listeners = new Set<() => void>();

export const peekSnapshot = () => snap;
export const subscribeResults = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/**
 * Every settled bet, indexed from onchain events by the hitz-indexer function (shared, cached for a minute).
 * Only `source = 'onchain'` rows count; browsers cannot write this table.
 */
export function loadResults(force = false): Promise<Snapshot> {
  if (!force && snap && Date.now() - snap.at < TTL) return Promise.resolve(snap);
  if (inflight) return inflight;
  inflight = (async () => {
    const { data, error } = await supabase
      .from('bet_results')
      .select('*')
      .eq('source', 'onchain')
      .order('settled_at', { ascending: false })
      .limit(5000);
    inflight = null;
    if (error) throw new Error(error.message);
    const rows = ((data ?? []) as ResultRow[]).map(normalizeRow);
    snap = { at: Date.now(), rows, profiles: buildProfiles(rows) };
    listeners.forEach((l) => l());
    return snap;
  })();
  inflight.catch(() => {
    inflight = null;
  });
  return inflight;
}

/** The single record for a settled rip, written by the resolver. Every screen reads this. */
export interface SettledRipRow {
  session_id: string;
  rip_id: number | null;
  ripper: string;
  pack_id: string | null;
  pack_name: string | null;
  pack_label: string;
  pack_price: number;
  card_mint: string | null;
  card_name: string;
  card_grade: string | null;
  card_image: string | null;
  card_cert: string | null;
  card_value: number;
  multiplier: number | null;
  hit: boolean;
  chase: boolean;
  memo: string | null;
  rip_sig: string;
  rip_slot: number | null;
  ripped_at: string | null;
  purchase_sig: string | null;
  purchase_slot: number | null;
  lock_sig: string | null;
  lock_slot: number | null;
  resolve_sig: string | null;
  cert_id: string | null;
  /** Collector Crypt packType from /api/pack/status. */
  pack_type: string | null;
  buyback_sig: string | null;
  /** 'buyback_tx' (mainnet) or 'cc_api'. */
  value_source: string | null;
  /** API-vs-chain disagreements found by the resolver. */
  flags: string[] | null;
  /** 'test' (dev-gacha, devnet) or 'real' (mainnet). Null on rips settled before in-app ripping. */
  rip_mode: string | null;
  settled_at: string;
}

/** settled_rips rows for the given rip PDAs. */
export async function fetchSettledRips(ids: string[]): Promise<Map<string, SettledRipRow>> {
  if (!ids.length) return new Map();
  const { data, error } = await supabase.from('settled_rips').select('*').eq('source', 'onchain').in('session_id', ids);
  if (error) throw new Error(error.message);
  return new Map(((data ?? []) as SettledRipRow[]).map((r) => [r.session_id, r]));
}

export const startOfTodayUtc = () => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
};

/** Midnight in the viewer's own time zone, as an ISO string. "Today" on the leaderboard means this. */
export const startOfLocalDay = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
};

/** A wallet's record as the one who hosts rips (separate from its record as a bettor). */
export interface RipperStats {
  rips: number;
  hits: number;
  pulledValue: number;
}

export async function loadRipperStats(wallet: string): Promise<RipperStats> {
  const { data, error } = await supabase.from('settled_rips').select('hit,card_value').eq('source', 'onchain').eq('ripper', wallet);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as { hit: boolean; card_value: number | string | null }[];
  return {
    rips: rows.length,
    hits: rows.filter((r) => r.hit).length,
    pulledValue: rows.reduce((s, r) => s + (Number(r.card_value) || 0), 0),
  };
}
