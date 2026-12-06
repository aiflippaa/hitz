import { isPositiveSide, marketOf } from '@/lib/parimutuel';
import type { Side } from '@/lib/types';
import { cn } from '@/lib/utils';

export default function SideChip({ side, className }: { side: Side; className?: string }) {
  const positive = isPositiveSide(side);
  const chase = marketOf(side) === 'CHASE';
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-md border px-1.5 font-display text-sm uppercase leading-none',
        positive ? 'border-hit/40 bg-hit/10 text-hit' : 'border-brick/40 bg-brick/10 text-brick',
        className,
      )}
    >
      {chase && <span className="text-chase">Chase</span>}
      {side}
    </span>
  );
}
