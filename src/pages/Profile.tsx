import { Check, Link2, Share2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Avatar from '@/components/Avatar';
import BadgePin, { ALL_BADGES } from '@/components/BadgePin';
import EmptyState from '@/components/EmptyState';
import { FlameIcon } from '@/components/icons';
import ResultTag from '@/components/ResultTag';
import WalletName from '@/components/WalletName';
import { useFollows } from '@/hooks/useFollows';
import { useResults } from '@/hooks/useResults';
import { useToast } from '@/hooks/use-toast';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { SITE_URL } from '@/lib/config';
import { amount, shortAddr, usd } from '@/lib/format';
import { isWalletAddress, resolveDomain } from '@/lib/sns';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';

const Bone = ({ className }: { className?: string }) => <div className={cn('animate-pulse rounded-2xl bg-surface-raised', className)} />;

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="hitz-card p-3">
      <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold leading-none tabular-nums">{children}</dd>
    </div>
  );
}

/** /u/[wallet or .sol name] */
const Profile = () => {
  const { handle = '' } = useParams();
  const { toast } = useToast();
  const { me, following, toggle } = useFollows();
  const { profiles, rows, loading, error, reload } = useResults();

  // undefined = resolving, null = could not resolve
  const [wallet, setWallet] = useState<string | null | undefined>(isWalletAddress(handle) ? handle : undefined);
  useEffect(() => {
    if (isWalletAddress(handle)) {
      setWallet(handle);
      return;
    }
    let live = true;
    setWallet(undefined);
    resolveDomain(handle.replace(/\.sol$/i, '')).then((w) => live && setWallet(w));
    return () => {
      live = false;
    };
  }, [handle]);

  const [rips, setRips] = useState<{ total: number; hits: number } | null>(null);
  useEffect(() => {
    if (!wallet) return;
    let live = true;
    supabase
      .from('settled_rips')
      .select('hit')
      .eq('source', 'onchain')
      .eq('ripper', wallet)
      .then(({ data }) => {
        if (live && data) setRips({ total: data.length, hits: data.filter((r: { hit: boolean }) => r.hit).length });
      });
    return () => {
      live = false;
    };
  }, [wallet]);

  const profile = wallet ? profiles?.get(wallet) : undefined;
  const recent = useMemo(() => (wallet ? rows.filter((r) => r.wallet === wallet && r.outcome !== 'REFUND').slice(0, 8) : []), [rows, wallet]);
  const isMe = !!wallet && wallet === me;
  const isFollowing = !!wallet && following.has(wallet);

  const link = `${SITE_URL}/u/${wallet ?? handle}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast({ title: 'Profile link copied' });
    } catch {
      toast({ title: 'Copy failed', description: link, variant: 'destructive' });
    }
  };
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'HITZ profile', text: 'My calls on HITZ', url: link });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
      }
    }
    void copy();
  };
  const onFollow = async () => {
    if (!wallet) return;
    const res = await toggle(wallet);
    if (!res.ok) toast({ title: 'Could not update follow', description: res.error, variant: 'destructive' });
  };

  if (wallet === undefined) {
    return (
      <div role="status" aria-label="Loading profile" className="flex flex-col gap-4">
        <Bone className="h-24 rounded-[20px]" />
        <div className="grid grid-cols-2 gap-3">
          <Bone className="h-20" />
          <Bone className="h-20" />
          <Bone className="h-20" />
          <Bone className="h-20" />
        </div>
        <Bone className="h-40 rounded-[20px]" />
      </div>
    );
  }
  if (wallet === null) {
    return <EmptyState title="Profile not found" body={`We couldn't resolve "${handle}" to a wallet. Check the name or paste the wallet address.`} action={<Link to="/leaders" className={actionButtonVariants({ tone: 'ghost', size: 'md' })}>Open leaderboard</Link>} />;
  }

  const earned = new Set(profile?.badges ?? []);
  const profit = profile?.profit ?? 0;

  return (
    <div className="flex flex-col gap-5">
      <section className="hitz-card flex items-center gap-4 p-4">
        <Avatar seed={wallet} size={64} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-3xl uppercase leading-none">
            <WalletName address={wallet} chars={5} />
          </h1>
          <p className="mt-1 truncate font-mono text-xs text-muted-foreground">{shortAddr(wallet, 6)}</p>
          {rips && rips.total > 0 && (
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
              Ripper · {rips.total} rip{rips.total === 1 ? '' : 's'} · {Math.round((rips.hits / rips.total) * 100)}% hit rate
            </p>
          )}
        </div>
      </section>

      <div className="grid grid-cols-3 gap-2">
        {!isMe && (
          <button
            type="button"
            onClick={onFollow}
            className={actionButtonVariants({ tone: isFollowing ? 'ghost' : 'hit', size: 'md', block: true })}
          >
            {isFollowing ? (
              <>
                <Check className="h-4 w-4" /> Following
              </>
            ) : (
              'Follow'
            )}
          </button>
        )}
        <button type="button" onClick={copy} className={cn(actionButtonVariants({ tone: 'ghost', size: 'md', block: true }), isMe && 'col-span-2')}>
          <Link2 className="h-4 w-4" /> Copy link
        </button>
        <button type="button" onClick={share} className={actionButtonVariants({ tone: 'ghost', size: 'md', block: true })}>
          <Share2 className="h-4 w-4" /> Share
        </button>
      </div>

      {error ? (
        <div role="alert" className="hitz-card flex flex-col items-start gap-3 p-5">
          <p className="text-sm text-muted-foreground">Could not load this record. {error}</p>
          <button type="button" onClick={() => reload(true)} className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}>
            Retry
          </button>
        </div>
      ) : loading && !profiles ? (
        <Bone className="h-40 rounded-[20px]" />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3">
            <Stat label="Record (W-L)">
              {profile ? `${profile.wins}-${profile.losses}` : '0-0'}
            </Stat>
            <Stat label="Win rate">{profile ? `${Math.round(profile.winRate * 100)}%` : '0%'}</Stat>
            <Stat label="Total profit">
              <span className={profit > 0 ? 'text-hit' : profit < 0 ? 'text-brick' : ''}>
                {profit >= 0 ? '+' : '-'}
                {amount(Math.abs(profit))}
              </span>
            </Stat>
            <Stat label="Current streak">
              <span className="inline-flex items-center gap-1.5">
                {(profile?.streak ?? 0) >= 3 && <FlameIcon className="h-5 w-5 text-chase" />}
                {profile?.streak ?? 0}
              </span>
            </Stat>
          </dl>

          <section>
            <h2 className="kicker mb-3">Badges</h2>
            <div className="flex flex-wrap gap-2">
              {ALL_BADGES.map((b) => (
                <BadgePin key={b} badge={b} locked={!earned.has(b)} />
              ))}
            </div>
          </section>

          <section>
            <h2 className="kicker mb-3">Biggest hit</h2>
            {profile?.biggest ? (
              <div className="hitz-card holo overflow-hidden">
                <div className="slab-strip">
                  <span className="min-w-0 truncate">{profile.biggest.pack_label ?? 'Pack'}</span>
                  <ResultTag kind="hit" size="sm">
                    Hit
                  </ResultTag>
                </div>
                <div className="flex items-center gap-4 p-4">
                  {profile.biggest.card_image ? (
                    <img src={profile.biggest.card_image} alt={profile.biggest.card_name ?? 'Card'} loading="lazy" className="h-28 w-auto rounded-lg border border-hairline" />
                  ) : (
                    <div className="grid h-28 w-20 place-items-center rounded-lg border border-hairline bg-surface-sunken text-[10px] uppercase text-muted-foreground">No image</div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-display text-2xl uppercase leading-none">{profile.biggest.card_name}</p>
                    <p className="mt-2 text-lg font-semibold tabular-nums">{usd(Number(profile.biggest.card_value ?? 0), true)}</p>
                    <p className="text-xs tabular-nums text-muted-foreground">+{amount(Number(profile.biggest.profit))} USDC</p>
                  </div>
                </div>
              </div>
            ) : (
              <EmptyState title="No hits yet" body="A winning call shows up here with the card pulled." />
            )}
          </section>

          <section>
            <h2 className="kicker mb-3">Recent calls</h2>
            {recent.length === 0 ? (
              <EmptyState title="No settled calls yet" />
            ) : (
              <ul className="hitz-card divide-y divide-[hsl(var(--line))]">
                {recent.map((r) => (
                  <li key={r.bet_id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                    <span className="min-w-0 truncate">
                      <b className="font-display font-normal tracking-wide">{r.side === 'YES' || r.side === 'NO' ? `CHASE ${r.side}` : r.side}</b>
                      <span className="text-muted-foreground"> · {r.card_name}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <ResultTag kind={r.outcome === 'WON' ? 'hit' : 'brick'} size="sm">
                        {r.outcome === 'WON' ? 'Won' : 'Lost'}
                      </ResultTag>
                      <span className={cn('tabular-nums', Number(r.profit) >= 0 ? 'text-hit' : 'text-brick')}>
                        {Number(r.profit) >= 0 ? '+' : '-'}
                        {amount(Math.abs(Number(r.profit)))}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
};

export default Profile;
