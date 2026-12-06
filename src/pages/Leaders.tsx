import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Avatar from '@/components/Avatar';
import EmptyState from '@/components/EmptyState';
import StreamLiveBadge from '@/components/StreamLiveBadge';
import WalletName from '@/components/WalletName';
import { useHitz } from '@/hooks/useHitz';
import { useResults } from '@/hooks/useResults';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { amount } from '@/lib/format';
import SafeSection from '@/components/SafeSection';
import { buildProfiles, startOfLocalDay, type Profile } from '@/lib/social';
import { cn } from '@/lib/utils';

type Range = 'today' | 'all';

const FRAMES = ['frame-gold', 'frame-silver', 'frame-bronze'] as const;
const FRAME_LABEL = ['Gold', 'Silver', 'Bronze'] as const;

const Bone = ({ className }: { className?: string }) => <div className={cn('animate-pulse rounded-2xl bg-surface-raised', className)} />;

/** Red LIVE badge when this wallet has an open or locked market with a stream link (manual or auto-rip). */
function RipperStreamBadge({ wallet }: { wallet: string }) {
  const { sessions } = useHitz();
  const live = sessions.find(
    (s) => (s.status === 'OPEN' || s.status === 'LOCKED' || s.status === 'RIPPING') && (s.auto?.creator ?? s.ripper.address) === wallet,
  );
  return <StreamLiveBadge id={live?.id ?? null} />;
}

function Row({ p, rank }: { p: Profile; rank: number }) {
  const top = rank <= 3;
  const profit = p.profit;
  return (
    <li>
      <Link to={`/u/${p.wallet}`} className={cn('hitz-card block overflow-hidden transition-colors duration-200 ease-hitz hover:border-foreground/25', top && FRAMES[rank - 1])}>
        {top && (
          <div className="slab-strip">
            <span>{FRAME_LABEL[rank - 1]} slab</span>
            <span className="tabular-nums">Rank {String(rank).padStart(2, '0')}</span>
          </div>
        )}
        <div className="flex items-center gap-3 p-3">
          <span className="w-6 shrink-0 text-center text-sm font-semibold tabular-nums text-muted-foreground">{rank}</span>
          <Avatar seed={p.wallet} size={40} />
          <div className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center gap-1.5">
              <WalletName address={p.wallet} className="block truncate text-[15px] font-semibold" />
              <RipperStreamBadge wallet={p.wallet} />
            </span>
            <p className="text-xs tabular-nums text-muted-foreground">
              {p.wins}-{p.losses} · {Math.round(p.winRate * 100)}% win
              {p.streak > 0 && <span> · streak {p.streak}</span>}
            </p>
          </div>
          <span className={cn('shrink-0 text-base font-semibold tabular-nums', profit >= 0 ? 'text-hit' : 'text-brick')}>
            {profit >= 0 ? '+' : '-'}
            {amount(Math.abs(profit))}
          </span>
        </div>
      </Link>
    </li>
  );
}

/** Leaderboard. `embedded` = the section on the LIVE page (smaller heading, scroll target #leaders). */
const Leaders = ({ embedded = false }: { embedded?: boolean }) => (
  <SafeSection label="the leaderboard">
    <LeadersBoard embedded={embedded} />
  </SafeSection>
);

const LeadersBoard = ({ embedded }: { embedded: boolean }) => {
  const { rows, loading, error, reload } = useResults();
  const [range, setRange] = useState<Range>('today');

  const board = useMemo(() => {
    // "Today" is the viewer's own calendar day, not UTC, so evening markets still count.
    const since = Date.parse(startOfLocalDay());
    const scoped = range === 'today' ? rows.filter((r) => Date.parse(r.settled_at) >= since) : rows;
    return [...buildProfiles(scoped, rows).values()].sort((a, b) => b.profit - a.profit || b.wins - a.wins);
  }, [rows, range]);

  return (
    <div id="leaders" className="flex scroll-mt-24 flex-col gap-5">
      <header>
        <p className="kicker">Leaderboard</p>
        {embedded ? (
          <h2 className="mt-2 font-display text-3xl uppercase leading-none">Leaders</h2>
        ) : (
          <h1 className="mt-2 font-display text-5xl uppercase leading-none">Leaders</h1>
        )}
        <p className="mt-2 text-sm text-muted-foreground">Ranked by profit on settled calls. Refunds don't count.</p>
      </header>

      <div role="tablist" aria-label="Range" className="grid grid-cols-2 gap-1 rounded-2xl border border-[hsl(var(--line))] bg-surface-sunken p-1">
        {(['today', 'all'] as const).map((r) => (
          <button
            key={r}
            type="button"
            role="tab"
            aria-selected={range === r}
            onClick={() => setRange(r)}
            className={cn(
              'h-11 rounded-xl font-display text-lg uppercase transition-colors duration-200 ease-hitz',
              range === r ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {r === 'today' ? 'Today' : 'All-time'}
          </button>
        ))}
      </div>

      {loading && board.length === 0 && !error ? (
        <div role="status" aria-label="Loading leaderboard" className="flex flex-col gap-3">
          <Bone className="h-20 rounded-[20px]" />
          <Bone className="h-20 rounded-[20px]" />
          <Bone className="h-16 rounded-[20px]" />
          <Bone className="h-16 rounded-[20px]" />
        </div>
      ) : error ? (
        <div role="alert" className="hitz-card flex flex-col items-start gap-3 p-5">
          <p className="text-sm text-muted-foreground">Could not load the leaderboard. {error}</p>
          <button type="button" onClick={() => reload(true)} className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}>
            Retry
          </button>
        </div>
      ) : board.length === 0 ? (
        <EmptyState
          title={range === 'today' ? 'No settled calls today' : 'No settled calls yet'}
          body={range === 'today' ? 'Nothing has settled since midnight in your time zone. All-time shows every settled call.' : 'Rankings appear as soon as the first market settles.'}
        />
      ) : (
        <ol className="flex flex-col gap-3">
          {board.slice(0, 50).map((p, i) => (
            <Row key={p.wallet} p={p} rank={i + 1} />
          ))}
        </ol>
      )}
    </div>
  );
};

export default Leaders;
