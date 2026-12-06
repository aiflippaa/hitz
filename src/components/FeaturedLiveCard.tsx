import { Link } from 'react-router-dom';
import CountdownRing from './CountdownRing';
import LiveBadge from './LiveBadge';
import MarketStatusPill from './MarketStatusPill';
import OddsBar from './OddsBar';
import OddsLine from './OddsLine';
import OneSidedNote from './OneSidedNote';
import { HITZ_CONFIG } from '@/lib/config';
import PackArt from './PackArt';
import SlabHeader from './SlabHeader';
import WalletName from './WalletName';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { useCountdown } from '@/hooks/useNow';
import { fitFont, fmtClock, fmtDuration, lockLabel, sessionDurationSecs } from '@/lib/clock';
import StreamLiveBadge from './StreamLiveBadge';
import { useLiveWin } from '@/hooks/useLiveWin';
import { usd } from '@/lib/format';
import { countdownTone, TONE_TEXT } from '@/lib/tones';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

/** The one large live market shown right under the pack marquee. */
export default function FeaturedLiveCard({ session }: { session: RipSession }) {
  const { secs, progress } = useCountdown(session.openedAt, session.closesAt);
  const open = session.status === 'OPEN' && secs > 0;
  // Timer over, ripper hasn't locked: bets are still accepted.
  const waiting = session.status === 'OPEN' && secs <= 0;
  const live = useLiveWin(session);
  const tone = countdownTone(secs, open);
  const total = session.pools.HIT + session.pools.BRICK + session.pools.YES + session.pools.NO;

  return (
    <Link to={`/market/${session.id}`} className="hitz-card block overflow-hidden transition-colors duration-200 ease-hitz hover:border-hit/50 active:scale-[0.995]">
      <SlabHeader session={session} />
      <div className="flex flex-col gap-4 p-4">
        <div className="flex items-center gap-4">
          <PackArt pack={session.pack} size="md" />
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex items-center gap-1.5">
            {open || waiting ? <LiveBadge /> : <MarketStatusPill status={session.status} />}
            <StreamLiveBadge id={session.status === 'SETTLED' || session.status === 'VOID' ? null : session.id} />
          </div>
            <p className="truncate text-sm font-semibold text-muted-foreground">
              <WalletName address={session.ripper.address} />
            </p>
            <h3 className="line-clamp-2 break-words text-balance font-display text-2xl uppercase leading-[1.05]">{session.pack.name}</h3>
            <p className="mt-2 text-xs tabular-nums text-muted-foreground">{session.bettorCount} bettors · {fmtDuration(sessionDurationSecs(session))} market</p>
          </div>
          {open && (
            <CountdownRing progress={progress} tone={tone} thickness={8} className="h-16 w-16 shrink-0">
              <span className={cn('whitespace-nowrap text-center font-semibold leading-none tabular-nums', TONE_TEXT[tone])} style={{ fontSize: fitFont(fmtClock(secs), 18, 46) }}>
                {fmtClock(secs)}
              </span>
            </CountdownRing>
          )}
          {waiting && <span role="status" className="max-w-[7rem] shrink-0 animate-pulse text-right text-[10px] font-bold uppercase leading-tight tracking-[0.1em] text-chase">{lockLabel(session)}</span>}
        </div>

        {live && (
          <div className="flex items-center gap-3 rounded-xl border border-hairline bg-surface-sunken p-3">
            {live.card.image && <img src={live.card.image} alt={live.card.name} width={40} height={64} loading="lazy" decoding="async" className="h-16 w-10 shrink-0 rounded-md object-contain shadow-card" />}
            <div className="min-w-0">
              <p className="truncate font-display text-lg uppercase leading-none">{live.card.name}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {[live.card.grade, live.card.cert && `Cert ${live.card.cert}`].filter(Boolean).join(' · ') || 'Card pulled'}
              </p>
              <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-chase">
                {live.mode === 'test' ? 'TEST RIP — devnet cards · ' : ''}Preview · result confirms onchain
              </p>
            </div>
          </div>
        )}

        {session.status === 'VOID' ? (
          <p role="status" className="rounded-xl bg-surface-sunken px-3 py-3 text-center font-display text-2xl uppercase leading-none text-muted-foreground">
            Expired · Refunded
          </p>
        ) : (
          <div>
            <OneSidedNote session={session} className="mb-2" />
            <OddsBar left={session.pools.HIT} right={session.pools.BRICK} leftLabel="HIT" rightLabel="BRICK" tone="hit" />
            <OddsLine pools={session.pools} market="HIT_BRICK" open={session.status === 'OPEN'} stake={HITZ_CONFIG.defaultBet} className="mt-2 text-[11px]" />
            <div className="mt-2 flex items-baseline justify-between text-xs">
              <span className="text-muted-foreground">Pool · Test USDC (bets)</span>
              <b className="text-lg font-semibold tabular-nums">{usd(total)}</b>
            </div>
          </div>
        )}

        <span className={actionButtonVariants({ tone: 'hit', size: 'lg', block: true })}>{open || waiting ? 'Bet now' : 'Watch'}</span>
      </div>
    </Link>
  );
}
