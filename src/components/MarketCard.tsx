import { Lock } from 'lucide-react';
import BetButton from './BetButton';
import OddsBar from './OddsBar';
import ResultTag from './ResultTag';
import SideChip from './SideChip';
import SlabHeader from './SlabHeader';
import { usd } from '@/lib/format';
import OddsLine from './OddsLine';
import { emptySide, estimatePayout, isMarketRefunded, marketSides, marketTotal, refundWhy, winningSide } from '@/lib/parimutuel';
import type { MarketKind, Pools, RipSession, Side } from '@/lib/types';
import { cn } from '@/lib/utils';

interface Props {
  session: RipSession;
  market: MarketKind;
  /** Selected stake, drives the implied payout under each button. */
  stake: number;
  myStakes: Pools;
  canBet: boolean;
  onBet: (side: Side) => void;
}

/** One parimutuel market: title, live pool split, two one-tap bet buttons. */
export default function MarketCard({ session, market, stake, myStakes, canBet, onBet }: Props) {
  const [pos, neg] = marketSides(market);
  const win = winningSide(session, market);
  const refunded = isMarketRefunded(session, market);
  const isChase = market === 'CHASE';
  const total = marketTotal(session.pools, market);

  // Locked or ripping: the program rejects bets, so the buttons are replaced rather than greyed out.
  const closed = session.status === 'LOCKED' || session.status === 'RIPPING';
  const expired = session.status === 'VOID';
  const settled = session.status === 'SETTLED';
  const stale = !!session.stale && session.status === 'OPEN';
  // One side has bets, the other has none: the program refunds everyone, so say so at lock instead of at settlement.
  const empty = emptySide(session.pools, market);
  const title = closed
    ? empty
      ? 'REFUND — one-sided'
      : 'Betting closed'
    : expired
      ? 'Expired · Refunded'
      : settled
        ? refunded || !win
          ? `Refunded — ${refundWhy(session, market)}.`
          : `Closed · ${win} won`
        : 'Stale · Not locked';
  const longTitle = title.length > 22;
  const mine = [pos, neg].filter((s) => myStakes[s] > 0);

  const resultFor = (side: Side) => (refunded || !win ? 'none' : win === side ? 'won' : 'lost');

  return (
    <section className={cn('hitz-card overflow-hidden', isChase && 'chase-card')}>
      <SlabHeader session={session} />
      <div className="p-4">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          {isChase ? (
            <h2 className="font-display text-[28px] uppercase leading-none text-chase text-glow-chase">
              CHASE ≥ {+session.chaseMultiple.toFixed(1)}X · {usd(session.chaseThreshold)}
            </h2>
          ) : (
            <h2 className="font-display text-[28px] uppercase leading-none">
              <span className="text-hit">Hit</span> <span className="text-muted-foreground">vs</span>{' '}
              <span className="text-brick">Brick</span>
            </h2>
          )}
          <p className="mt-1.5 text-xs text-muted-foreground">
            {isChase
              ? `YES if the pull is worth ${usd(session.chaseThreshold)} (${+session.chaseMultiple.toFixed(1)}x the pack) or more`
              : `HIT if the pull is worth more than the ${usd(session.pack.price)} pack`}
          </p>
        </div>
        <div className="shrink-0 text-right">
          {win && !refunded && (
            <ResultTag
              kind={win === 'HIT' ? 'hit' : win === 'YES' ? 'chase' : 'brick'}
              holo={win === 'HIT' || win === 'YES'}
              size="sm"
              className="mb-1.5"
            >
              {win}
            </ResultTag>
          )}
          <div className="text-xl font-semibold leading-none tabular-nums">{usd(total)}</div>
          <div className="mt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Pool · Test USDC (bets)</div>
        </div>
      </header>

      <OddsBar left={session.pools[pos]} right={session.pools[neg]} tone={isChase ? 'chase' : 'hit'} leftLabel={pos} rightLabel={neg} />

      {closed || expired || settled || stale ? (
        <div role="status" className="mt-4 flex flex-col items-center gap-2 rounded-[20px] border-2 border-foreground/15 bg-surface-sunken px-4 py-5 text-center">
          {closed && <Lock className="h-5 w-5 text-muted-foreground" strokeWidth={2.5} />}
          <p className={cn('font-display uppercase text-balance', longTitle ? 'text-2xl leading-tight' : 'text-3xl leading-none')}>{title}</p>
          {closed && empty && (
            <p className="max-w-[34ch] text-xs text-muted-foreground">Nobody took {empty}, so every bet in this market is refunded in full when the rip settles.</p>
          )}
          {expired && <p className="max-w-[34ch] text-xs text-muted-foreground">{session.voidReason}</p>}
          {stale && <p className="max-w-[34ch] text-xs text-muted-foreground">The ripper never locked this market, so new bets are off. Bets already placed come back only if the ripper locks it later.</p>}
          {!expired && !(settled && refunded) && <OddsLine pools={session.pools} market={market} open={false} stake={stake} className="text-xs font-semibold" />}
          {mine.length > 0 ? (
            <div className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-sm">
              <span className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">Your position</span>
              {mine.map((s) => (
                <span key={s} className="inline-flex items-center gap-1.5">
                  <SideChip side={s} />
                  <b className="font-semibold tabular-nums">{usd(myStakes[s], myStakes[s] % 1 !== 0)}</b>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">{closed || stale ? 'You have no position in this market.' : 'You had no position in this market.'}</p>
          )}
        </div>
      ) : (
        <>
        {empty && (
          <div role="status" className="mt-4 rounded-2xl border border-chase/40 bg-chase/[0.08] px-3 py-2.5 text-xs font-semibold leading-snug text-chase">
            Needs a {empty} bet to pay out — if no one takes the other side, everyone is refunded.
          </div>
        )}
        <div className="mt-4 grid grid-cols-2 gap-3">
          {[pos, neg].map((side) => (
            <BetButton
              key={side}
              side={side}
              stake={stake}
              multiple={estimatePayout(session.pools, side, stake).multiple}
              myStake={myStakes[side]}
              interactive={canBet && stake > 0}
              result={resultFor(side)}
              needed={side === empty}
              onClick={() => onBet(side)}
            />
          ))}
        </div>
        </>
      )}

      {!(closed || expired || settled || stale) && (
        <p className="mt-2 text-center text-[11px] text-muted-foreground">
          {total <= 0 ? 'First bet · Sets the odds. ' : ''}Odds move until lock
        </p>
      )}

      {refunded && session.status === 'SETTLED' && (
        <p className="mt-3 rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
          One side had no bets, so everyone gets a full refund.
        </p>
      )}
      </div>
    </section>
  );
}
