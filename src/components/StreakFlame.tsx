import { FlameIcon } from './icons';
import { STREAK_MIN } from '@/lib/social';
import { cn } from '@/lib/utils';

/** Single-colour flame plus the win streak, shown for 3+ wins in a row. */
export default function StreakFlame({ n, className }: { n: number; className?: string }) {
  if (n < STREAK_MIN) return null;
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-0.5 text-chase', className)} title={`${n} wins in a row`}>
      <FlameIcon className="h-3.5 w-3.5" />
      <span className="text-[11px] font-bold tabular-nums">{n}</span>
    </span>
  );
}
