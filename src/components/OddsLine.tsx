import { mult, usd } from '@/lib/format';
import { estimatePayout, finalMultiple, marketSides } from '@/lib/parimutuel';
import type { MarketKind, Pools } from '@/lib/types';
import { cn } from '@/lib/utils';

interface Props {
  pools: Pools;
  market: MarketKind;
  /** True while bets are accepted (estimate); false once locked/settled (final multiplier). */
  open: boolean;
  stake: number;
  className?: string;
}

/** One-line odds summary: estimate with the user's own bet while open, final multiplier per side once closed. */
export default function OddsLine({ pools, market, open, stake, className }: Props) {
  const [a, b] = marketSides(market);
  if (pools[a] + pools[b] <= 0) {
    return open ? <p className={cn('tabular-nums text-muted-foreground', className)}>First bet · Sets the odds</p> : null;
  }
  if (open) {
    return (
      <p className={cn('tabular-nums text-muted-foreground', className)}>
        Est. {[a, b].map((s) => {
          const e = estimatePayout(pools, s, stake);
          return `${s} pays ${usd(e.payout, true)} · ${mult(e.multiple)}`;
        }).join('  |  ')}{' '}
        on {usd(stake, stake % 1 !== 0)} · Odds move until lock
      </p>
    );
  }
  return (
    <p className={cn('tabular-nums text-muted-foreground', className)}>
      Final · {[a, b].map((s) => `${s} ${finalMultiple(pools, s) > 0 ? mult(finalMultiple(pools, s)) : '—'}`).join('  |  ')}
    </p>
  );
}
