import { impliedMultiple, isMarketRefunded, isPositiveSide, marketTotal, refundWhy, winningSide } from '@/lib/parimutuel';
import { mult, usd } from '@/lib/format';
import type { MarketKind, RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

function OutcomeCard({ session, market }: { session: RipSession; market: MarketKind }) {
  const win = winningSide(session, market);
  const refunded = isMarketRefunded(session, market);
  const isChase = market === 'CHASE';

  return (
    <div className={cn('hitz-card p-4', isChase && 'chase-card')}>
      <div className={cn('kicker', isChase && 'text-chase')}>{isChase ? `Chase ≥ ${session.chaseMultiple}x` : 'Hit / Brick'}</div>
      <div
        className={cn(
          'mt-2 font-display text-4xl uppercase leading-none',
          refunded ? 'text-muted-foreground' : win && isPositiveSide(win) ? 'text-hit text-glow-hit' : 'text-brick text-glow-brick',
        )}
      >
        {refunded ? 'Refund' : win}
      </div>
      <div className="mt-2 text-xs tabular-nums text-muted-foreground">
        {refunded ? `Refunded — ${refundWhy(session, market)}` : win ? `Paid ${mult(impliedMultiple(session.pools, win))}` : '—'} · {usd(marketTotal(session.pools, market))} pool
      </div>
    </div>
  );
}

export default function OutcomeSummary({ session }: { session: RipSession }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <OutcomeCard session={session} market="HIT_BRICK" />
      <OutcomeCard session={session} market="CHASE" />
    </div>
  );
}
