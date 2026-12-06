import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import AmountChips from '@/components/AmountChips';
import BackLink from '@/components/BackLink';
import BetFeed from '@/components/BetFeed';
import ChainProof from '@/components/ChainProof';
import EmptyState from '@/components/EmptyState';
import DevnetNote from '@/components/DevnetNote';
import FaucetButton from '@/components/FaucetButton';
import MarketCard from '@/components/MarketCard';
import MarketStage from '@/components/MarketStage';
import MarketStatusPill from '@/components/MarketStatusPill';
import { MarketSkeleton } from '@/components/RouteFallback';
import PersonalResult from '@/components/PersonalResult';
import RipperPanel from '@/components/RipperPanel';
import ShareMenu from '@/components/ShareMenu';
import StreamPanel, { type StreamPanelHandle } from '@/components/StreamPanel';
import AutoRipPanel from '@/components/AutoRipPanel';
import { Play } from 'lucide-react';
import { useIsCreator } from '@/hooks/useIsCreator';
import { useStream } from '@/lib/streams';
import ResultFlash, { type FlashTone } from '@/components/ResultFlash';
import WalletName from '@/components/WalletName';
import PackStatLine from '@/components/PackStats';
import { FloatingReactions, ReactionBar, ReactionSummary, Watching } from '@/components/Reactions';
import { useMarketReactions } from '@/hooks/useMarketReactions';
import { useMarketChannel } from '@/hooks/useMarketChannel';
import type { BetEvent } from '@/lib/types';
import YourBetsRow from '@/components/YourBetsRow';
import { useHitz } from '@/hooks/useHitz';
import { useHitzWallet } from '@/hooks/useHitzWallet';
import { useToast } from '@/hooks/use-toast';
import { failureToast } from '@/lib/failure';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { HITZ_CONFIG } from '@/lib/config';
import { amount, usd } from '@/lib/format';
import { playBet, playTick } from '@/lib/sound';
import { buildPositions, summarize } from '@/lib/positions';
import { estimatePayout, marketOf } from '@/lib/parimutuel';
import OddsLine from '@/components/OddsLine';
import type { Pools, Side } from '@/lib/types';

/** Reveal choreography (ms after SETTLED lands). */
const FLIP_AT = 350;
// Personal result appears after the value count-up (to ~2s) and the HIT/BRICK banner slam (2.1s).
const FLASH_AT = 3200;

/** Compact red "Watch" button in the page's top row, shown only when the market has a stream link. */
function WatchStreamButton({ id, onWatch }: { id: string; onWatch: () => void }) {
  const stream = useStream(id);
  if (!stream) return null;
  return (
    <button type="button" onClick={onWatch} className={`${actionButtonVariants({ tone: 'brick', size: 'sm' })} !h-11 !px-3 !text-sm`}>
      <Play className="h-3.5 w-3.5" /> Watch
    </button>
  );
}

const LiveMarket = () => {
  const { id } = useParams();
  const [search] = useSearchParams();
  const { sessions, bets, balance, placeBet, ready, loadError, refresh } = useHitz();
  const { connected } = useWallet();
  const { requireWallet } = useHitzWallet();
  const { toast } = useToast();
  const session = sessions.find((s) => s.id === id);

  const [stake, setStake] = useState<number>(HITZ_CONFIG.defaultBet);
  const [revealed, setRevealed] = useState(false);
  const [flash, setFlash] = useState(false);
  const [payoutReady, setPayoutReady] = useState(false);
  const prevStatus = useRef(session?.status);
  const { watching, floats, send, done } = useMarketChannel(id);
  // Persistent, per-wallet reactions with live counts (the channel above only animates the floating icons).
  const { counts: rxCounts, mine: rxMine, react } = useMarketReactions(id);
  const [tail, setTail] = useState<{ side: Side; amount: number } | null>(null);
  // Manual markets: the onchain ripper. Auto-rip markets: the human creator (the onchain ripper is the HITZ auto-ripper).
  const isCreator = useIsCreator(session);
  const streamRef = useRef<StreamPanelHandle>(null);

  const myBets = useMemo(() => bets.filter((b) => b.sessionId === id), [bets, id]);
  const myStakes = useMemo<Pools>(() => {
    const acc: Pools = { HIT: 0, BRICK: 0, YES: 0, NO: 0 };
    myBets.forEach((b) => (acc[b.side] += b.amount));
    return acc;
  }, [myBets]);

  const status = session?.status;
  const hasBets = myBets.length > 0;

  // Reveal: flip → stamp → (flash if you had a bet and watched it land) → payout count-up → CLAIM.
  useEffect(() => {
    const prev = prevStatus.current;
    prevStatus.current = status;
    const final = status === 'SETTLED' || status === 'VOID';
    if (!final) {
      setRevealed(false);
      setPayoutReady(false);
      return;
    }
    const watchedLive = !!prev && prev !== status;
    const timers = [
      setTimeout(() => setRevealed(true), status === 'SETTLED' ? FLIP_AT : 0),
      setTimeout(
        () => (watchedLive && hasBets ? setFlash(true) : setPayoutReady(true)),
        status === 'SETTLED' ? FLASH_AT : 200,
      ),
    ];
    return () => timers.forEach(clearTimeout);
    // hasBets intentionally excluded: only the status transition should restart the sequence.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const closeFlash = useCallback(() => {
    setFlash(false);
    setPayoutReady(true);
  }, []);

  // A direct link loads before the first chain snapshot arrives: show the skeleton, never "not found".
  if (!session && !ready && !loadError) return <MarketSkeleton />;
  if (!session && !ready) {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-4">
        <BackLink to="/" label="Live" />
        <EmptyState
          title="Couldn't load this market"
          body="Check your connection and try again."
          action={
            <button type="button" onClick={() => void refresh()} className={actionButtonVariants({ tone: 'hit', size: 'md' })}>
              Retry
            </button>
          }
        />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-4">
        <BackLink to="/" label="Live" />
        <EmptyState
          title="Rip not found"
          body="This market ended a while ago or never existed."
          action={
            <Link to="/" className={actionButtonVariants({ tone: 'hit', size: 'md' })}>
              Browse live rips
            </Link>
          }
        />
      </div>
    );
  }

  // The program accepts bets until the ripper locks; the timer is only a countdown.
  // The ripper can't bet on their own market.
  const isOpen = session.status === 'OPEN';
  const isRipper = session.isMine;
  const stale = !!session.stale;
  const canBet = isOpen && !isRipper && !stale && !session.betBlocked;
  const final = session.status === 'SETTLED' || session.status === 'VOID';
  const needsFunds = connected && canBet && balance < stake;

  const positions = buildPositions(myBets, [session]);
  const { staked, payout } = summarize(positions);
  const tone: FlashTone =
    positions.length && positions.every((p) => p.state === 'REFUND') ? 'refund' : payout > staked ? 'win' : 'loss';

  const onTail = (e: BetEvent) => {
    setStake(e.amount);
    setTail({ side: e.side, amount: e.amount });
  };

  const onBet = (side: Side, amt: number = stake) => {
    requireWallet(() => {
      void placeBet(session.id, side, amt).then((res) => {
        if (res.ok) {
          playBet();
          const label = side === 'YES' || side === 'NO' ? `CHASE ${side}` : side;
          toast({ title: `${label} · ${amount(amt)} USDC`, description: 'Bet confirmed onchain. Your pick is highlighted and listed in My Bets.' });
        } else {
          toast(failureToast('Bet', res.error, `Nothing was spent. Tap ${side === 'YES' || side === 'NO' ? `CHASE ${side}` : side} to try again.`));
        }
      });
    });
  };

  // Arriving straight from GO LIVE (?new=1): the success screen, with sharing front and centre.
  const justWentLive = isCreator && isOpen && search.get('new') === '1';

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      {justWentLive && (
        <section className="hitz-card flex flex-col gap-3 border-hit/50 p-4 shadow-glow-hit">
          <div>
            <p className="font-display text-2xl uppercase leading-none text-hit">You&apos;re live</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Share the link so people can bet before it locks. Streaming? Open Share and use the For streamers section: overlay link for OBS, chat message and QR code.
            </p>
          </div>
          <ShareMenu session={session} tone="hit" label="Share this market" className="w-full" />
        </section>
      )}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <BackLink to="/" label="Live" />
        <div className="flex flex-wrap items-center gap-2">
          <Watching count={watching} />
          <MarketStatusPill status={session.status} stale={session.stale} />
          <WatchStreamButton id={session.id} onWatch={() => streamRef.current?.watch()} />
          <ShareMenu session={session} className="!h-11 !px-3" />
        </div>
      </div>

      <header className="flex min-w-0 scroll-mt-32 flex-col gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-muted-foreground">
            <Link to={`/u/${session.ripper.address}`} className="hover:text-foreground">
              <WalletName address={session.ripper.address} />
            </Link>
          </p>
          <h1 className="mt-1 line-clamp-2 scroll-mt-32 break-words text-balance font-display text-3xl uppercase leading-[1.05] sm:text-5xl">{session.pack.name}</h1>
          <PackStatLine packId={session.pack.id} packName={session.pack.name} packPrice={session.pack.price} refreshOn={session.status} className="mt-1" />
        </div>
        <div className="flex items-baseline gap-2">
          <span className="font-display text-3xl leading-none tabular-nums sm:text-4xl">{usd(session.pack.price)}</span>
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Pack price</span>
        </div>
      </header>

      {/* The single mobile column must be minmax(0,1fr): a bare grid column grows to its widest child and pushes everything off-screen. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
        {/* Left: stage + result */}
        <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-32">
          <MarketStage session={session} revealed={revealed} />
          <ReactionBar
            onSend={(k) =>
              react(k, () => {
                send(k);
                playTick(false);
              })
            }
            counts={rxCounts}
            mine={rxMine}
            className="flex-wrap justify-center"
          />
          {/* Stream sits with the pack and timer. In the single phone column this is still directly above the bet buttons. */}
          <StreamPanel ref={streamRef} session={session} />
          {session.status === 'SETTLED' && revealed && <ReactionSummary sessionId={session.id} counts={rxCounts} className="justify-center" />}
          {final && !isRipper && <PersonalResult session={session} ready={payoutReady} />}
          <YourBetsRow session={session} className="hidden lg:block" />
        </div>

        {/* Right: betting */}
        <div className="flex min-w-0 flex-col gap-4">
          {isRipper && <RipperPanel session={session} />}
          <AutoRipPanel session={session} />
          {/* Creator-only, always in the same spot: overlay link, chat message and QR for the stream. */}
          {isCreator && !final && <ShareMenu session={session} streamerFirst label="Stream tools: overlay link, chat message, QR" className="w-full" />}
          {canBet && tail && (
            <section className="hitz-card flex items-center justify-between gap-3 p-4">
              <p className="min-w-0 text-sm">
                Tail <b className="font-display tracking-wide">{tail.side === 'YES' || tail.side === 'NO' ? `CHASE ${tail.side}` : tail.side}</b>{' '}
                <span className="tabular-nums">{amount(tail.amount)} USDC</span>
                <span className="block text-xs text-muted-foreground">Confirm in Solflare to place it.</span>
                {estimatePayout(session.pools, tail.side, tail.amount).empty ? (
                  <OddsLine pools={session.pools} market={marketOf(tail.side)} open stake={tail.amount} className="mt-1 block text-xs" />
                ) : (
                  <span className="mt-1 block text-xs font-semibold tabular-nums">
                    Est. pays {amount(estimatePayout(session.pools, tail.side, tail.amount).payout)} USDC · {estimatePayout(session.pools, tail.side, tail.amount).multiple.toFixed(2)}x · Odds move until lock
                  </span>
                )}
              </p>
              <div className="flex shrink-0 gap-2">
                <button type="button" onClick={() => setTail(null)} className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}>
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onBet(tail.side, tail.amount);
                    setTail(null);
                  }}
                  className={actionButtonVariants({ tone: 'hit', size: 'sm' })}
                >
                  Confirm
                </button>
              </div>
            </section>
          )}
          {canBet && (
            <section className="hitz-card flex flex-col gap-3 p-4">
              <AmountChips value={stake} onChange={setStake} balance={balance} showBalance={connected} />
              {needsFunds && (
                <div className="flex flex-col gap-2 rounded-2xl border border-chase/30 bg-chase/[0.06] p-3">
                  <p className="text-xs text-chase">Not enough test USDC for this bet.</p>
                  <FaucetButton block />
                </div>
              )}
              {!connected && (
                <p className="text-xs text-muted-foreground">Tapping a side asks you to connect Solflare first.</p>
              )}
              {connected && <DevnetNote className="text-left" />}
            </section>
          )}

          <MarketCard session={session} market="HIT_BRICK" stake={stake} myStakes={myStakes} canBet={canBet} onBet={onBet} />
          <MarketCard session={session} market="CHASE" stake={stake} myStakes={myStakes} canBet={canBet} onBet={onBet} />

          <YourBetsRow session={session} className="lg:hidden" />
          <BetFeed events={session.feed} onTail={canBet ? onTail : undefined} />

          {final && (
            <Link to={`/market/${session.id}/result`} className={actionButtonVariants({ tone: 'ghost', size: 'lg', block: true })}>
              View receipt
            </Link>
          )}
          <ChainProof session={session} />
        </div>
      </div>

      <FloatingReactions floats={floats} onDone={done} />
      <ResultFlash open={flash} onClose={closeFlash} tone={tone} staked={staked} payout={payout} />
    </div>
  );
};

export default LiveMarket;
