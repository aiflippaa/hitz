import { AnimatePresence, motion } from 'framer-motion';
import { useNow } from '@/hooks/useNow';
import { amount, timeAgo } from '@/lib/format';
import WalletName from './WalletName';
import { toneForSide } from '@/lib/tones';
import type { BetEvent } from '@/lib/types';
import { cn } from '@/lib/utils';

const SIDE_TEXT = { hit: 'text-hit', brick: 'text-brick', chase: 'text-chase' };

/** Live stream of bets on a market, newest on top, sliding in. */
export default function BetFeed({
  events,
  max = 8,
  className,
  onTail,
}: {
  events: BetEvent[];
  max?: number;
  className?: string;
  /** When set, other people's bets show a TAIL button that pre-fills the same side and amount. */
  onTail?: (e: BetEvent) => void;
}) {
  const now = useNow(1000);
  const shown = events.slice(0, max);

  return (
    <section className={cn('hitz-card p-4', className)}>
      <header className="mb-3 flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-hit animate-live-pulse" />
        <h3 className="font-display text-2xl uppercase leading-none">Live bets</h3>
        <span className="text-sm font-semibold tabular-nums text-muted-foreground">{events.length}</span>
      </header>

      {shown.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">Waiting for the first bet.</p>
      ) : (
        <ul className="flex flex-col">
          <AnimatePresence initial={false}>
            {shown.map((e) => {
              const tone = toneForSide(e.side);
              const label = e.side === 'YES' || e.side === 'NO' ? `CHASE ${e.side}` : e.side;
              return (
                <motion.li
                  key={e.id}
                  layout
                  initial={{ opacity: 0, x: -28, height: 0 }}
                  animate={{ opacity: 1, x: 0, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.32, ease: [0.4, 0, 0.2, 1] }}
                  className="overflow-hidden"
                >
                  <div
                    className={cn(
                      'flex items-center justify-between gap-3 border-b border-hairline/70 py-2.5 text-sm',
                      e.mine && '-mx-2 rounded-xl border-transparent bg-foreground/[0.06] px-2',
                    )}
                  >
                    <span className="min-w-0 truncate">
                      <b className={cn('font-semibold', e.mine ? 'text-foreground' : 'text-foreground/90')}>
                        <WalletName address={e.address} fallback={e.name} />
                      </b>{' '}
                      <span className="text-muted-foreground">took</span>{' '}
                      <b className={cn('font-display font-normal tracking-wide', SIDE_TEXT[tone])}>{label}</b>
                      <span className="text-muted-foreground"> · </span>
                      <span className="font-semibold tabular-nums">{amount(e.amount)} USDC</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {onTail && !e.mine && (
                        <button
                          type="button"
                          onClick={() => onTail(e)}
                          className="h-7 rounded-md border border-[hsl(var(--line))] px-2 font-display text-xs uppercase tracking-wide text-foreground transition-colors hover:border-foreground/40"
                        >
                          Tail
                        </button>
                      )}
                      <span className="text-[11px] tabular-nums text-muted-foreground">{timeAgo(e.at, now)}</span>
                    </span>
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}
