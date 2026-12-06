import type { SessionStatus } from '@/lib/types';
import { cn } from '@/lib/utils';

const CONFIG: Record<SessionStatus, { label: string; className: string; dot: string }> = {
  OPEN: { label: 'Betting open', className: 'border-hit/30 bg-hit/10 text-hit', dot: 'bg-hit animate-live-pulse' },
  LOCKED: { label: 'Locked', className: 'border-foreground/20 bg-foreground/5 text-foreground', dot: 'bg-foreground' },
  RIPPING: { label: 'Ripping', className: 'border-chase/30 bg-chase/10 text-chase', dot: 'bg-chase animate-live-pulse' },
  SETTLED: { label: 'Settled', className: 'border-hairline bg-muted text-muted-foreground', dot: 'bg-muted-foreground' },
  VOID: { label: 'Expired · refunded', className: 'border-hairline bg-muted text-muted-foreground', dot: 'bg-muted-foreground' },
};

const STALE = { label: 'Stale', className: 'border-brick/30 bg-brick/10 text-brick', dot: 'bg-brick' };

export default function MarketStatusPill({ status, stale, className }: { status: SessionStatus; stale?: boolean; className?: string }) {
  const c = stale && status === 'OPEN' ? STALE : CONFIG[status];
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-[10px] font-bold uppercase tracking-[0.14em]',
        c.className,
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', c.dot)} />
      {c.label}
    </span>
  );
}
