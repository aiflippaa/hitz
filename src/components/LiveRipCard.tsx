import { Link } from 'react-router-dom';
import CountdownRing from './CountdownRing';
import LiveBadge from './LiveBadge';
import MarketStatusPill from './MarketStatusPill';
import OddsBar from './OddsBar';
import OneSidedNote from './OneSidedNote';
import PackArt from './PackArt';
import ResultTag from './ResultTag';
import SlabHeader from './SlabHeader';
import WalletName from './WalletName';
import { useCountdown } from '@/hooks/useNow';
import { fitFont, fmtClock, fmtDuration, lockLabel, sessionDurationSecs } from '@/lib/clock';
import StreamLiveBadge from './StreamLiveBadge';
import { usd } from '@/lib/format';
import { outcomeOf } from '@/lib/parimutuel';
import { countdownTone, TONE_TEXT } from '@/lib/tones';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Lobby grid card for one rip, with a grading-label header strip. */
export default function LiveRipCard({ session }: { session: RipSession }) {
  const { secs, progress } = useCountdown(session.openedAt, session.closesAt);
  const open = session.status === 'OPEN' && secs > 0;
  // Timer over, ripper hasn't locked: bets are still accepted.
  const waiting = session.status === 'OPEN' && secs <= 0;
  const total = session.pools.HIT + session.pools.BRICK + session.pools.YES + session.pools.NO;
  const outcome = outcomeOf(session);
  const tone = countdownTone(secs, open);
  const hit = outcome === 'hit' || outcome === 'chase';

  return (
    <Link
      to={`/market/${session.id}`}
      className={cn(
        'hitz-card group flex h-full flex-col overflow-hidden transition-colors duration-200 ease-hitz active:scale-[0.99]',
        open ? 'hover:border-hit/50' : 'hover:border-foreground/20',
        session.status === 'SETTLED' && hit && 'holo',
      )}
    >
      <SlabHeader session={session} />
      <div className="flex flex-1 flex-col gap-4 p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5">
              {open || waiting ? <LiveBadge /> : <MarketStatusPill status={session.status} />}
              <StreamLiveBadge id={session.status === 'SETTLED' || session.status === 'VOID' ? null : session.id} />
            </span>
          {open ? (
            <CountdownRing progress={progress} tone={tone} thickness={8} className="h-12 w-12">
              <span className={cn('whitespace-nowrap text-center font-semibold leading-none tabular-nums', TONE_TEXT[tone])} style={{ fontSize: fitFont(fmtClock(secs), 14, 34) }}>
                {fmtClock(secs)}
              </span>
            </CountdownRing>
          ) : waiting ? (
            <span role="status" className="animate-pulse text-right text-[10px] font-bold uppercase leading-tight tracking-[0.1em] text-chase">{lockLabel(session)}</span>
          ) : (
            session.status === 'SETTLED' &&
            outcome && (
              <ResultTag kind={outcome === 'chase' ? 'chase' : outcome} size="sm">
                {outcome === 'chase' ? 'CHASE' : outcome.toUpperCase()}
              </ResultTag>
            )
          )}
        </div>

        <div className="flex items-center gap-3">
          <PackArt pack={session.pack} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-muted-foreground">
              <WalletName address={session.ripper.address} />
            </p>
            <h3 className="line-clamp-2 break-words text-balance font-display text-xl uppercase leading-[1.05]">{session.pack.name}</h3>
          </div>
        </div>

        <div className="mt-auto">
          <OneSidedNote session={session} className="mb-2" />
          {session.status === 'SETTLED' && session.result ? (
            <p className="truncate text-xs text-muted-foreground">
              Pulled {session.result.card.name} · <b className="tabular-nums text-foreground">{usd(session.result.card.value, true)}</b>
            </p>
          ) : session.status === 'VOID' ? (
            <p className="rounded-lg bg-surface-sunken px-3 py-2 text-center text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">Expired · Refunded</p>
          ) : (
            <OddsBar left={session.pools.HIT} right={session.pools.BRICK} compact />
          )}
          <div className="mt-2 flex items-baseline justify-between text-xs tabular-nums">
            <span className="text-muted-foreground">
              {session.bettorCount} bettors · {fmtDuration(sessionDurationSecs(session))} market
            </span>
            <span>
              <b className="text-sm font-semibold text-foreground">{usd(total)}</b>
              <span className="ml-1 text-muted-foreground">pool</span>
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
