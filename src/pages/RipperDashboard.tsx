import { useWallet } from '@solana/wallet-adapter-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import BetFeed from '@/components/BetFeed';
import DevnetNote from '@/components/DevnetNote';
import DurationPicker from '@/components/DurationPicker';
import { fmtDuration } from '@/lib/clock';
import { playError, playGoLive } from '@/lib/sound';
import { cleanStreamUrl, rememberStream } from '@/lib/streams';
import MarketStage from '@/components/MarketStage';
import OddsBar from '@/components/OddsBar';
import PackStatLine, { PackStatText } from '@/components/PackStats';
import PackArt from '@/components/PackArt';
import RipperPanel from '@/components/RipperPanel';
import SolflareConnectButton from '@/components/SolflareConnectButton';
import WalletName from '@/components/WalletName';
import { Switch } from '@/components/ui/switch';
import { useHitz } from '@/hooks/useHitz';
import { useToast } from '@/hooks/use-toast';
import { AUTO_FALLBACK_CODES, createAutoMarket, fetchAutoInfo, type AutoInfo } from '@/lib/autoMarkets';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { HITZ_CONFIG } from '@/lib/config';
import { usd } from '@/lib/format';
import { buildPack } from '@/lib/sessions';
import { useMachines } from '@/hooks/useMachines';
import type { Machine } from '@/lib/ccApi';
import { cn } from '@/lib/utils';

const DEFAULT_CHASE_MULTIPLE = HITZ_CONFIG.defaultChaseMultiple;
const defaultThreshold = (price: number) => (price > 0 ? String(Math.round(price * DEFAULT_CHASE_MULTIPLE * 100) / 100) : '');

const RipperDashboard = () => {
  const { connected, publicKey, signMessage } = useWallet();
  const { sessions, goLive, refresh } = useHitz();
  const { toast } = useToast();
  // Auto-rip (Test mode, devnet packs) is the default. Off = rip it yourself, in Test or Real mode.
  const [auto, setAuto] = useState(true);
  const [autoInfo, setAutoInfo] = useState<AutoInfo | null>(null);
  const wallet = publicKey?.toBase58();
  const navigate = useNavigate();

  // The pack is a live Collector Crypt machine; its price comes from the API, never typed in.
  const { groups, machines, status: machinesStatus, error: machinesError, reload } = useMachines();
  const [code, setCode] = useState<string | null>(null);
  const machine = machines.find((m) => m.code === code);
  const priceNum = machine?.price ?? 0;
  const pack = useMemo(() => buildPack(code ?? '', priceNum), [code, priceNum, machine]);
  const [threshold, setThreshold] = useState('');
  const [edited, setEdited] = useState(false);
  // null while the custom hours/minutes are outside 1 minute to 24 hours.
  const [duration, setDuration] = useState<number | null>(HITZ_CONFIG.defaultDurationSecs);

  const [liveId, setLiveId] = useState<string | null>(null);
  const session = sessions.find((s) => s.id === liveId) ?? null;
  const [revealed, setRevealed] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const thresholdNum = parseFloat(threshold) || 0;
  const chaseMultiple = pack.price > 0 ? thresholdNum / pack.price : 0;

  const status = session?.status;
  useEffect(() => {
    if (status === 'SETTLED') {
      const t = setTimeout(() => setRevealed(true), 350);
      return () => clearTimeout(t);
    }
    setRevealed(false);
  }, [status]);

  const onPick = (m: Machine) => {
    setCode(m.code);
    if (!edited) setThreshold(defaultThreshold(m.price));
  };

  // /ripper?pack=<packType> preselects a pack once the live list is available (e.g. from the home marquee).
  const [params] = useSearchParams();
  const wanted = params.get('pack');
  useEffect(() => {
    if (!wanted || code) return;
    const m = machines.find((x) => x.code === wanted);
    if (m) onPick(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, machines]);

  // Optional stream link. Blank is fine; anything typed must be a full https link.
  const [streamUrl, setStreamUrl] = useState('');
  const streamInvalid = streamUrl.trim() !== '' && !cleanStreamUrl(streamUrl);

  const canGoLive = !!machine && thresholdNum >= priceNum && duration !== null && !streamInvalid;

  // The link is saved together with the market, inside the one signature going live already needs:
  // auto-rip signs it into the free create message, a manual market carries it as a memo in the create transaction.
  const cleanedStream = streamUrl.trim() ? cleanStreamUrl(streamUrl) : null;

  const [busy, setBusy] = useState(false);

  // Is the HITZ auto-ripper funded for this price? If not, going live falls back to manual.
  useEffect(() => {
    if (!auto || priceNum <= 0) return;
    let live = true;
    setAutoInfo(null);
    void fetchAutoInfo(priceNum).then((i) => live && setAutoInfo(i));
    return () => {
      live = false;
    };
  }, [auto, priceNum]);
  const autoUnavailable = auto && autoInfo !== null && (!autoInfo.enabled || !autoInfo.ready);

  const onGoLive = async () => {
    if (!wallet || !canGoLive || busy || duration === null) return;
    setError(null);
    setBusy(true);
    if (auto) {
      if (!signMessage) {
        setBusy(false);
        playError();
        setError('This wallet cannot sign messages, which auto-rip needs. Turn auto-rip off to go live manually.');
        return;
      }
      const made = await createAutoMarket({ creator: wallet, packType: pack.id, price: pack.price, chaseThreshold: thresholdNum, durationSecs: duration, streamUrl: cleanedStream, signMessage });
      if (made.ok) {
        setBusy(false);
        if (cleanedStream) {
          if (made.streamSaved) rememberStream(made.rip, cleanedStream);
          else toast({ title: 'Market is live. Stream link not saved', description: 'Add it from the market page.', variant: 'destructive' });
        }
        await refresh();
        playGoLive();
        navigate(`/market/${made.rip}?new=1`);
        return;
      }
      if (!made.code || !AUTO_FALLBACK_CODES.includes(made.code)) {
        setBusy(false);
        playError();
        setError(made.error);
        return;
      }
      // Auto-ripper is low on funds / has no key / no test pack at this price: go live manually and say so.
      toast({ title: 'Auto-rip unavailable, going live manually', description: `${made.error} You will lock and rip this market yourself.` });
    }
    const res = await goLive({ pack, chaseMultiple, durationSecs: duration, streamUrl: cleanedStream });
    setBusy(false);
    // One-screen flow: countdown, lock, rip and reveal all happen on the market page.
    if (res.ok) {
      playGoLive();
      navigate(`/market/${res.sessionId}?new=1`);
    } else {
      playError();
      setError(res.error);
    }
  };

  const reset = () => {
    setLiveId(null);
    setError(null);
  };

  // ───────────── Not connected ─────────────
  if (!connected || !wallet) {
    return (
      <div className="flex flex-col gap-6 pt-6">
        <div>
          <p className="kicker">Ripper dashboard</p>
          <h1 className="mt-2 font-display text-6xl uppercase leading-[0.9]">Go live</h1>
          <p className="mt-4 max-w-[36ch] text-[15px] text-muted-foreground">
            Connect Solflare to open a market on your next Collector Crypt rip. Fans bet while you stream.
          </p>
        </div>
        <SolflareConnectButton size="lg" block />
      </div>
    );
  }

  // ───────────── Setup ─────────────
  if (!session) {
    return (
      <div className="flex flex-col gap-6">
        <header className="flex items-end justify-between gap-3">
          <div>
            <p className="kicker">Ripper dashboard</p>
            <h1 className="mt-2 font-display text-5xl uppercase leading-none">Go live</h1>
          </div>
          <WalletName address={wallet} className="text-sm font-semibold text-muted-foreground" />
        </header>

        <section className="hitz-card flex flex-col gap-4 p-4">
          <h2 className="kicker">1 · Your pack</h2>
          {machines.length === 0 ? (
            <div className="flex flex-col items-start gap-3 rounded-2xl border border-hairline bg-surface-sunken p-4 text-sm" role="status">
              <p className="text-muted-foreground">
                {machinesStatus === 'error' ? `Could not load packs from Collector Crypt. ${machinesError ?? ''}` : 'Loading packs from Collector Crypt…'}
              </p>
              {machinesStatus === 'error' && (
                <button type="button" onClick={() => void reload()} className="font-semibold underline underline-offset-4">
                  Retry
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-4" role="radiogroup" aria-label="Pack">
              {groups.map((g) => (
                <div key={g.category} className="flex flex-col gap-2">
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">{g.category}</p>
                  <div className="grid grid-cols-2 gap-2">
                    {g.machines.map((m) => (
                      <button
                        key={m.code}
                        type="button"
                        role="radio"
                        aria-checked={code === m.code}
                        onClick={() => onPick(m)}
                        className={cn(
                          'flex items-center gap-3 rounded-2xl border p-2 text-left transition-all duration-200 ease-hitz',
                          code === m.code ? 'border-foreground bg-surface-raised' : 'border-hairline bg-surface-sunken hover:border-foreground/40',
                        )}
                      >
                        <PackArt pack={buildPack(m.code, m.price)} size="sm" />
                        <span className="flex min-w-0 flex-col">
                          <span className="break-words text-balance text-sm font-semibold leading-tight">{m.name}</span>
                          <span className="font-display text-xl tabular-nums leading-none">{usd(m.price, m.price % 1 !== 0)}</span>
                          <PackStatText packId={m.code} className="mt-1" />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          {machine && <PackStatLine packId={machine.code} packName={machine.name} packPrice={machine.price} className="-mt-2 self-start" />}
          <p className="text-xs text-muted-foreground">
            After you lock, you buy and open this pack right here in HITZ (Test mode on devnet, or Real mode on mainnet). The market settles on that exact pack; if its type or price differs, every bet is refunded.
          </p>
        </section>

        <section className="hitz-card chase-card p-4">
          <h2 className="kicker">2 · Chase threshold</h2>
          <p className="mt-1 text-xs text-muted-foreground">CHASE pays YES if the pulled card is worth at least this much.</p>
          <label className="mt-3 flex items-baseline gap-1 rounded-2xl border border-hairline bg-surface-sunken px-4 py-3 focus-within:border-chase/60">
            <span className="font-display text-3xl text-muted-foreground">$</span>
            <input
              inputMode="decimal"
              value={threshold}
              onChange={(e) => {
                setEdited(true);
                setThreshold(e.target.value.replace(/[^0-9.]/g, ''));
              }}
              // 16px+ keeps iOS Safari from zooming on focus.
              className="w-full bg-transparent font-display text-4xl tabular-nums leading-none text-chase outline-none"
              aria-label="Chase threshold in USD"
            />
            <span className="whitespace-nowrap text-xs font-bold text-muted-foreground">{chaseMultiple > 0 ? `${chaseMultiple.toFixed(chaseMultiple % 1 ? 1 : 0)}× pack` : ''}</span>
          </label>
          {edited && (
            <button
              type="button"
              onClick={() => {
                setEdited(false);
                setThreshold(defaultThreshold(priceNum));
              }}
              className="mt-2 text-xs font-semibold text-muted-foreground underline underline-offset-4"
            >
              Reset to {DEFAULT_CHASE_MULTIPLE}× ({usd(priceNum * DEFAULT_CHASE_MULTIPLE)})
            </button>
          )}
        </section>

        <section className="hitz-card p-4">
          <h2 className="kicker">3 · Betting timer</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            From 1 minute to 24 hours. {auto ? 'Auto-rip locks and rips the moment it ends, even if nobody has the site open.' : 'Lock & rip any time before it ends. If it hits 0:00 first, bets stay open until you lock.'}
          </p>
          <DurationPicker className="mt-3" value={duration} onChange={setDuration} />
        </section>

        <section className="hitz-card p-4">
          <h2 className="kicker">Streaming this rip? (optional)</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Paste your stream link: X, Twitch, YouTube, Kick, TikTok or any https link. Your market gets a red LIVE badge, and Twitch, YouTube and Kick play right on the market page. It is saved with the market, so there is no extra signature.
          </p>
          <input
            type="url"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="https://twitch.tv/yourname"
            value={streamUrl}
            onChange={(e) => setStreamUrl(e.target.value)}
            aria-label="Stream link"
            aria-invalid={streamInvalid}
            // 16px keeps iOS Safari from zooming on focus.
            className={cn(
              'mt-3 w-full rounded-2xl border bg-surface-sunken px-4 py-3 text-base outline-none focus:border-hit/60',
              streamInvalid ? 'border-brick/60' : 'border-hairline',
            )}
          />
          {streamInvalid && (
            <p role="alert" className="mt-2 text-sm font-semibold text-brick">
              That isn&apos;t a full https link. Example: https://twitch.tv/yourname
            </p>
          )}
        </section>

        <section className={cn('hitz-card flex items-start gap-3 p-4', auto && 'border-hit/40')}>
          <div className="min-w-0 flex-1">
            <h2 className="kicker">4 · Auto-rip {auto ? 'on' : 'off'}</h2>
            <p className="mt-1 text-sm">
              {auto ? 'AUTO-RIP ON — this pack opens automatically when the timer ends.' : 'Manual: you lock and rip this market yourself (Test or Real mode).'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {auto
                ? 'Test packs on devnet. HITZ’s auto-ripper locks, buys and opens for you, and the card is credited to your wallet. No signature to go live except one free message. Every market rips on schedule — no one can back out.'
                : 'Real mode (mainnet packs) is always manual.'}
            </p>
            {autoUnavailable && (
              <p role="status" className="mt-2 rounded-xl border border-chase/40 bg-chase/[0.08] p-2 text-xs">
                The auto-ripper can’t cover this pack right now{autoInfo && !autoInfo.enabled ? ' (not set up)' : ' (low on devnet SOL or USDC-Dev)'}. Going live will fall back to manual.
              </p>
            )}
          </div>
          <Switch checked={auto} onCheckedChange={setAuto} aria-label="Auto-rip" />
        </section>

        <button type="button" onClick={() => void onGoLive()} disabled={!canGoLive || busy} className={actionButtonVariants({ tone: 'hit', size: 'xl', block: true })}>
          {busy ? (auto ? 'Sign the free message…' : 'Confirm in Solflare…') : `GO LIVE${auto && !autoUnavailable ? ' · AUTO-RIP' : ''} · ${duration === null ? 'SET TIMER' : fmtDuration(duration).toUpperCase()}`}
        </button>
        <p className="-mt-3 text-center text-xs text-muted-foreground">
          {priceNum > 0 && thresholdNum < priceNum
            ? 'The chase threshold must be at least the pack price.'
            : priceNum > 0
              ? `${pack.name} · chase ≥ ${usd(thresholdNum)}`
              : 'Pick a pack to go live.'}
        </p>
        {error && (
          <p role="alert" className="-mt-3 rounded-2xl border border-brick/40 bg-brick/[0.08] p-3 text-sm text-brick">
            {error}
          </p>
        )}
        <DevnetNote className="-mt-4" />
      </div>
    );
  }

  // ───────────── Live ─────────────
  const total = (a: number, b: number) => a + b;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="kicker">Your market</p>
          <h1 className="line-clamp-2 break-words text-balance font-display text-3xl uppercase leading-[1.05]">{session.pack.name}</h1>
        </div>
        <span className="font-display text-3xl tabular-nums">{usd(session.pack.price)}</span>
      </header>

      <MarketStage session={session} revealed={revealed} />

      <RipperPanel session={session} onReset={reset} />

      <section className="hitz-card flex flex-col gap-5 p-4">
        <Pool title="Hit vs Brick" left={session.pools.HIT} right={session.pools.BRICK} tone="hit" l="HIT" r="BRICK" total={total(session.pools.HIT, session.pools.BRICK)} />
        <Pool title={`Chase ≥ ${usd(session.chaseThreshold)}`} left={session.pools.YES} right={session.pools.NO} tone="chase" l="YES" r="NO" total={total(session.pools.YES, session.pools.NO)} />
        <p className="text-xs tabular-nums text-muted-foreground">
          {session.bettorCount} bettors · {usd(session.pools.HIT + session.pools.BRICK + session.pools.YES + session.pools.NO)} total pooled
        </p>
      </section>

      <BetFeed events={session.feed} />
    </div>
  );
};

function Pool({ title, left, right, tone, l, r, total }: { title: string; left: number; right: number; tone: 'hit' | 'chase'; l: string; r: string; total: number }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className={cn('font-display text-xl uppercase leading-none', tone === 'chase' && 'text-chase')}>{title}</h3>
        <span className="font-display text-xl tabular-nums leading-none">{usd(total)}</span>
      </div>
      <OddsBar left={left} right={right} tone={tone} leftLabel={l} rightLabel={r} />
    </div>
  );
}

export default RipperDashboard;
