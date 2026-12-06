import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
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
import PersonalResult from '@/components/PersonalResult';
import RipperPanel from '@/components/RipperPanel';
import ResultFlash, { type FlashTone } from '@/components/ResultFlash';
import WalletName from '@/components/WalletName';
import { FloatingReactions, ReactionBar, Watching } from '@/components/Reactions';
import { useMarketChannel } from '@/hooks/useMarketChannel';
import type { BetEvent } from '@/lib/types';
import YourBetsRow from '@/components/YourBetsRow';
import { useHitz } from '@/hooks/useHitz';
import { useHitzWallet } from '@/hooks/useHitzWallet';
import { useToast } from '@/hooks/use-toast';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { HITZ_CONFIG } from '@/lib/config';
import { amount, usd } from '@/lib/format';
import { buildPositions, summarize } from '@/lib/positions';
import { estimatePayout, marketOf } from '@/lib/parimutuel';
import OddsLine from '@/components/OddsLine';
import type { Pools, Side } from '@/lib/types';

/** Reveal choreography (ms after SETTLED lands). */
const FLIP_AT = 350;
const FLASH_AT = 1900;

const LiveMarket = () => {
  const { id } = useParams();
  const { sessions, bets, balance, placeBet } = useHitz();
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
  const [tail, setTail] = useState<{ side: Side; amount: number } | null>(null);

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
        status === 'SETTLED' ? (watchedLive ? FLASH_AT : FLIP_AT + 900) : 200,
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
  const canBet = isOpen && !isRipper && !stale;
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
          const label = side === 'YES' || side === 'NO' ? `CHASE ${side}` : side;
          toast({ title: `${label} · ${amount(amt)} USDC`, description: 'Bet confirmed onchain. Your pick is highlighted and listed in My Bets.' });
        } else {
          toast({ title: 'Bet failed', description: res.error, variant: 'destructive' });
        }
      });
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <BackLink to="/" label="Live" />
        <div className="flex items-center gap-3">
          <Watching count={watching} />
          <MarketStatusPill status={session.status} stale={session.stale} />
        </div>
      </div>

      <header className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-muted-foreground">
            <Link to={`/u/${session.ripper.address}`} className="hover:text-foreground">
              <WalletName address={session.ripper.address} />
            </Link>
          </p>
          <h1 className="mt-1 line-clamp-2 break-words text-balance font-display text-3xl uppercase leading-[1.05] sm:text-5xl">{session.pack.name}</h1>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-display text-4xl leading-none tabular-nums sm:text-5xl">{usd(session.pack.price)}</div>
          <div className="mt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Pack price</div>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
        {/* Left: stage + result */}
        <div className="flex flex-col gap-4 lg:sticky lg:top-20">
          <MarketStage session={session} revealed={revealed} />
          <ReactionBar onSend={send} className="justify-center" />
          {final && !isRipper && <PersonalResult session={session} ready={payoutReady} />}
          <YourBetsRow session={session} className="hidden lg:block" />
        </div>

        {/* Right: betting */}
        <div className="flex flex-col gap-4">
          {isRipper && <RipperPanel session={session} />}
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
