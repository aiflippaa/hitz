import { Copy, ExternalLink, MonitorPlay, Share2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import DevnetNote from '@/components/DevnetNote';
import InAppRip from '@/components/InAppRip';
import QrCode from '@/components/QrCode';
import ResultTag from '@/components/ResultTag';
import { useHitz } from '@/hooks/useHitz';
import { useNow } from '@/hooks/useNow';
import { useToast } from '@/hooks/use-toast';
import { setLocking, useIsLocking } from '@/lib/autoLock';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { usd } from '@/lib/format';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

/**
 * Everything the ripper needs for their own market, in one place (market page and dashboard):
 * LOCK & RIP (auto-fires at 0:00 via AutoLockWatcher), the Test/Real rip card with RIP PACK, share / QR / OBS link.
 */
export default function RipperPanel({ session, onReset }: { session: RipSession; onReset?: () => void }) {
  const { lockRip } = useHitz();
  const { toast } = useToast();
  const now = useNow(500);
  const locking = useIsLocking(session.id);
  const [error, setError] = useState<string | null>(null);

  const marketUrl = useMemo(() => `${window.location.origin}/market/${session.id}`, [session.id]);
  const overlayUrl = useMemo(() => `${window.location.origin}/overlay/${session.id}`, [session.id]);
  const countdownDone = now >= session.closesAt;
  const realSig = session.result?.ripTx ?? null;

  const onLock = async () => {
    if (locking) return;
    setError(null);
    setLocking(session.id, true);
    const res = await lockRip(session.id);
    setLocking(session.id, false);
    if (!res.ok) setError(res.error);
  };

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: `${what} copied` });
    } catch {
      toast({ title: 'Copy failed', description: text, variant: 'destructive' });
    }
  };

  const share = async () => {
    const text = `Bet on my ${session.pack.name} rip on HITZ`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'HITZ', text, url: marketUrl });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
      }
    }
    void copy(marketUrl, 'Market link');
  };

  const { status } = session;
  const result = session.result;

  return (
    <div className="flex flex-col gap-4">
      {status === 'OPEN' && (
        <div className="flex flex-col gap-2">
          <p className="text-center font-display text-xl uppercase leading-none text-chase">You&apos;re the ripper on this one</p>
          <button
            type="button"
            disabled={locking}
            onClick={() => void onLock()}
            className={cn(actionButtonVariants({ tone: countdownDone ? 'hit' : 'primary', size: 'xl', block: true }), countdownDone && !locking && 'animate-pulse')}
          >
            {locking ? 'Locking… confirm in Solflare' : 'Lock & rip'}
          </button>
          <p className="text-center text-xs text-muted-foreground">
            {locking
              ? 'Waiting for your signature. Betting stops the moment the lock lands.'
              : countdownDone
                ? 'Timer ended. Bets stay open until you lock. Solflare opens automatically; tap again if you closed it.'
                : 'Lock early any time, or it locks itself at 0:00 (Solflare opens for you). Ripper wallets cannot bet on their own market.'}
          </p>
          <DevnetNote />
        </div>
      )}

      {status === 'LOCKED' && <InAppRip session={session} watchMsg={null} />}

      {status === 'RIPPING' && <p className="text-center text-sm text-muted-foreground">Rip detected. Revealing…</p>}

      {(status === 'SETTLED' || status === 'VOID') && (
        <section className="hitz-card flex flex-col gap-3 p-5 text-center">
          {status === 'SETTLED' && result ? (
            <>
              <p className="kicker">Result</p>
              <div className="flex justify-center gap-2">
                <ResultTag kind={result.hit ? 'hit' : 'brick'} holo={result.hit} size="xl">
                  {result.hit ? 'Hit' : 'Brick'}
                </ResultTag>
                {result.chase && (
                  <ResultTag kind="chase" holo size="xl">
                    Chase
                  </ResultTag>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {result.card.name} · <b className="tabular-nums text-foreground">{usd(result.card.value, true)}</b> vs {usd(session.pack.price)} pack
              </p>
              {realSig && (
                <a
                  href={`https://solscan.io/tx/${realSig}${result.ripMode === 'test' ? '?cluster=devnet' : ''}`}
                  target="_blank"
                  rel="noreferrer"
                  className={actionButtonVariants({ tone: 'ghost', size: 'md', block: true })}
                >
                  Verify on Solscan <ExternalLink className="h-4 w-4" />
                </a>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{session.voidReason ?? 'This market was voided and refunded.'}</p>
          )}
          {onReset ? (
            <button type="button" onClick={onReset} className={actionButtonVariants({ tone: 'primary', size: 'lg', block: true })}>
              Start another rip
            </button>
          ) : (
            <Link to="/ripper" className={actionButtonVariants({ tone: 'primary', size: 'lg', block: true })}>
              Start another rip
            </Link>
          )}
        </section>
      )}

      {error && (
        <p role="alert" className="rounded-2xl border border-brick/40 bg-brick/[0.08] p-3 text-sm text-brick">
          {error}
        </p>
      )}

      {(status === 'OPEN' || status === 'LOCKED') && (
        <section className="hitz-card flex flex-col items-center gap-4 p-4 sm:flex-row">
          <QrCode value={marketUrl} size={132} />
          <div className="flex w-full min-w-0 flex-1 flex-col gap-2">
            <p className="kicker">Share the market</p>
            <p className="truncate rounded-xl bg-surface-sunken px-3 py-2.5 font-mono text-xs">{marketUrl}</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => void copy(marketUrl, 'Market link')} className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}>
                <Copy className="h-4 w-4" /> Copy
              </button>
              <button type="button" onClick={() => void share()} className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}>
                <Share2 className="h-4 w-4" /> Share
              </button>
            </div>
            <button type="button" onClick={() => void copy(`${overlayUrl}?layout=horizontal`, 'Overlay URL')} className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}>
              <MonitorPlay className="h-4 w-4" /> OBS link
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
