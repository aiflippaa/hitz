import { Link } from 'react-router-dom';
import { useDisplayName, useUsername } from '@/hooks/useUsername';
import { shortAddr } from '@/lib/format';
import type { Ripper } from '@/lib/types';
import { cn } from '@/lib/utils';

/** The ripper (or, on auto markets, the human creator) shown by username, then .sol name, then short address. */
export default function RipperBadge({ ripper, live = false, className }: { ripper: Ripper; live?: boolean; className?: string }) {
  const name = useDisplayName(ripper.address);
  const username = useUsername(ripper.address);
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div className="relative">
        <div className="grid h-11 w-11 place-items-center rounded-full border border-hairline bg-surface-raised font-display text-lg uppercase">{name.slice(0, 2)}</div>
        {live && <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-background bg-hit animate-live-pulse" />}
      </div>
      <div className="min-w-0">
        <Link to={`/u/${username ?? ripper.address}`} className="block truncate text-[15px] font-bold hover:underline">
          {name}
        </Link>
        <div className="text-xs tabular-nums text-muted-foreground">
          {shortAddr(ripper.address)} · {ripper.rips.toLocaleString('en-US')} rips
        </div>
      </div>
    </div>
  );
}
