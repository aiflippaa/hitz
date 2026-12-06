import { Link } from 'react-router-dom';
import PackArt from './PackArt';
import SideChip from './SideChip';
import WalletName from './WalletName';
import { usd } from '@/lib/format';
import type { Position } from '@/lib/positions';
import { cn } from '@/lib/utils';

export default function PositionRow({ position }: { position: Position }) {
  const { bet, session, state, payout } = position;
  const href = `/market/${session.id}`;

  const right = {
    PENDING: { label: session.status === 'OPEN' ? 'Live' : 'Ripping', value: usd(bet.amount, true), cls: 'text-foreground' },
    WON: { label: bet.claimed ? 'Claimed' : 'Won · claim', value: `+${usd(payout - bet.amount, true)}`, cls: 'text-hit' },
    LOST: { label: 'Lost', value: `−${usd(bet.amount, true)}`, cls: 'text-brick' },
    REFUND: { label: bet.claimed ? 'Refunded' : 'Refund · claim', value: usd(payout, true), cls: 'text-muted-foreground' },
  }[state];

  return (
    <Link to={href} className="hitz-card flex items-center gap-3 p-3 transition-colors duration-200 ease-hitz hover:border-foreground/20">
      <PackArt pack={session.pack} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <SideChip side={bet.side} />
          <span className="line-clamp-2 break-words text-sm font-semibold leading-tight">{session.pack.name}</span>
        </div>
        <div className="mt-1 text-xs tabular-nums text-muted-foreground">
          Staked {usd(bet.amount, true)} · <WalletName address={session.ripper.address} streak={false} className="inline-flex max-w-[9rem] align-bottom" />
        </div>
      </div>
      <div className="text-right">
        <div className={cn('font-display text-xl leading-none tabular-nums', right.cls)}>{right.value}</div>
        <div className="mt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{right.label}</div>
      </div>
    </Link>
  );
}
