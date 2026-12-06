import { cva } from 'class-variance-authority';
import { AnimatePresence, motion } from 'framer-motion';
import { Trophy } from 'lucide-react';
import { mult, usd } from '@/lib/format';
import { toneForSide, type BetTone } from '@/lib/tones';
import type { Side } from '@/lib/types';
import { cn } from '@/lib/utils';

const betButton = cva(
  'relative flex min-h-[112px] w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-[20px] border-2 px-3 py-4 text-center transition-all duration-200 ease-hitz focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
  {
    variants: {
      tone: {
        hit: 'border-hit/40 bg-hit/[0.08]',
        brick: 'border-brick/40 bg-brick/[0.08]',
        chase: 'border-chase/40 bg-chase/[0.08]',
      },
      interactive: { true: 'cursor-pointer active:scale-[0.96]', false: 'cursor-default' },
      result: { none: '', won: '', lost: 'opacity-30 saturate-0' },
      picked: { true: '', false: '' },
      needed: { true: '!border-chase bg-chase/[0.10] shadow-glow-chase ring-2 ring-chase/60', false: '' },
    },
    compoundVariants: [
      { tone: 'hit', picked: true, className: 'border-hit bg-hit/15 shadow-glow-hit ring-2 ring-hit/50' },
      { tone: 'brick', picked: true, className: 'border-brick bg-brick/15 shadow-glow-brick ring-2 ring-brick/50' },
      { tone: 'chase', picked: true, className: 'border-chase bg-chase/15 shadow-glow-chase ring-2 ring-chase/50' },
      { tone: 'hit', interactive: true, className: 'hover:border-hit hover:bg-hit/[0.14] hover:shadow-glow-hit' },
      { tone: 'brick', interactive: true, className: 'hover:border-brick hover:bg-brick/[0.14] hover:shadow-glow-brick' },
      { tone: 'chase', interactive: true, className: 'hover:border-chase hover:bg-chase/[0.14] hover:shadow-glow-chase' },
      { tone: 'hit', result: 'won', className: 'border-hit bg-hit/15 shadow-glow-hit' },
      { tone: 'brick', result: 'won', className: 'border-brick bg-brick/15 shadow-glow-brick' },
      { tone: 'chase', result: 'won', className: 'border-chase bg-chase/15 shadow-glow-chase' },
    ],
  },
);

const TEXT: Record<BetTone, string> = {
  hit: 'text-hit text-glow-hit',
  brick: 'text-brick text-glow-brick',
  chase: 'text-chase text-glow-chase',
};

interface Props {
  side: Side;
  /** Stake used for the payout preview. */
  stake: number;
  /** Estimated multiple (payout / stake) including the user's own stake; 0 when the market is empty. */
  multiple: number;
  myStake?: number;
  interactive: boolean;
  result?: 'none' | 'won' | 'lost';
  /** The other side already has bets and this one is empty: nothing pays out until someone takes it. */
  needed?: boolean;
  onClick?: () => void;
}

/** Big one-tap bet button with live implied payout for the selected stake. */
export default function BetButton({ side, stake, multiple, myStake = 0, interactive, result = 'none', needed = false, onClick }: Props) {
  const tone = toneForSide(side);
  const payout = stake * multiple;

  return (
    <button
      type="button"
      onClick={interactive ? onClick : undefined}
      aria-disabled={!interactive}
      aria-label={`Bet ${usd(stake, stake % 1 !== 0)} on ${side}`}
      className={betButton({ tone, interactive, result, picked: myStake > 0, needed: needed && myStake <= 0 })}
    >
      {needed && myStake <= 0 && (
        <span className="absolute left-2 top-2 rounded-full bg-chase px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-background">Needs a bet</span>
      )}
      {result === 'won' && <Trophy className={cn('absolute right-3 top-3 h-4 w-4', TEXT[tone])} />}
      {myStake > 0 && (
        <span className="absolute left-2 top-2 max-w-[calc(100%-3rem)] truncate rounded-full bg-foreground px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider tabular-nums text-background">
          Your pick · {usd(myStake, myStake % 1 !== 0)}
        </span>
      )}
      <span className={cn('font-display text-5xl uppercase leading-[0.9]', TEXT[tone])}>{side}</span>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={`${payout.toFixed(2)}`}
          initial={{ y: 6, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -6, opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
          className="text-[13px] font-semibold tabular-nums text-foreground/90"
        >
          {multiple > 0 ? `Est. pays ${usd(payout, true)}` : 'First bet'}
        </motion.span>
      </AnimatePresence>
      {needed ? (
        <span className="text-[12px] font-bold uppercase tabular-nums tracking-wide text-chase">
          Take {side}
          {multiple > 0 ? ` · pays ${mult(multiple)}` : ''}
        </span>
      ) : (
        <span className="text-[11px] font-medium tabular-nums text-muted-foreground">{multiple > 0 ? mult(multiple) : 'Sets the odds'}</span>
      )}
    </button>
  );
}
