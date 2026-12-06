import { oneSidedMarkets } from '@/lib/parimutuel';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

/**
 * Lobby marker for one-sided markets. While betting is open it nudges people to fill the empty side;
 * once locked it says the market will refund, instead of waiting for settlement.
 */
export default function OneSidedNote({ session, className }: { session: RipSession; className?: string }) {
  const open = session.status === 'OPEN' && !session.stale;
  const locked = session.status === 'LOCKED' || session.status === 'RIPPING';
  if (!(open || locked) || oneSidedMarkets(session).length === 0) return null;
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center whitespace-nowrap rounded-full border border-chase/40 bg-chase/10 px-2.5 text-[10px] font-bold uppercase tracking-[0.12em] text-chase',
        className,
      )}
    >
      {locked ? 'REFUND — one-sided' : '1 side open'}
    </span>
  );
}
