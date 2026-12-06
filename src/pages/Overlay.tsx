import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import CountdownRing from '@/components/CountdownRing';
import OddsLine from '@/components/OddsLine';
import QrCode from '@/components/QrCode';
import RevealStamp from '@/components/RevealStamp';
import CardArt from '@/components/CardArt';
import PackArt from '@/components/PackArt';
import WalletName from '@/components/WalletName';
import { FloatingReactions, ReactionSummary, Watching } from '@/components/Reactions';
import { fetchReactions } from '@/lib/reactions';
import { useMarketChannel } from '@/hooks/useMarketChannel';
import { useHitz } from '@/hooks/useHitz';
import { useCountdown } from '@/hooks/useNow';
import { fitFont, fmtClock, WAITING_TO_LOCK } from '@/lib/clock';
import { HITZ_CONFIG, SITE_URL } from '@/lib/config';
import { amount, usd } from '@/lib/format';
import { oneSidedMarkets, outcomeOf } from '@/lib/parimutuel';
import { resultLabel, shortLink } from '@/lib/share';
import { allowSoundWithoutTap, playBanner, playLock, playReveal, playRip, playTick } from '@/lib/sound';
import { countdownTone, toneForSide, TONE_TEXT, type RingTone } from '@/lib/tones';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

const SIZES = { horizontal: { w: 1920, h: 1080 }, vertical: { w: 1080, h: 1920 } } as const;

/** Scales the fixed-size design to whatever the browser source / window actually is. */
function useFit(w: number, h: number) {
  const calc = () => Math.min(window.innerWidth / w, window.innerHeight / h);
  const [scale, setScale] = useState(calc);
  useEffect(() => {
    const on = () => setScale(calc());
    window.addEventListener('resize', on);
    on();
    return () => window.removeEventListener('resize', on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, h]);
  return scale;
}

/** OBS browser sources need a see-through page, so override the app background while mounted. */
function useTransparentPage() {
  useEffect(() => {
    const els = [document.documentElement, document.body];
    const prev = els.map((el) => [el.style.getPropertyValue('background'), el.style.getPropertyPriority('background')] as const);
    els.forEach((el) => el.style.setProperty('background', 'transparent', 'important'));
    // The film-grain layer would show up as a tint over the stream.
    const noGrain = document.createElement('style');
    noGrain.textContent = 'body::before,body::after{display:none!important}';
    document.head.appendChild(noGrain);
    return () => {
      noGrain.remove();
      els.forEach((el, i) => (prev[i][0] ? el.style.setProperty('background', prev[i][0], prev[i][1]) : el.style.removeProperty('background')));
    };
  }, []);
}

/** Floating reactions and the live viewer count, fed by the same realtime channel as the market page. */
function OverlayFloats({ floats, done }: { floats: ReturnType<typeof useMarketChannel>['floats']; done: (id: string) => void }) {
  return <FloatingReactions floats={floats} onDone={done} bottom={160} />;
}

/** ?layout=vertical|horizontal wins; otherwise follow the browser source shape (1080x1920 portrait, 1920x1080 landscape). */
function useLayout(param: string | null): 'vertical' | 'horizontal' {
  const pick = () => (param === 'vertical' || param === 'horizontal' ? param : window.innerHeight > window.innerWidth ? 'vertical' : 'horizontal');
  const [layout, setLayout] = useState(pick);
  useEffect(() => {
    const on = () => setLayout(pick());
    window.addEventListener('resize', on);
    on();
    return () => window.removeEventListener('resize', on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [param]);
  return layout;
}

/** Lock, rip, reveal and result sounds, only with ?sound=1. Never on the first load of a market, only on changes. */
function useOverlaySounds(session: RipSession | undefined, revealed: boolean, on: boolean) {
  useEffect(() => {
    if (on) allowSoundWithoutTap();
  }, [on]);
  const prev = useRef<{ id?: string; status?: string }>({});
  const id = session?.id;
  const status = session?.status;
  useEffect(() => {
    const p = prev.current;
    prev.current = { id, status };
    if (!on || !status || p.id !== id || !p.status || p.status === status) return;
    if (p.status === 'OPEN' && (status === 'LOCKED' || status === 'RIPPING')) playLock();
    else if ((p.status === 'LOCKED' && (status === 'RIPPING' || status === 'SETTLED')) || (p.status === 'OPEN' && status === 'SETTLED')) playRip();
  }, [on, id, status]);
  const outcome = session ? outcomeOf(session) : null;
  const seenReveal = useRef(false);
  useEffect(() => {
    if (!revealed) return;
    // A market that was already settled when the overlay loaded does not replay its result.
    if (!seenReveal.current && prev.current.status === 'SETTLED' && performance.now() < 5000) {
      seenReveal.current = true;
      return;
    }
    seenReveal.current = true;
    if (!on) return;
    const a = setTimeout(playReveal, 300);
    const b = setTimeout(() => playBanner(outcome ?? undefined), 900);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealed, on]);
}

const Overlay = () => {
  const { ripId } = useParams();
  const [params] = useSearchParams();
  const layout = useLayout(params.get('layout'));
  const sound = params.get('sound') === '1';
  const { w, h } = SIZES[layout];
  const scale = useFit(w, h);
  const { sessions, ready, refresh } = useHitz();
  useTransparentPage();
  const [chanId, setChanId] = useState<string | undefined>(ripId === 'demo' ? undefined : ripId);
  const { watching, floats, done } = useMarketChannel(chanId);

  // Realtime pushes most changes; this 3s poll also runs when OBS reports the source as hidden.
  // Kept in a ref so frequent re-renders never restart the 3s timer.
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(() => {
    const t = window.setInterval(() => void refreshRef.current(), 3000);
    return () => window.clearInterval(t);
  }, []);

  // "demo" follows whichever mock market is currently live, handy for laying out the scene in OBS.
  const session = useMemo<RipSession | undefined>(() => {
    if (ripId !== 'demo') return sessions.find((s) => s.id === ripId);
    // "demo" follows the most recent real market in this browser, handy for laying out the scene.
    return (
      sessions.find((s) => s.status === 'OPEN') ??
      sessions.find((s) => s.status === 'LOCKED' || s.status === 'RIPPING') ??
      sessions.find((s) => s.status === 'SETTLED')
    );
  }, [sessions, ripId]);

  useEffect(() => {
    setChanId(session?.id);
  }, [session?.id]);

  const [revealed, setRevealed] = useState(false);
  const status = session?.status;
  useEffect(() => {
    if (status === 'SETTLED') {
      const t = setTimeout(() => setRevealed(true), 350);
      return () => clearTimeout(t);
    }
    setRevealed(false);
  }, [status, session?.id]);
  useOverlaySounds(session, revealed, sound);

  const marketUrl = session ? `${SITE_URL}/m/${session.id}` : '';
  const vertical = layout === 'vertical';

  return (
    <div className="fixed inset-0 overflow-hidden bg-transparent text-foreground">
      <OverlayFloats floats={floats} done={done} />
      {/* Centered in the browser source, so side padding stays equal at any window shape. */}
      <div className="absolute left-1/2 top-1/2" style={{ width: w * scale, height: h * scale, transform: 'translate(-50%, -50%)' }}>
      <div style={{ width: w, height: h, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
        {!session ? (
          <div className="grid h-full place-items-center">
            <p className="rounded-3xl bg-background/80 px-10 py-6 font-display text-5xl uppercase text-muted-foreground">
              {!ready ? 'Waiting for market…' : ripId === 'demo' ? 'No market yet' : 'Market not found'}
            </p>
          </div>
        ) : (
          <div className={cn('flex h-full gap-12 p-14', vertical ? 'flex-col items-stretch' : 'flex-row items-center')}>
            <div className={cn('flex flex-col items-center gap-6', vertical ? 'pt-4' : 'w-[780px] shrink-0')}>
              <Header session={session} watching={watching} />
              <Stage session={session} revealed={revealed} size={vertical ? 760 : 680} sound={sound} />
            </div>

            <div className={cn('flex min-w-0 flex-1 flex-col gap-8', vertical && 'justify-end')}>
              <OddsPanel title="Hit vs Brick" left={session.pools.HIT} right={session.pools.BRICK} l="HIT" r="BRICK" tone="hit" session={session} market="HIT_BRICK" />
              <OddsPanel title={`CHASE ≥ ${+session.chaseMultiple.toFixed(1)}X · ${usd(session.chaseThreshold)}`} left={session.pools.YES} right={session.pools.NO} l="YES" r="NO" tone="chase" session={session} market="CHASE" />
              <div className={cn('flex gap-8', vertical ? 'flex-row items-stretch' : 'flex-row items-stretch')}>
                <Bets session={session} />
                {/* Always on screen, so viewers can scan at any point. */}
                <div className="flex shrink-0 flex-col items-center gap-3 rounded-[28px] bg-background/85 p-5" style={{ width: vertical ? 300 : 270 }}>
                  <QrCode value={marketUrl} size={vertical ? 220 : 200} />
                  <span className="font-display text-3xl uppercase leading-none">{session.status === 'OPEN' ? 'Scan to bet' : 'Scan to view'}</span>
                  <span className="break-all text-center text-lg font-semibold leading-tight text-muted-foreground">{shortLink(session.id)}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
      </div>
    </div>
  );
};

function Header({ session, watching }: { session: RipSession; watching: number }) {
  // The overlay has no wallet and no table subscription: a light poll keeps the small reaction counts current.
  const id = session.id;
  useEffect(() => {
    void fetchReactions(id);
    const t = window.setInterval(() => void fetchReactions(id), 8000);
    return () => window.clearInterval(t);
  }, [id]);
  return (
    <div className="flex w-full flex-col gap-3 rounded-[28px] bg-background/85 px-8 py-5">
      <div className="flex items-center justify-between gap-4">
        <ReactionSummary sessionId={id} large />
        <Watching count={watching} className="text-2xl" />
      </div>
      <div className="flex items-end justify-between gap-6">
        <div className="min-w-0 flex-1">
          <WalletName address={session.ripper.address} className="block break-all text-3xl font-semibold text-muted-foreground" />
          <h1 className="break-words font-display text-5xl uppercase leading-[1.05]">{session.pack.name}</h1>
        </div>
        <span className="shrink-0 font-display text-6xl leading-none tabular-nums">{usd(session.pack.price)}</span>
      </div>
    </div>
  );
}

function Stage({ session, revealed, size, sound }: { session: RipSession; revealed: boolean; size: number; sound: boolean }) {
  const { secs, progress } = useCountdown(session.openedAt, session.closesAt);
  const { status, result } = session;
  const open = status === 'OPEN';
  useEffect(() => {
    if (sound && open && secs > 0 && secs <= 10) playTick(secs <= 3);
  }, [sound, open, secs]);
  const label = resultLabel(session);
  const refunded = status === 'VOID' || (status === 'SETTLED' && oneSidedMarkets(session).length > 0);
  const ripping = status === 'LOCKED' || status === 'RIPPING';
  const outcome = outcomeOf(session);
  const settled = status === 'SETTLED' && revealed && !!result;

  const tone: RingTone = open ? countdownTone(secs, true) : ripping ? 'chase' : settled && outcome ? outcome : 'muted';
  const ringProgress = open ? progress : ripping || settled ? 1 : 0;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <div className="absolute inset-0 rounded-full bg-background/70" />
      <CountdownRing progress={ringProgress} tone={tone} pulse={ripping} thickness={3} className="absolute inset-0" />
      <div className="absolute inset-0 grid place-items-center">
        {settled && result?.cardLoaded ? (
          <div className={cn('relative aspect-[5/8] h-[72%] overflow-hidden rounded-2xl', outcome === 'hit' ? 'shadow-glow-hit' : outcome === 'chase' ? 'shadow-glow-chase' : 'shadow-glow-brick')}>
            <CardArt card={result.card} />
          </div>
        ) : (
          <div className="grid h-[76%] w-[76%] place-items-center">
            <PackArt pack={session.pack} size="lg" className="!h-full !w-full" />
          </div>
        )}
      </div>

      {settled && result && (
        <div className="absolute inset-0 grid place-items-center pt-[26%]">
          <div className="origin-center scale-[1.7]">
            <RevealStamp kind={result.hit ? 'hit' : 'brick'} chase={result.chase} delay={0.9} />
          </div>
        </div>
      )}

      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/3">
        {open && secs > 0 && (
          <div className="flex w-max items-center justify-center whitespace-nowrap rounded-full bg-background px-10 py-3">
            <span className={cn('whitespace-nowrap font-display leading-none tabular-nums', TONE_TEXT[tone])} style={{ fontSize: fitFont(fmtClock(secs), 96, size * 0.7) }}>
              {fmtClock(secs)}
            </span>
          </div>
        )}
        {open && secs <= 0 && (
          <div role="status" className="whitespace-nowrap rounded-full border-2 border-chase/60 bg-background px-8 py-4">
            <span className="animate-pulse font-display text-4xl uppercase leading-none text-chase">{WAITING_TO_LOCK}</span>
          </div>
        )}
        {ripping && (
          <div className="whitespace-nowrap rounded-full border-2 border-chase/60 bg-background px-10 py-4 shadow-glow-chase">
            <span className={cn('font-display text-7xl uppercase leading-none text-chase', status === 'RIPPING' && 'animate-pulse')}>
              {status === 'LOCKED' ? 'LOCKED' : 'RIPPING…'}
            </span>
          </div>
        )}
        {status === 'VOID' && (
          <div className="whitespace-nowrap rounded-full border-2 border-chase/60 bg-background px-10 py-4">
            <span className="font-display text-6xl uppercase leading-none text-chase">REFUNDED</span>
          </div>
        )}
        {settled && result && (
          <div className="flex items-baseline gap-5 whitespace-nowrap rounded-full bg-background px-10 py-3 text-center">
            {label && (
              <span className={cn('font-display text-7xl uppercase leading-none', label === 'CHASE' ? 'text-chase' : label === 'HIT' ? 'text-hit' : 'text-brick')}>{label}</span>
            )}
            <span className="font-display text-5xl tabular-nums">{usd(result.card.value, true)}</span>
            {refunded && <span className="font-display text-3xl uppercase text-chase">Refunded</span>}
          </div>
        )}
      </div>
    </div>
  );
}

function OddsPanel({ title, left, right, l, r, tone, session, market }: { title: string; left: number; right: number; l: string; r: string; tone: 'hit' | 'chase'; session: RipSession; market: 'HIT_BRICK' | 'CHASE' }) {
  const total = left + right;
  const pct = total > 0 ? (left / total) * 100 : 50;
  const leftPct = Math.round(pct);
  return (
    <section className="rounded-[28px] bg-background/85 p-7">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className={cn('font-display text-5xl uppercase leading-none', tone === 'chase' && 'text-chase')}>{title}</h2>
        <span className="font-display text-5xl leading-none tabular-nums">{usd(total)}</span>
      </div>
      <div className="mb-3 flex items-baseline justify-between tabular-nums">
        <span className={cn('font-display text-6xl leading-none', tone === 'hit' ? 'text-hit' : 'text-chase')}>
          {l} {leftPct}%
          <span className="ml-3 font-sans text-2xl font-semibold text-muted-foreground">{usd(left)}</span>
        </span>
        <span className="font-display text-6xl leading-none text-brick">
          <span className="mr-3 font-sans text-2xl font-semibold text-muted-foreground">{usd(right)}</span>
          {100 - leftPct}% {r}
        </span>
      </div>
      <div className="flex h-6 gap-1 overflow-hidden rounded-full">
        <motion.div className={cn('h-full rounded-full', tone === 'hit' ? 'bg-hit' : 'bg-chase')} initial={false} animate={{ width: `${pct}%` }} transition={{ type: 'spring', stiffness: 120, damping: 20 }} />
        <div className="h-full flex-1 rounded-full bg-brick" />
      </div>
      {session.status !== 'VOID' && (
        <OddsLine pools={session.pools} market={market} open={session.status === 'OPEN'} stake={HITZ_CONFIG.defaultBet} className="mt-4 text-3xl" />
      )}
    </section>
  );
}

function Bets({ session }: { session: RipSession }) {
  const shown = session.feed.slice(0, 5);
  return (
    <section className="min-w-0 flex-1 rounded-[28px] bg-background/85 p-6">
      <h2 className="mb-3 flex items-center gap-3 font-display text-4xl uppercase leading-none">
        <span className="h-3.5 w-3.5 animate-live-pulse rounded-full bg-hit" /> Last bets
      </h2>
      {shown.length === 0 ? (
        <p className="py-4 text-2xl text-muted-foreground">Waiting for the first bet…</p>
      ) : (
        <ul>
          <AnimatePresence initial={false}>
            {shown.map((e) => {
              const label = e.side === 'YES' || e.side === 'NO' ? `CHASE ${e.side}` : e.side;
              return (
                <motion.li
                  key={e.id}
                  layout
                  initial={{ opacity: 0, x: -40, height: 0 }}
                  animate={{ opacity: 1, x: 0, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.32, ease: [0.4, 0, 0.2, 1] }}
                  className="overflow-hidden"
                >
                  <p className="truncate border-b border-hairline/60 py-2.5 text-3xl">
                    <b className="font-semibold">
                      <WalletName address={e.address} fallback={e.name} />
                    </b>{' '}
                    <span className="text-muted-foreground">took</span>{' '}
                    <b className={cn('font-display font-normal', TONE_TEXT[toneForSide(e.side)])}>{label}</b>
                    <span className="text-muted-foreground"> · </span>
                    <span className="font-semibold tabular-nums">{amount(e.amount)} USDC</span>
                  </p>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}

export default Overlay;
