import { ChevronRight } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ReactionSummary } from './Reactions';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { usd } from '@/lib/format';
import { loadPackStats, packLine, packStatsFailed, packStatsLoaded, packStatsVersion, peekPackStats, subscribePackStats, type PackPull } from '@/lib/packStats';
import { cn } from '@/lib/utils';

/** Stats for one pack, loaded once and shared by every card on the page. `loaded` is false until the first answer. */
export function usePackStats(packId?: string) {
  useSyncExternalStore(subscribePackStats, packStatsVersion);
  useEffect(() => {
    void loadPackStats();
  }, [packId]);
  return { stats: peekPackStats(packId), loaded: packStatsLoaded(), failed: packStatsFailed() };
}

/** Plain one-line stat for places where the whole card is already a button (the Go Live pack picker). */
export function PackStatText({ packId, className }: { packId: string; className?: string }) {
  const { stats, loaded } = usePackStats(packId);
  if (!loaded) return null;
  return <span className={cn('block text-[11px] font-semibold leading-snug text-muted-foreground', className)}>{packLine(stats)}</span>;
}

function Tile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border border-hairline bg-surface-sunken p-3">
      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
      <div className="mt-1 font-display text-2xl leading-none tabular-nums">{children}</div>
    </div>
  );
}

function PullRow({ p }: { p: PackPull }) {
  return (
    <li>
      <Link
        to={`/m/${p.session_id}`}
        className="flex min-h-14 items-center gap-3 rounded-2xl border border-hairline bg-surface-sunken p-2 transition-colors duration-200 ease-hitz hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="grid h-14 w-10 shrink-0 place-items-center overflow-hidden rounded-md bg-surface">
          {p.image ? <img src={p.image} alt="" width={40} height={56} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-14 w-10 object-contain" /> : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 break-words text-sm font-semibold leading-tight">{p.name}</span>
          <span className="block text-xs text-muted-foreground">{p.grade ?? 'Ungraded'}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block font-display text-lg leading-none tabular-nums">{usd(p.value, true)}</span>
          <span className={cn('text-[10px] font-bold uppercase tracking-wider', p.chase ? 'text-chase' : p.hit ? 'text-hit' : 'text-brick')}>{p.chase ? 'Chase' : p.hit ? 'Hit' : 'Brick'}</span>
        </span>
      </Link>
    </li>
  );
}

/**
 * One-line stat under the pack name ("12 rips · 33% HIT · avg $41", or "First rip on HITZ").
 * Tapping opens the full pack panel. `refreshOn` is the market status: when it turns SETTLED the stats reload,
 * so the line moves on its own after the indexer has written the result.
 */
export default function PackStatLine({
  packId,
  packName,
  packPrice,
  refreshOn,
  className,
}: {
  packId: string;
  packName: string;
  packPrice: number;
  refreshOn?: string;
  className?: string;
}) {
  const { stats, loaded } = usePackStats(packId);
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (refreshOn !== 'SETTLED') return;
    const t = [setTimeout(() => void loadPackStats(true), 4000), setTimeout(() => void loadPackStats(true), 20000)];
    return () => t.forEach(clearTimeout);
  }, [refreshOn]);

  if (!loaded) return null;
  const ratio = stats && packPrice > 0 ? stats.avgValue / packPrice : 0;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'inline-flex min-h-11 max-w-full items-center gap-1 rounded-xl text-left text-xs font-semibold text-muted-foreground transition-colors duration-200 ease-hitz hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          className,
        )}
      >
        <span className="min-w-0 break-words">{packLine(stats)}</span>
        <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-md overflow-y-auto rounded-3xl border-hairline bg-surface p-5">
          <DialogHeader className="text-left">
            <DialogTitle className="break-words font-display text-2xl uppercase leading-tight">{packName}</DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              {usd(packPrice, packPrice % 1 !== 0)} pack · stats from rips settled on HITZ
            </DialogDescription>
          </DialogHeader>

          {!stats || stats.rips <= 0 ? (
            <p className="rounded-2xl border border-hairline bg-surface-sunken p-4 text-sm text-muted-foreground">First rip on HITZ. Stats appear here once a market on this pack settles.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Tile label="Markets settled">{stats.rips}</Tile>
                <Tile label="HIT rate">{Math.round(stats.hitRate * 100)}%</Tile>
                <Tile label="CHASE hits">{stats.chases}</Tile>
                <Tile label="Avg pull">
                  {usd(stats.avgValue)}
                  {ratio > 0 && <span className="ml-1 text-xs font-semibold text-muted-foreground">{ratio.toFixed(1)}× pack</span>}
                </Tile>
              </div>

              <div className="flex items-center gap-3 rounded-2xl border border-hairline bg-surface-sunken p-3">
                <span className="grid h-20 w-14 shrink-0 place-items-center overflow-hidden rounded-md bg-surface">
                  {stats.best.image ? <img src={stats.best.image} alt="" width={56} height={80} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-20 w-14 object-contain" /> : null}
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Best pull</p>
                  <p className="line-clamp-2 break-words text-sm font-semibold leading-tight">{stats.best.name}</p>
                  <p className="font-display text-2xl leading-none tabular-nums text-hit">{usd(stats.best.value, true)}</p>
                </div>
              </div>

              {stats.reactionTotal > 0 && (
                <div>
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Reactions on this pack · {stats.reactionTotal}</p>
                  <ReactionSummary counts={stats.reactions} max={4} className="text-sm" />
                </div>
              )}

              <div>
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Last {stats.last.length} pulls</p>
                <ul className="flex flex-col gap-2">
                  {stats.last.map((p) => (
                    <PullRow key={p.session_id} p={p} />
                  ))}
                </ul>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
