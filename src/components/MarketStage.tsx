import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { playBanner, playLock, playReveal, playRip, playTick } from '@/lib/sound';
import PackMachine from './PackMachine';
import RipProgress from './RipProgress';
import { Lock } from 'lucide-react';
import CountdownRing from './CountdownRing';
import RevealStamp from './RevealStamp';
import ResultTag from './ResultTag';
import SlabReveal from './SlabReveal';
import { useAnimatedNumber } from '@/hooks/useAnimatedNumber';
import { useCountdown } from '@/hooks/useNow';
import { fitFont, fmtClock, lockLabel } from '@/lib/clock';
import { usePreloadImage } from '@/hooks/usePreloadImage';
import { useLiveWin } from '@/hooks/useLiveWin';
import { fmtSlot, usd } from '@/lib/format';
import { outcomeOf } from '@/lib/parimutuel';
import { fullCardName } from '@/lib/cardName';
import { countdownTone, TONE_TEXT, type RingTone } from '@/lib/tones';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Seconds after the reveal starts: value counts 0.9s to 2.0s, then the banner slams. */
const BANNER_AT = 2.1;

/** Center of the market screen: slab inside the countdown ring, then the 3D reveal + stamp. */
export default function MarketStage({ session, revealed }: { session: RipSession; revealed: boolean }) {
  const { secs, progress } = useCountdown(session.openedAt, session.closesAt);
  const { status, result } = session;
  // The 30s window is a UI countdown; the program accepts bets until the ripper locks.
  const open = status === 'OPEN';
  const ripping = status === 'LOCKED' || status === 'RIPPING';
  const outcome = outcomeOf(session);
  // Never wait on the settled_rips record: show the chain's result now (name/image fill in when the record lands).
  const card = result ? result.card : undefined;
  const live = useLiveWin(session);
  // Fetch + decode the pulled card the moment it is detected (live preview or onchain result), well before the reveal.
  usePreloadImage(live?.card.image);
  usePreloadImage(card?.image);

  // Tick through the last 10 seconds, impact when the slab flips.
  useEffect(() => {
    if (open && secs > 0 && secs <= 10) playTick(secs <= 3);
  }, [open, secs]);
  // Lock clunk when betting closes, tear when the pack opens. Only on a live transition, never on first load.
  const prevStatus = useRef(status);
  useEffect(() => {
    const prev = prevStatus.current;
    prevStatus.current = status;
    if (prev === status) return;
    if (prev === 'OPEN' && (status === 'LOCKED' || status === 'RIPPING')) playLock();
    else if ((prev === 'LOCKED' && (status === 'RIPPING' || status === 'SETTLED')) || (prev === 'OPEN' && status === 'SETTLED')) playRip();
  }, [status]);
  // Card reveal shimmer as the slab lands, then the banner slams with HIT / BRICK / CHASE after the value counts up.
  useEffect(() => {
    if (!(revealed && status === 'SETTLED')) return;
    const shimmer = setTimeout(playReveal, 300);
    const banner = setTimeout(() => playBanner(outcome ?? undefined), BANNER_AT * 1000);
    return () => {
      clearTimeout(shimmer);
      clearTimeout(banner);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealed, status]);

  const ring: { progress: number; tone: RingTone; pulse: boolean } = open
    ? { progress, tone: countdownTone(secs, true), pulse: false }
    : ripping
      ? { progress: 1, tone: 'chase', pulse: true }
      : status === 'SETTLED' && revealed && outcome
        ? { progress: 1, tone: outcome, pulse: false }
        : { progress: 0, tone: 'muted', pulse: false };

  return (
    <section className="hitz-card stage-spotlight relative mx-auto flex w-full min-w-0 flex-col items-center overflow-hidden px-4 pb-6 pt-5">
      <div className="relative mx-auto aspect-square w-[min(80vw,300px)] sm:w-[min(80vw,340px)]">
        <CountdownRing progress={ring.progress} tone={ring.tone} pulse={ring.pulse} thickness={2.6} className="absolute inset-0" />

        <div className="absolute inset-0 grid place-items-center">
          {revealed && !!card ? (
            <motion.div
              key="slab"
              className="relative h-[88%] w-auto"
              initial={{ y: -90, opacity: 0, scale: 1.12, rotate: -5 }}
              animate={{ y: 0, opacity: 1, scale: 1, rotate: -1.5 }}
              transition={{ type: 'spring', stiffness: 160, damping: 16, delay: 0.25 }}
              style={{ aspectRatio: '5 / 8' }}
            >
              <SlabReveal pack={session.pack} card={card} outcome={outcome} flipped className="!h-full !w-full" />
              <motion.div
                aria-hidden
                className="holo pointer-events-none absolute inset-0 rounded-xl mix-blend-overlay"
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 0.5, 0.15] }}
                transition={{ delay: 0.7, duration: 1.6 }}
              />
            </motion.div>
          ) : (
            <PackMachine pack={session.pack} ripping={ripping} className={ripping ? '' : ''} />
          )}
        </div>

        {/* White flash as the card lands */}
        <AnimatePresence>
          {revealed && status === 'SETTLED' && !!card && (
            <motion.div
              key="flash"
              aria-hidden
              className="pointer-events-none absolute -inset-4 z-20 bg-white"
              initial={{ opacity: 0.95 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.55, ease: 'easeOut' }}
            />
          )}
        </AnimatePresence>

        {/* HIT / BRICK banner slams across */}
        {status === 'SETTLED' && revealed && result && (
          <motion.div
            key="banner"
            className="pointer-events-none absolute inset-x-[-16px] top-1/2 z-30 -translate-y-1/2"
            initial={{ scaleY: 0, scaleX: 1.4, opacity: 0, rotate: -4 }}
            animate={{ scaleY: 1, scaleX: 1, opacity: 1, rotate: -4 }}
            transition={{ type: 'spring', stiffness: 520, damping: 22, delay: BANNER_AT }}
          >
            <div className={cn('flex items-center justify-center gap-3 py-2 shadow-card', result.hit ? 'bg-hit' : 'bg-brick')}>
              <span className="font-display text-6xl uppercase leading-none tracking-wide text-background">{result.hit ? 'Hit' : 'Brick'}</span>
              {result.chase && <ResultTag kind="chase" holo size="md">Chase</ResultTag>}
            </div>
          </motion.div>
        )}

        {/* Expired market stamp */}
        <AnimatePresence>
          {status === 'VOID' && (
            <motion.div
              key="stamp"
              className="absolute inset-0 grid place-items-center pt-[30%]"
              exit={{ opacity: 0 }}
            >
              <RevealStamp kind="void" delay={0.1} />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Status badge pinned to the bottom of the ring */}
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2">
          <StatusBadge open={open} ripping={ripping} secs={secs} tone={ring.tone} status={status} lockText={lockLabel(session)} />
        </div>
      </div>

      <div className="mt-10 min-h-[64px] w-full text-center">
        {open && (
          <p className="text-sm text-muted-foreground">
            <b className="font-semibold tabular-nums text-foreground">{session.bettorCount}</b> bettors ·{' '}
            <b className="font-semibold tabular-nums text-foreground">
              {usd(session.pools.HIT + session.pools.BRICK + session.pools.YES + session.pools.NO)}
            </b>{' '}
            in pools
          </p>
        )}
        {ripping && (
          <div className="flex flex-col items-center gap-3">
            <p className="text-sm text-muted-foreground">Betting locked onchain{session.lockSlot ? ` at slot ${fmtSlot(session.lockSlot)}` : ''}.</p>
            <RipProgress session={session} />
          </div>
        )}
        {ripping && live && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-3 flex items-center justify-center gap-3 text-left">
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
          </motion.div>
        )}
        {status === 'SETTLED' && result && !card && (
          <div className="mx-auto flex w-48 flex-col items-center gap-2" aria-busy="true">
            <div className="h-5 w-full animate-pulse rounded bg-surface-sunken" />
            <div className="h-3 w-24 animate-pulse rounded bg-surface-sunken" />
          </div>
        )}
        {status === 'SETTLED' && card && revealed && <CardReadout session={session} />}
        {status === 'VOID' && <p className="text-sm text-muted-foreground">{session.voidReason}</p>}
      </div>
    </section>
  );
}

function StatusBadge({
  open,
  ripping,
  secs,
  tone,
  status,
  lockText,
}: {
  open: boolean;
  ripping: boolean;
  secs: number;
  tone: RingTone;
  status: RipSession['status'];
  lockText: string;
}) {
  if (open && secs <= 0) {
    return (
      <div role="status" className="whitespace-nowrap rounded-full border border-chase/50 bg-background px-4 py-2 shadow-card">
        <span className="animate-pulse text-xs font-bold uppercase tracking-[0.14em] text-chase">{lockText}</span>
      </div>
    );
  }
  if (open) {
    return (
      <div className="flex w-max max-w-[92vw] items-center justify-center whitespace-nowrap rounded-full border border-hairline bg-background px-5 py-2 shadow-card">
        <motion.span
          key={secs}
          initial={{ scale: 1.35, opacity: 0.5 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
          className={cn('whitespace-nowrap font-display leading-none tabular-nums', TONE_TEXT[tone])}
          style={{ fontSize: fitFont(fmtClock(secs), 36, 200) }}
        >
          {fmtClock(secs)}
        </motion.span>
      </div>
    );
  }
  if (ripping) {
    return (
      <div className="flex items-center gap-2 whitespace-nowrap rounded-full border border-chase/50 bg-background px-5 py-2.5 shadow-glow-chase">
        <Lock className="h-4 w-4 text-chase" strokeWidth={2.75} />
        <span className="animate-pulse font-display text-2xl uppercase leading-none tracking-wide text-chase">Ripping…</span>
      </div>
    );
  }
  if (status === 'VOID') {
    return (
      <div className="whitespace-nowrap rounded-full border border-hairline bg-background px-4 py-2 text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">
        Expired · Refunded
      </div>
    );
  }
  return null;
}

function CardReadout({ session }: { session: RipSession }) {
  const card = session.result!.card;
  const shown = useAnimatedNumber(card.value, { from: 0, duration: 1100, delay: 900 });
  const outcome = outcomeOf(session) ?? 'brick';
  const tone = { hit: 'text-hit text-glow-hit', brick: 'text-brick text-glow-brick', chase: 'text-chase text-glow-chase' }[outcome];

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.75, duration: 0.4 }}>
      <p className="font-display text-2xl uppercase leading-none">{fullCardName(card.name, card.grade)}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {[card.grade, card.serial && `Cert ${card.serial}`].filter(Boolean).join(' · ')}
      </p>
      <p className={cn('mt-3 font-display text-5xl leading-none tabular-nums', tone)}>{usd(shown, true)}</p>
      <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
        {usd(card.value, true)} vs {usd(session.pack.price)} pack · {(card.value / session.pack.price).toFixed(2)}x
      </p>
    </motion.div>
  );
}
