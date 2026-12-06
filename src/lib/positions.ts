import { settleBet } from './parimutuel';
import type { Bet, BetState, RipSession } from './types';

export interface Position {
  bet: Bet;
  session: RipSession;
  state: BetState;
  payout: number;
}

export function buildPositions(bets: Bet[], sessions: RipSession[]): Position[] {
  const byId = new Map(sessions.map((s) => [s.id, s]));
  return bets.flatMap((bet) => {
    const session = byId.get(bet.sessionId);
    if (!session) return [];
    const { state, payout } = settleBet(bet, session);
    return [{ bet, session, state, payout }];
  });
}

export const isClaimable = (p: Position) => !p.bet.claimed && (p.state === 'WON' || p.state === 'REFUND') && p.payout > 0;

export function summarize(positions: Position[]) {
  return positions.reduce(
    (acc, p) => {
      acc.staked += p.bet.amount;
      if (p.state !== 'PENDING') acc.payout += p.payout;
      if (isClaimable(p)) acc.claimable += p.payout;
      return acc;
    },
    { staked: 0, payout: 0, claimable: 0 },
  );
}
