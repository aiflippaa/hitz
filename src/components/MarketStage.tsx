import { AnimatePresence, motion } from 'framer-motion';
import { useEffect } from 'react';
import { playImpact, playTick } from '@/lib/sound';
import { Lock } from 'lucide-react';
import CountdownRing from './CountdownRing';
import RevealStamp from './RevealStamp';
import SlabReveal from './SlabReveal';
import { useAnimatedNumber } from '@/hooks/useAnimatedNumber';
import { useCountdown } from '@/hooks/useNow';
import { fmtClock, WAITING_TO_LOCK } from '@/lib/clock';
import { useLiveWin } from '@/hooks/useLiveWin';
import { fmtSlot, usd } from '@/lib/format';
import { outcomeOf } from '@/lib/parimutuel';
import { countdownTone, TONE_TEXT, type RingTone } from '@/lib/tones';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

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

  // Tick through the last 5 seconds, impact when the slab flips.
  useEffect(() => {
    if (open && secs > 0 && secs <= 5) playTick(secs === 1);
  }, [open, secs]);
  useEffect(() => {
    if (revealed && status === 'SETTLED') playImpact();
  }, [revealed, status]);

  const ring: { progress: number; tone: RingTone; pulse: boolean } = open
    ? { progress, tone: countdownTone(secs, true), pulse: false }
    : ripping
      ? { progress: 1, tone: 'chase', pulse: true }
      : status === 'SETTLED' && revealed && outcome
        ? { progress: 1, tone: outcome, pulse: false }
        : { progress: 0, tone: 'muted', pulse: false };

  return (
    <section className="hitz-card stage-spotlight relative flex flex-col items-center overflow-hidden px-4 pb-6 pt-5">
      <div className="relative aspect-square w-full max-w-[300px] sm:max-w-[340px]">
        <CountdownRing progress={ring.progress} tone={ring.tone} pulse={ring.pulse} thickness={2.6} className="absolute inset-0" />

        <div className="absolute inset-0 grid place-items-center">
          <SlabReveal
            pack={session.pack}
            card={card}
            outcome={outcome}
            flipped={revealed && !!card}
            className="aspect-[5/8] h-[74%] w-auto"
          />
        </div>

        {/* Verdict stamp */}
        <AnimatePresence>
          {((status === 'SETTLED' && revealed && result) || status === 'VOID') && (
            <motion.div
              key="stamp"
              className="absolute inset-0 grid place-items-center pt-[30%]"
              exit={{ opacity: 0 }}
            >
              <RevealStamp kind={status === 'VOID' ? 'void' : result?.hit ? 'hit' : 'brick'} chase={!!result?.chase} delay={status === 'VOID' ? 0.1 : 0.9} />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Status badge pinned to the bottom of the ring */}
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2">
          <StatusBadge open={open} ripping={ripping} secs={secs} tone={ring.tone} status={status} />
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
          <p className="text-sm text-muted-foreground">
            Betting locked onchain{session.lockSlot ? ` at slot ${fmtSlot(session.lockSlot)}` : ''}.
            <br />
            {live ? 'Pack opened. Settling onchain…' : 'Waiting for the ripper to open the pack…'}
          </p>
        )}
        {ripping && live && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-3 flex items-center justify-center gap-3 text-left">
            {live.card.image && <img src={live.card.image} alt={live.card.name} className="h-16 w-auto rounded-md shadow-card" />}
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
}: {
  open: boolean;
  ripping: boolean;
  secs: number;
  tone: RingTone;
  status: RipSession['status'];
}) {
  if (open && secs <= 0) {
    return (
      <div role="status" className="whitespace-nowrap rounded-full border border-chase/50 bg-background px-4 py-2 shadow-card">
        <span className="animate-pulse text-xs font-bold uppercase tracking-[0.14em] text-chase">{WAITING_TO_LOCK}</span>
      </div>
    );
  }
  if (open) {
    return (
      <div className="flex items-baseline gap-1 rounded-full border border-hairline bg-background px-5 py-1.5 shadow-card">
        <motion.span
          key={secs}
          initial={{ scale: 1.35, opacity: 0.5 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
          className={cn('font-display text-4xl leading-none tabular-nums', TONE_TEXT[tone])}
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
      <p className="font-display text-2xl uppercase leading-none">{card.name}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {[card.grade, card.serial && `Cert ${card.serial}`].filter(Boolean).join(' · ')}
      </p>
      <p className={cn('mt-3 font-display text-5xl leading-none tabular-nums', tone)}>{usd(shown, true)}</p>
      <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
        {(card.value / session.pack.price).toFixed(2)}x the {usd(session.pack.price)} pack · chase line {usd(session.chaseThreshold)}
      </p>
    </motion.div>
  );
}
