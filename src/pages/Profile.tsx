import { useWallet } from '@solana/wallet-adapter-react';
import { Check, Download, Link2, Share2 } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import ActionButton from '@/components/ActionButton';
import Avatar from '@/components/Avatar';
import BadgePin, { ALL_BADGES } from '@/components/BadgePin';
import CardArt from '@/components/CardArt';
import EmptyState from '@/components/EmptyState';
import FaucetButton from '@/components/FaucetButton';
import FollowStats from '@/components/FollowStats';
import { ReactionSummary } from '@/components/Reactions';
import { FlameIcon } from '@/components/icons';
import MarketStatusPill from '@/components/MarketStatusPill';
import StreamLiveBadge from '@/components/StreamLiveBadge';
import ResultTag from '@/components/ResultTag';
import SafeSection from '@/components/SafeSection';
import UsernameClaim from '@/components/UsernameClaim';
import WalletName from '@/components/WalletName';
import { useFollows } from '@/hooks/useFollows';
import { useImageSaver } from '@/hooks/useImageSaver';
import { useHitz } from '@/hooks/useHitz';
import { useHitzWallet } from '@/hooks/useHitzWallet';
import { useResults } from '@/hooks/useResults';
import { useToast } from '@/hooks/use-toast';
import { useDisplayName, useUsername } from '@/hooks/useUsername';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { SITE_URL } from '@/lib/config';
import { failureToast } from '@/lib/failure';
import { amount, shortAddr, usd } from '@/lib/format';
import { buildPositions, isClaimable, type Position } from '@/lib/positions';
import { renderProfileCard } from '@/lib/profileCard';
import { resolveUsername } from '@/lib/profiles';
import { loadResults, loadRipperStats, type RipperStats } from '@/lib/social';
import { isWalletAddress, resolveDomain } from '@/lib/sns';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

const Bone = ({ className }: { className?: string }) => <div className={cn('animate-pulse rounded-2xl bg-surface-raised', className)} />;

const safeIsWallet = (s: string): boolean => {
  try {
    return isWalletAddress(s);
  } catch {
    return false;
  }
};

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="hitz-card p-3">
      <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold leading-none tabular-nums">{children}</dd>
    </div>
  );
}

function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: readonly (readonly [T, ReactNode])[] }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto rounded-2xl bg-surface-sunken p-1">
      {items.map(([k, label]) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={value === k}
          onClick={() => onChange(k)}
          className={cn('min-h-[40px] flex-1 whitespace-nowrap rounded-xl px-3 font-display text-sm uppercase', value === k ? 'bg-surface-raised text-foreground shadow-card' : 'text-muted-foreground')}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** One market of this wallet: live, locked, ripping or settled (with the pulled card). */
function MarketRow({ s }: { s: RipSession }) {
  const r = s.result;
  return (
    <Link to={`/market/${s.id}`} className="hitz-card flex items-center gap-3 p-3">
      {s.status === 'SETTLED' && r ? (
        <div className="h-16 w-12 shrink-0 overflow-hidden rounded-md">
          <CardArt card={r.card} />
        </div>
      ) : null}
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-lg uppercase leading-none">{s.pack.name}</p>
        <p className="mt-1 truncate text-xs tabular-nums text-muted-foreground">
          {usd(s.pack.price, s.pack.price % 1 !== 0)} pack
          {s.status === 'SETTLED' && r ? ` · ${r.card.name} · ${usd(r.card.value, true)}` : ''}
          {s.auto ? ' · auto-rip' : ''}
        </p>
        {s.status === 'SETTLED' && r ? <ReactionSummary sessionId={s.id} className="mt-1" /> : null}
      </div>
      {s.status === 'SETTLED' && r ? (
        <ResultTag kind={r.hit ? 'hit' : 'brick'} holo={r.hit} size="sm">
          {r.hit ? 'Hit' : 'Brick'}
        </ResultTag>
      ) : (
        <span className="flex shrink-0 items-center gap-1.5">
          <StreamLiveBadge id={s.status === 'VOID' ? null : s.id} />
          <MarketStatusPill status={s.status} stale={s.stale} />
        </span>
      )}
    </Link>
  );
}

function PositionLine({ p }: { p: Position }) {
  const tone = p.state === 'WON' ? 'text-hit' : p.state === 'LOST' ? 'text-brick' : 'text-muted-foreground';
  return (
    <Link to={`/market/${p.session.id}`} className="hitz-card flex items-center gap-3 p-3">
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-lg uppercase leading-none">
          {p.bet.side} · {usd(p.bet.amount, true)}
        </p>
        <p className="mt-1 truncate text-xs text-muted-foreground">{p.session.pack.name}</p>
      </div>
      <div className="text-right">
        <p className={cn('font-display text-lg uppercase leading-none', tone)}>{p.state === 'PENDING' ? 'Open' : p.state === 'REFUND' ? 'Refund' : p.state === 'WON' ? 'Won' : 'Lost'}</p>
        {p.state !== 'PENDING' && p.state !== 'LOST' && (
          <p className="mt-1 text-xs tabular-nums text-muted-foreground">
            {usd(p.payout, true)}
            {p.bet.claimed ? ' · claimed' : ''}
          </p>
        )}
      </div>
    </Link>
  );
}

/** What needs the owner: payouts to claim, plus own markets that are stuck or waiting on a manual lock/rip. */
function useNeeds(wallet: string) {
  const { sessions, bets } = useHitz();
  return useMemo(() => {
    const positions = buildPositions(bets, sessions);
    const claimable = positions.filter(isClaimable);
    const attention = sessions.filter(
      (s) => s.ripper.address === wallet && (s.stale || s.auto?.step === 'failed' || (s.isMine && (s.status === 'OPEN' || s.status === 'LOCKED' || s.status === 'RIPPING'))),
    );
    return {
      positions,
      claimable,
      attention,
      claimTotal: claimable.reduce((t, p) => t + p.payout, 0),
      refundTotal: claimable.filter((p) => p.state === 'REFUND').reduce((t, p) => t + p.payout, 0),
    };
  }, [bets, sessions, wallet]);
}

function NeedsCount({ wallet }: { wallet: string }) {
  const { claimable, attention } = useNeeds(wallet);
  const n = claimable.length + attention.length;
  return n ? <> {n}</> : null;
}

// ───────────────────────── Header, username, actions ─────────────────────────

function ProfileHeader({ wallet }: { wallet: string }) {
  return (
    <section className="hitz-card flex items-center gap-4 p-4">
      <Avatar seed={wallet} size={64} />
      <div className="min-w-0 flex-1">
        <h1 className="truncate font-display text-3xl uppercase leading-none">
          <WalletName address={wallet} chars={5} link={false} />
        </h1>
        <p className="mt-1 truncate font-mono text-xs text-muted-foreground">{shortAddr(wallet, 6)}</p>
        <FollowStats wallet={wallet} className="-mx-2 mt-0.5" />
      </div>
    </section>
  );
}

function UsernameBlock({ wallet }: { wallet: string }) {
  const username = useUsername(wallet);
  const [changing, setChanging] = useState(false);
  if (!username || changing) return <UsernameClaim current={username ?? null} onClaimed={() => setChanging(false)} />;
  return (
    <button type="button" onClick={() => setChanging(true)} className="self-start text-xs font-semibold text-muted-foreground underline underline-offset-4">
      Change username
    </button>
  );
}

function ProfileActions({ wallet, isMe }: { wallet: string; isMe: boolean }) {
  const { toast } = useToast();
  const { save, overlay } = useImageSaver();
  const { following, toggle } = useFollows();
  const { profiles } = useResults();
  const username = useUsername(wallet);
  const display = useDisplayName(wallet);
  const isFollowing = following.has(wallet);
  const link = `${SITE_URL}/u/${username ?? wallet}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast({ title: 'Profile link copied' });
    } catch {
      toast({ title: 'Copy failed — your browser blocked the clipboard', description: `Select and copy the link by hand: ${link}`, variant: 'destructive' });
    }
  };
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'HITZ profile', text: `${display} on HITZ`, url: link });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
      }
    }
    void copy();
  };
  const shareImage = async () => {
    try {
      const profile = profiles?.get(wallet);
      const rips = await loadRipperStats(wallet).catch(() => null);
      const blob = await renderProfileCard({
        name: display,
        record: profile ? `${profile.wins}-${profile.losses}` : '0-0',
        winRate: profile ? `${Math.round(profile.winRate * 100)}%` : '0%',
        profit: profile?.profit ?? 0,
        streak: profile?.streak ?? 0,
        rips: rips && rips.rips > 0 ? `${rips.rips} rips` : undefined,
      });
      // Share sheet with the PNG where supported, else a blob download, else the image full screen.
      await save(blob, 'hitz-profile.png', 'HITZ profile');
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      toast(failureToast('Share card', e instanceof Error ? e.message : String(e), 'Tap Share card to try again.'));
    }
  };
  const onFollow = async () => {
    const res = await toggle(wallet);
    if (!res.ok) toast(failureToast('Follow', res.error, 'Tap Follow to try again.'));
  };

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {overlay}
      {!isMe && (
        <button type="button" onClick={onFollow} className={actionButtonVariants({ tone: isFollowing ? 'ghost' : 'hit', size: 'md', block: true })}>
          {isFollowing ? (
            <>
              <Check className="h-4 w-4" /> Following
            </>
          ) : (
            'Follow'
          )}
        </button>
      )}
      <button type="button" onClick={copy} className={actionButtonVariants({ tone: 'ghost', size: 'md', block: true })}>
        <Link2 className="h-4 w-4" /> Copy link
      </button>
      <button type="button" onClick={share} className={actionButtonVariants({ tone: 'ghost', size: 'md', block: true })}>
        <Share2 className="h-4 w-4" /> Share
      </button>
      <button type="button" onClick={() => void shareImage()} className={actionButtonVariants({ tone: 'ghost', size: 'md', block: true })}>
        <Download className="h-4 w-4" /> Share card
      </button>
    </div>
  );
}

// ───────────────────────── Sections ─────────────────────────

function NeedsSection({ wallet }: { wallet: string }) {
  const { toast } = useToast();
  const { claimSession, balance } = useHitz();
  const { claimable, attention, claimTotal, refundTotal } = useNeeds(wallet);
  const [claiming, setClaiming] = useState(false);

  const claimAll = async () => {
    setClaiming(true);
    let total = 0;
    let failed: string | null = null;
    for (const id of new Set(claimable.map((p) => p.session.id))) {
      const res = await claimSession(id);
      if (res.ok) total += res.amount;
      else {
        failed = res.error;
        break;
      }
    }
    setClaiming(false);
    toast(
      failed
        ? failureToast('Claim', failed, 'Tap Claim all to continue with the rest. Anything already claimed is safe.')
        : { title: `Claimed ${usd(total, true)}`, description: refundTotal > 0 ? `Includes ${usd(refundTotal, true)} of refunds.` : undefined },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="hitz-card stage-spotlight p-4">
        <p className="kicker">Test USDC · devnet</p>
        <div className="mt-1 font-display text-4xl leading-none tabular-nums">{amount(balance)}</div>
        <FaucetButton block className="mt-3" />
      </section>

      {claimable.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="kicker text-hit">Ready to claim · {claimable.length}</h2>
          <ActionButton tone="hit" size="lg" block disabled={claiming} onClick={() => void claimAll()}>
            {claiming ? 'Claiming…' : `CLAIM ALL ${usd(claimTotal, true)}${refundTotal > 0 ? ` (incl. ${usd(refundTotal, true)} refunds)` : ''}`}
          </ActionButton>
          {claimable.map((p, i) => (
            <PositionLine key={`${p.bet.sessionId}-${p.bet.side}-${i}`} p={p} />
          ))}
        </section>
      )}

      {attention.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="kicker">Your markets that need attention · {attention.length}</h2>
          {attention.map((s) => (
            <MarketRow key={s.id} s={s} />
          ))}
        </section>
      )}

      {claimable.length + attention.length === 0 && (
        <EmptyState title="Nothing needs you" body="No payouts to claim and none of your markets are waiting on you." action={<Link to="/" className={actionButtonVariants({ tone: 'primary', size: 'md' })}>See live markets</Link>} />
      )}
    </div>
  );
}

function MarketsSection({ wallet, isMe }: { wallet: string; isMe: boolean }) {
  const { sessions } = useHitz();
  const markets = useMemo(() => sessions.filter((s) => s.ripper.address === wallet), [sessions, wallet]);
  const groups = useMemo(
    () =>
      [
        ['Live', markets.filter((s) => s.status === 'OPEN' && !s.stale)],
        ['Locked', markets.filter((s) => s.status === 'LOCKED')],
        ['Ripping', markets.filter((s) => s.status === 'RIPPING')],
        ['Settled', markets.filter((s) => s.status === 'SETTLED')],
        ['Expired or stale', markets.filter((s) => s.status === 'VOID' || (s.status === 'OPEN' && s.stale))],
      ] as const,
    [markets],
  );

  if (markets.length === 0) {
    return (
      <EmptyState
        title={isMe ? 'No markets yet' : 'No markets'}
        body={isMe ? 'Go live with a pack and your markets show up here, from live to settled with the pulled card.' : 'This wallet has not gone live yet.'}
        action={isMe ? <Link to="/ripper" className={actionButtonVariants({ tone: 'primary', size: 'md' })}>Go live</Link> : <Link to="/" className={actionButtonVariants({ tone: 'ghost', size: 'md' })}>Browse live markets</Link>}
      />
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {groups.map(([title, list]) =>
        list.length ? (
          <section key={title} className="flex flex-col gap-2">
            <h2 className="kicker">
              {title} · {list.length}
            </h2>
            {list.map((s) => (
              <MarketRow key={s.id} s={s} />
            ))}
          </section>
        ) : null,
      )}
    </div>
  );
}

type BetTab = 'open' | 'won' | 'lost' | 'refunded';

function BetsSection({ wallet, isMe }: { wallet: string; isMe: boolean }) {
  const { rows } = useResults();
  const { positions } = useNeeds(wallet);
  const [betTab, setBetTab] = useState<BetTab>('open');
  const lists: Record<BetTab, Position[]> = {
    open: positions.filter((p) => p.state === 'PENDING'),
    won: positions.filter((p) => p.state === 'WON'),
    lost: positions.filter((p) => p.state === 'LOST'),
    refunded: positions.filter((p) => p.state === 'REFUND'),
  };
  const recorded = useMemo(() => rows.filter((r) => r.wallet === wallet && !r.excluded).slice(0, 30), [rows, wallet]);

  // Other wallets: open bets are private to their owner, so only settled calls are shown.
  if (!isMe) {
    return recorded.length === 0 ? (
      <EmptyState title="No settled bets" body="Open bets are private to their owner. Settled calls from this wallet appear here." action={<Link to="/" className={actionButtonVariants({ tone: 'ghost', size: 'md' })}>See live markets</Link>} />
    ) : (
      <div className="flex flex-col gap-2">
        {recorded.map((r) => (
          <Link key={`${r.session_id}-${r.side}`} to={`/market/${r.session_id}`} className="hitz-card flex items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-lg uppercase leading-none">
                {r.side} · {usd(r.amount, true)}
              </p>
              <p className="mt-1 truncate text-xs text-muted-foreground">
                {r.pack_label ?? 'Pack'}
                {r.card_name ? ` · ${r.card_name}` : ''}
              </p>
            </div>
            <p className={cn('font-display text-lg uppercase', r.outcome === 'WON' ? 'text-hit' : r.outcome === 'LOST' ? 'text-brick' : 'text-muted-foreground')}>
              {r.outcome === 'REFUND' ? 'Refunded' : r.outcome === 'WON' ? `+${usd(r.profit, true)}` : `-${usd(r.amount, true)}`}
            </p>
          </Link>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <Tabs value={betTab} onChange={setBetTab} items={[['open', `Open ${lists.open.length}`], ['won', `Won ${lists.won.length}`], ['lost', `Lost ${lists.lost.length}`], ['refunded', `Refunded ${lists.refunded.length}`]] as const} />
      {lists[betTab].length === 0 ? (
        <EmptyState title="Nothing here" body={betTab === 'open' ? 'No open bets. Pick a live market and call it.' : 'Nothing in this list yet.'} action={<Link to="/" className={actionButtonVariants({ tone: 'primary', size: 'md' })}>See live markets</Link>} />
      ) : (
        lists[betTab].map((p, i) => <PositionLine key={`${p.bet.sessionId}-${p.bet.side}-${i}`} p={p} />)
      )}
    </div>
  );
}

function StatsSection({ wallet }: { wallet: string }) {
  const { profiles, loading, error, reload } = useResults();
  const [ripper, setRipper] = useState<RipperStats | null>(null);
  const [ripperFailed, setRipperFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setRipperFailed(false);
    loadRipperStats(wallet)
      .then((s) => live && setRipper(s))
      .catch(() => live && setRipperFailed(true));
    return () => {
      live = false;
    };
  }, [wallet, attempt]);

  const profile = profiles?.get(wallet);
  const earned = new Set(profile?.badges ?? []);
  const profit = Number(profile?.profit) || 0;

  if (error) {
    return (
      <div role="alert" className="hitz-card flex flex-col items-start gap-3 p-5">
        <p className="text-sm text-muted-foreground">Couldn&apos;t load these stats. {error}</p>
        <button type="button" onClick={() => reload(true)} className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}>
          Retry
        </button>
      </div>
    );
  }
  if (loading && !profiles) return <Bone className="h-40 rounded-[20px]" />;

  return (
    <div className="flex flex-col gap-5">
      <dl className="grid grid-cols-2 gap-3">
        <Stat label="Record (W-L)">{profile ? `${profile.wins}-${profile.losses}` : '0-0'}</Stat>
        <Stat label="Win rate">{profile ? `${Math.round((Number(profile.winRate) || 0) * 100)}%` : '0%'}</Stat>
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
        <Stat label="Markets won">{profile?.marketsWon ?? 0}</Stat>
        <Stat label="Markets lost">{profile?.marketsLost ?? 0}</Stat>
      </dl>
      <p className="text-xs text-muted-foreground">Record counts each side of a market on its own. Refunds and bets on your own auto-rip markets never count toward wins, losses or profit.</p>

      {ripperFailed ? (
        <div role="alert" className="hitz-card flex items-center justify-between gap-3 p-4">
          <p className="text-sm text-muted-foreground">Couldn&apos;t load ripper stats.</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}>
            Retry
          </button>
        </div>
      ) : (
        ripper &&
        ripper.rips > 0 && (
          <section>
            <h2 className="kicker mb-3">As a ripper</h2>
            <dl className="grid grid-cols-3 gap-3">
              <Stat label="Rips hosted">{ripper.rips}</Stat>
              <Stat label="Pulled value">{usd(ripper.pulledValue)}</Stat>
              <Stat label="Hit rate">{Math.round((ripper.hits / ripper.rips) * 100)}%</Stat>
            </dl>
          </section>
        )
      )}

      <section>
        <h2 className="kicker mb-3">Badges</h2>
        <div className="flex flex-wrap gap-2">
          {ALL_BADGES.map((b) => (
            <BadgePin key={b} badge={b} locked={!earned.has(b)} />
          ))}
        </div>
      </section>

      <section>
        <h2 className="kicker mb-3">Best hit</h2>
        {profile?.biggest ? (
          <Link to={`/market/${profile.biggest.session_id}`} className="hitz-card holo flex items-center gap-4 overflow-hidden p-4">
            {profile.biggest.card_image ? <img src={profile.biggest.card_image} alt={profile.biggest.card_name ?? 'Card'} width={60} height={96} loading="lazy" decoding="async" className="h-24 w-[60px] shrink-0 rounded-md object-contain" /> : null}
            <div className="min-w-0">
              <p className="truncate font-display text-xl uppercase leading-none">{profile.biggest.card_name ?? 'Pulled card'}</p>
              <p className="mt-1 text-xs text-muted-foreground">{profile.biggest.pack_label ?? 'Pack'}</p>
              <p className="mt-2 font-display text-2xl leading-none tabular-nums text-hit">+{usd(profile.biggest.profit, true)}</p>
            </div>
          </Link>
        ) : (
          <EmptyState title="No winning call yet" body="The biggest winning call shows up here." action={<Link to="/" className={actionButtonVariants({ tone: 'primary', size: 'md' })}>Make a call</Link>} />
        )}
      </section>
    </div>
  );
}

// ───────────────────────── Page ─────────────────────────

type Section = 'needs' | 'markets' | 'bets' | 'stats';

function ProfileTabs({ wallet, isMe }: { wallet: string; isMe: boolean }) {
  // Own profile opens on "Needs you"; other wallets open on Markets.
  const [picked, setPicked] = useState<Section | null>(null);
  const section: Section = picked ?? (isMe ? 'needs' : 'markets');
  const retry = () => void loadResults(true).catch(() => undefined);

  const items: readonly (readonly [Section, ReactNode])[] = isMe
    ? [
        [
          'needs',
          <>
            Needs you
            <SafeSection label="count" silent>
              <NeedsCount wallet={wallet} />
            </SafeSection>
          </>,
        ],
        ['markets', 'Markets'],
        ['bets', 'My bets'],
        ['stats', 'Stats'],
      ]
    : [
        ['markets', 'Markets'],
        ['bets', 'Bets'],
        ['stats', 'Stats'],
      ];

  return (
    <>
      <Tabs value={section} onChange={setPicked} items={items} />
      {/* key: switching tabs gives each section a fresh boundary, so one failure never carries over */}
      <SafeSection key={section} label={section === 'needs' ? 'what needs you' : section === 'markets' ? 'markets' : section === 'bets' ? 'bets' : 'stats'} onRetry={retry}>
        {section === 'needs' && isMe && <NeedsSection wallet={wallet} />}
        {section === 'markets' && <MarketsSection wallet={wallet} isMe={isMe} />}
        {section === 'bets' && <BetsSection wallet={wallet} isMe={isMe} />}
        {section === 'stats' && <StatsSection wallet={wallet} />}
      </SafeSection>
    </>
  );
}

/** /u/[username | wallet | .sol | me]. Other people's profiles load without a connected wallet. */
const Profile = () => {
  const { handle: rawHandle = '' } = useParams();
  // /u/@name works too.
  const handle = rawHandle.replace(/^@/, '');
  const { publicKey, connecting } = useWallet();
  const { requireWallet } = useHitzWallet();
  const me = publicKey?.toBase58();
  const wantsMe = handle.toLowerCase() === 'me';
  const target = wantsMe ? (me ?? '') : handle;

  // undefined = resolving, null = could not resolve
  const [wallet, setWallet] = useState<string | null | undefined>(safeIsWallet(target) ? target : undefined);
  useEffect(() => {
    if (wantsMe && !target) {
      setWallet(null);
      return;
    }
    if (safeIsWallet(target)) {
      setWallet(target);
      return;
    }
    let live = true;
    setWallet(undefined);
    void (async () => {
      try {
        const byName = await resolveUsername(target);
        if (!live) return;
        if (byName) return setWallet(byName);
        const byDomain = await resolveDomain(target.replace(/\.sol$/i, ''));
        if (live) setWallet(byDomain);
      } catch {
        if (live) setWallet(null);
      }
    })();
    return () => {
      live = false;
    };
  }, [target, wantsMe]);

  // /u/me while the wallet is still auto-connecting: wait, don't flash the connect prompt.
  if (wallet === undefined || (wantsMe && !me && connecting)) {
    return (
      <div role="status" aria-label="Loading profile" className="flex flex-col gap-4">
        <Bone className="h-24 rounded-[20px]" />
        <Bone className="h-12" />
        <Bone className="h-40 rounded-[20px]" />
      </div>
    );
  }
  if (wallet === null) {
    return wantsMe ? (
      <EmptyState title="Connect your wallet" body="Your own profile, markets and bets live under your wallet. Connect it to see them. Other people's profiles open without connecting." action={<div className="flex flex-wrap gap-2"><button type="button" onClick={() => requireWallet(() => undefined)} className={actionButtonVariants({ tone: 'hit', size: 'md' })}>Connect Solflare</button><Link to="/" className={actionButtonVariants({ tone: 'ghost', size: 'md' })}>Go to Live</Link></div>} />
    ) : (
      <EmptyState title="Profile not found" body={`We couldn't find "${handle}". Check the username, .sol name or paste the wallet address.`} action={<Link to="/" className={actionButtonVariants({ tone: 'ghost', size: 'md' })}>Open Live</Link>} />
    );
  }

  const isMe = wallet === me;
  return (
    <div key={wallet} className="flex flex-col gap-5">
      <SafeSection label="the profile header">
        <ProfileHeader wallet={wallet} />
      </SafeSection>
      {isMe && (
        <SafeSection label="the username form">
          <UsernameBlock wallet={wallet} />
        </SafeSection>
      )}
      <SafeSection label="the share buttons">
        <ProfileActions wallet={wallet} isMe={isMe} />
      </SafeSection>
      <ProfileTabs wallet={wallet} isMe={isMe} />
    </div>
  );
};

export default Profile;
