import type { Bet, BetState, MarketKind, Outcome, Pools, RipSession, Side } from './types';

export const OPPOSITE: Record<Side, Side> = { HIT: 'BRICK', BRICK: 'HIT', YES: 'NO', NO: 'YES' };

export const marketOf = (side: Side): MarketKind => (side === 'HIT' || side === 'BRICK' ? 'HIT_BRICK' : 'CHASE');

export const isPositiveSide = (side: Side) => side === 'HIT' || side === 'YES';

export const marketSides = (market: MarketKind): [Side, Side] => (market === 'HIT_BRICK' ? ['HIT', 'BRICK'] : ['YES', 'NO']);

export const marketTotal = (pools: Pools, market: MarketKind) => {
  const [a, b] = marketSides(market);
  return pools[a] + pools[b];
};

/**
 * Parimutuel payout multiple for `side`: stake × (both pools) / winning pool. Mirrors the program's claim; no fee.
 * `extraStake` lets the bet sheet preview odds including the user's own bet.
 */
export function impliedMultiple(pools: Pools, side: Side, extraStake = 0): number {
  const win = pools[side] + extraStake;
  const lose = pools[OPPOSITE[side]];
  if (win <= 0) return 0;
  return 1 + lose / win;
}

/**
 * Pre-bet estimate. The user's own `amount` joins their side, so:
 * payout = amount × (totalPool + amount) / (sidePool + amount); multiple = payout / amount.
 * `empty` is true when the market has no bets at all (the first bet sets the odds; no fake 2.00x).
 */
export function estimatePayout(pools: Pools, side: Side, amount: number): { payout: number; multiple: number; empty: boolean } {
  const sidePool = pools[side];
  const total = sidePool + pools[OPPOSITE[side]];
  if (total <= 0 || amount <= 0) return { payout: 0, multiple: 0, empty: total <= 0 };
  const payout = (amount * (total + amount)) / (sidePool + amount);
  return { payout, multiple: payout / amount, empty: false };
}

/** Final multiplier once betting is closed: totalPool / sidePool (0 when the side has no bets). */
export function finalMultiple(pools: Pools, side: Side): number {
  const sidePool = pools[side];
  const total = sidePool + pools[OPPOSITE[side]];
  return sidePool > 0 ? total / sidePool : 0;
}

export function winningSide(session: RipSession, market: MarketKind): Side | null {
  if (session.status !== 'SETTLED' || !session.result) return null;
  if (market === 'HIT_BRICK') return session.result.hit ? 'HIT' : 'BRICK';
  return session.result.chase ? 'YES' : 'NO';
}

/** Program rule: refund mode, or a settled market with an empty side, refunds every stake in full. */
export function isMarketRefunded(session: RipSession, market: MarketKind): boolean {
  if (session.status === 'VOID') return true;
  if (session.status !== 'SETTLED') return false;
  const [a, b] = marketSides(market);
  return session.pools[a] <= 0 || session.pools[b] <= 0;
}

/** The side with $0 when the other side has bets (a one-sided market). Null when both sides have money or both are empty. */
export function emptySide(pools: Pools, market: MarketKind): Side | null {
  const [a, b] = marketSides(market);
  if (pools[a] > 0 && pools[b] <= 0) return b;
  if (pools[b] > 0 && pools[a] <= 0) return a;
  return null;
}

/** Markets of this rip that currently have money on one side only. */
export const oneSidedMarkets = (session: RipSession): MarketKind[] =>
  (['HIT_BRICK', 'CHASE'] as const).filter((m) => emptySide(session.pools, m) !== null);

/** Plain-language reason a market refunds. */
export function refundWhy(session: RipSession, market: MarketKind): string {
  if (session.status === 'VOID') return 'the market expired before it settled';
  if (emptySide(session.pools, market)) return 'nobody took the other side';
  return 'no bets were placed';
}

export function settleBet(bet: Bet, session: RipSession): { state: BetState; payout: number } {
  const market = marketOf(bet.side);
  if (isMarketRefunded(session, market)) return { state: 'REFUND', payout: bet.amount };
  const win = winningSide(session, market);
  if (!win) return { state: 'PENDING', payout: 0 };
  if (bet.side !== win) return { state: 'LOST', payout: 0 };
  return { state: 'WON', payout: bet.amount * impliedMultiple(session.pools, win) };
}

export function outcomeOf(session: RipSession): Outcome | undefined {
  if (!session.result) return undefined;
  if (session.result.chase) return 'chase';
  return session.result.hit ? 'hit' : 'brick';
}

export const SIDE_LABEL: Record<Side, string> = { HIT: 'HIT', BRICK: 'BRICK', YES: 'YES', NO: 'NO' };
