import { AnimatePresence, motion } from 'framer-motion';
import { useMemo } from 'react';
import SideChip from './SideChip';
import { useHitz } from '@/hooks/useHitz';
import { usd } from '@/lib/format';
import { buildPositions, summarize } from '@/lib/positions';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

const STATE = {
  PENDING: { label: 'Live', cls: 'text-muted-foreground' },
  WON: { label: 'Won', cls: 'text-hit' },
  LOST: { label: 'Lost', cls: 'text-brick' },
  REFUND: { label: 'Refund', cls: 'text-muted-foreground' },
};

/** The viewer's positions on this rip as a horizontal row of chips. */
export default function YourBetsRow({ session, className }: { session: RipSession; className?: string }) {
  const { bets } = useHitz();
  const positions = useMemo(() => buildPositions(bets.filter((b) => b.sessionId === session.id), [session]), [bets, session]);
  const { staked } = summarize(positions);

  return (
    <section className={cn('hitz-card p-4', className)}>
      <header className="mb-3 flex items-baseline justify-between">
        <h3 className="font-display text-2xl uppercase leading-none">Your bets</h3>
        {positions.length > 0 && <span className="text-xs tabular-nums text-muted-foreground">Staked {usd(staked, true)}</span>}
      </header>
      {positions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {session.status === 'OPEN' ? 'Pick an amount, then tap a side.' : 'You sat this one out.'}
        </p>
      ) : (
        <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          <AnimatePresence initial={false}>
            {positions.map((p) => (
              <motion.li
                key={p.bet.id}
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: 'spring', stiffness: 380, damping: 24 }}
                className="flex shrink-0 items-center gap-2 rounded-2xl border border-hairline bg-surface-sunken py-2 pl-2 pr-3"
              >
                <SideChip side={p.bet.side} />
                <span className="text-sm font-semibold tabular-nums">{usd(p.bet.amount, p.bet.amount % 1 !== 0)}</span>
                <span className={cn('text-[10px] font-bold uppercase tracking-[0.14em]', STATE[p.state].cls)}>
                  {p.state === 'WON' ? `+${usd(p.payout - p.bet.amount, true)}` : STATE[p.state].label}
                </span>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}
