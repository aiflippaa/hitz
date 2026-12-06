import { motion } from 'framer-motion';
import { usd } from '@/lib/format';
import { cn } from '@/lib/utils';

interface Props {
  left: number;
  right: number;
  /** Colour of the positive side: green for HIT, gold for CHASE YES. Right side is always red. */
  tone?: 'hit' | 'chase';
  leftLabel?: string;
  rightLabel?: string;
  compact?: boolean;
  className?: string;
}

const spring = { type: 'spring' as const, stiffness: 120, damping: 20 };

/** Animated share of the pool on each side — springs to the new split whenever pools change. */
export default function OddsBar({ left, right, tone = 'hit', leftLabel, rightLabel, compact = false, className }: Props) {
  const total = left + right;
  const pct = total > 0 ? (left / total) * 100 : 50;
  const leftPct = Math.round(pct);

  return (
    <div className={className}>
      {!compact && (
        <div className="mb-2 flex items-baseline justify-between text-xs tabular-nums">
          <span className="flex items-baseline gap-1.5">
            <b className={cn('font-display text-lg font-normal leading-none', tone === 'hit' ? 'text-hit' : 'text-chase')}>{leftPct}%</b>
            <span className="text-muted-foreground">{leftLabel ? `${leftLabel} · ` : ''}{usd(left)}</span>
          </span>
          <span className="flex items-baseline gap-1.5">
            <span className="text-muted-foreground">{usd(right)}{rightLabel ? ` · ${rightLabel}` : ''}</span>
            <b className="font-display text-lg font-normal leading-none text-brick">{100 - leftPct}%</b>
          </span>
        </div>
      )}
      <div className={cn('flex gap-[3px] overflow-hidden rounded-full', compact ? 'h-1.5' : 'h-2.5')}>
        <motion.div
          className={cn('h-full rounded-full', tone === 'hit' ? 'bg-hit' : 'bg-chase')}
          initial={false}
          animate={{ width: `${pct}%` }}
          transition={spring}
        />
        <div className="h-full flex-1 rounded-full bg-brick" />
      </div>
    </div>
  );
}
