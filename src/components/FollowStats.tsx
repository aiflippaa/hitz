import { Loader2 } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import Avatar from '@/components/Avatar';
import WalletName from '@/components/WalletName';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { followStatsVersion, loadFollowList, loadFollowStats, peekFollowStats, subscribeFollowStats } from '@/lib/followStats';
import { cn } from '@/lib/utils';

type Kind = 'followers' | 'following';

/** Followers / Following counts, live: they change the moment anyone on this device follows or unfollows. */
export function useFollowStats(wallet: string) {
  useSyncExternalStore(subscribeFollowStats, followStatsVersion);
  useEffect(() => {
    void loadFollowStats(wallet);
  }, [wallet]);
  return peekFollowStats(wallet);
}

/** The two counts shown next to a username. Tapping one opens the list; names in it link to their profiles. */
export default function FollowStats({ wallet, className }: { wallet: string; className?: string }) {
  const stats = useFollowStats(wallet);
  const [open, setOpen] = useState<Kind | null>(null);
  const [list, setList] = useState<string[] | null>(null);
  const [error, setError] = useState(false);
  const { pathname } = useLocation();

  // Following someone from the list (or tapping a name) changes the route: close the list.
  useEffect(() => setOpen(null), [pathname]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setList(null);
    setError(false);
    loadFollowList(wallet, open)
      .then((l) => live && setList(l))
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, [open, wallet]);

  const item = (kind: Kind, label: string) => (
    <button
      type="button"
      onClick={() => setOpen(kind)}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm text-muted-foreground transition-colors duration-200 ease-hitz hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <b className="font-semibold tabular-nums text-foreground">{stats ? stats[kind] : '–'}</b> {label}
    </button>
  );

  return (
    <>
      <div className={cn('flex flex-wrap items-center gap-x-2', className)}>
        {item('followers', 'Followers')}
        {item('following', 'Following')}
      </div>
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[85dvh] w-[calc(100vw-1.5rem)] max-w-sm overflow-y-auto rounded-3xl border-hairline bg-surface p-5">
          <DialogHeader className="text-left">
            <DialogTitle className="font-display text-2xl uppercase">{open === 'following' ? 'Following' : 'Followers'}</DialogTitle>
            <DialogDescription className="sr-only">Wallets in this list link to their profiles.</DialogDescription>
          </DialogHeader>
          {error ? (
            <p className="text-sm text-muted-foreground">Could not load the list. Close this and try again.</p>
          ) : list === null ? (
            <div className="grid place-items-center py-6">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : list.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">{open === 'following' ? 'Not following anyone yet.' : 'No followers yet.'}</p>
          ) : (
            <ul className="flex flex-col">
              {list.map((w) => (
                <li key={w} className="flex min-h-11 items-center gap-3 border-b border-hairline py-1.5 last:border-b-0">
                  <Avatar seed={w} size={32} />
                  <WalletName address={w} chars={5} className="min-w-0 truncate text-sm font-semibold" />
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
