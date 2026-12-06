import { useWallet } from '@solana/wallet-adapter-react';
import { Check, ExternalLink, Loader2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useNow } from '@/hooks/useNow';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { fmtClock } from '@/lib/clock';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

type StepState = 'done' | 'active' | 'todo' | 'failed';

/** Judges' line: shown on every auto market. */
export const AUTO_PROMISE = 'Every market rips on schedule — no one can back out.';

const STAGES = ['Timer', 'Lock', 'Buy pack', 'Open', 'Settle'];

/** Which stage is running, from the market status and the server's auto step. */
function activeStage(s: RipSession): number {
  if (s.status === 'SETTLED') return STAGES.length;
  if (s.status === 'OPEN') return 0;
  if (s.status === 'RIPPING') return 3;
  switch (s.auto?.step) {
    case 'locking':
      return 1;
    case 'locked':
    case 'buying':
      return 2;
    case 'bought':
    case 'opening':
      return 3;
    case 'opened':
      return 4;
    default:
      return 2;
  }
}

// d/h/m/s aware, so a 23h market reads "23h 14m" and not "874:12".
const mmss = (ms: number) => fmtClock(Math.max(0, Math.ceil(ms / 1000)));

/**
 * Auto-rip markets. The creator sees AUTO-RIP ON with a live tracker (timer → lock → buy → open → settle);
 * everyone else sees the one-line promise. The HITZ auto-ripper wallet is the onchain ripper, so nobody signs to lock or rip.
 */
export default function AutoRipPanel({ session }: { session: RipSession }) {
  const { publicKey } = useWallet();
  const now = useNow(1000);
  const auto = session.auto;
  if (!auto) return null;

  const me = publicKey?.toBase58();
  const isCreator = !!me && me === auto.creator;
  const failed = auto.step === 'failed' || !!auto.error;
  const stage = activeStage(session);
  const stuckOpen = failed && session.status === 'OPEN';
  const stuckLocked = failed && session.status === 'LOCKED';
  const lockedAt = session.lockedAt;

  const steps = STAGES.map((label, i): { label: string; state: StepState } => {
    if (failed && i === stage) return { label, state: 'failed' };
    if (i < stage) return { label, state: 'done' };
    if (i === stage) return { label, state: 'active' };
    return { label, state: 'todo' };
  });

  if (!isCreator) {
    return (
      <section className="hitz-card flex flex-col gap-1 p-3 text-center" role="note">
        <p className="kicker">Auto-rip</p>
        <p className="text-sm font-semibold">{AUTO_PROMISE}</p>
        {me === auto.autoRipper && <p className="text-xs text-muted-foreground">This is the HITZ auto-ripper wallet, so it can&apos;t bet on this market.</p>}
      </section>
    );
  }

  return (
    <section className="hitz-card flex flex-col gap-3 border-hit/40 p-4">
      <div>
        <p className="font-display text-2xl uppercase leading-none text-hit">Auto-rip on</p>
        <p className="mt-1 text-sm text-muted-foreground">This pack opens automatically when the timer ends. No signatures, nothing to click.</p>
      </div>

      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1.5" aria-live="polite">
        {steps.map((s, i) => (
          <li key={s.label} className="flex items-center gap-2">
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.1em]',
                s.state === 'done' && 'border-hit/40 bg-hit/10 text-hit',
                s.state === 'active' && 'border-chase/50 bg-chase/10 text-chase',
                s.state === 'todo' && 'border-hairline text-muted-foreground',
                s.state === 'failed' && 'border-brick/50 bg-brick/10 text-brick',
              )}
            >
              {s.state === 'done' && <Check className="h-3 w-3" strokeWidth={3} />}
              {s.state === 'active' && <Loader2 className="h-3 w-3 animate-spin" />}
              {s.state === 'failed' && <X className="h-3 w-3" strokeWidth={3} />}
              {s.label}
            </span>
            {i < steps.length - 1 && (
              <span className="text-muted-foreground" aria-hidden>
                →
              </span>
            )}
          </li>
        ))}
      </ol>

      {session.status === 'OPEN' && !failed && (
        <p className="text-sm tabular-nums">
          {now < session.closesAt ? (
            <>
              Locks and rips in <b>{mmss(session.closesAt - now)}</b>
            </>
          ) : (
            <>Timer ended. Locking now. This usually takes under a minute.</>
          )}
        </p>
      )}
      {session.status === 'LOCKED' && !failed && lockedAt && (
        <p className="text-sm text-muted-foreground">Locked. Buying and opening the pack. The card is credited to your wallet.</p>
      )}

      {stuckOpen && (
        <p role="alert" className="rounded-2xl border border-brick/40 bg-brick/[0.08] p-3 text-sm text-brick">
          Auto-lock failed: {auto.error ?? 'unknown error'}. The program has no refund path for a market that never locks, so this one will show as STALE and no longer take bets.{' '}
          <Link to="/ripper" className="font-bold underline underline-offset-4">
            Start a new market
          </Link>
        </p>
      )}
      {stuckLocked && (
        <p role="alert" className="rounded-2xl border border-brick/40 bg-brick/[0.08] p-3 text-sm text-brick">
          Auto-rip failed after the lock: {auto.error ?? 'unknown error'}. Nothing was bought. Every bet refunds automatically about 15 minutes after the lock.{' '}
          <Link to="/ripper" className="font-bold underline underline-offset-4">
            Start a new market
          </Link>
        </p>
      )}
      {!failed && auto.error && <p className="text-xs text-muted-foreground">{auto.error}</p>}

      <p className="text-xs text-muted-foreground">
        You&apos;re the creator, so you can&apos;t bet on this market (the HITZ auto-ripper wallet can&apos;t either). {AUTO_PROMISE}
      </p>
      {auto.purchaseSig && (
        <a
          href={`https://solscan.io/tx/${auto.purchaseSig}${session.result?.ripMode === 'real' ? '' : '?cluster=devnet'}`}
          target="_blank"
          rel="noreferrer"
          className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}
        >
          Pack purchase on Solscan <ExternalLink className="h-4 w-4" />
        </a>
      )}
    </section>
  );
}
