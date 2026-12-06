import { Check, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNow } from '@/hooks/useNow';
import { fetchRipPacks, type RipPack } from '@/lib/gacha';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

const SLOW_MS = 90_000;
const REFUND_AFTER_MS = 15 * 60_000;

/** Polls the HITZ packs for this rip while it is locked/ripping: purchase signature, opened card, insured value. */
export function usePackProgress(session: RipSession): RipPack | null {
  const [pack, setPack] = useState<RipPack | null>(null);
  const active = session.status === 'LOCKED' || session.status === 'RIPPING';
  useEffect(() => {
    if (!active) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const packs = await fetchRipPacks(session.id);
        if (live) setPack(packs.find((p) => p.opened_at && p.card_mint) ?? packs.find((p) => p.purchase_sig) ?? packs[0] ?? null);
      } catch {
        /* keep polling */
      }
      if (live) timer = setTimeout(poll, 3000);
    };
    void poll();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [session.id, active]);
  return pack;
}

type StepState = 'done' | 'active' | 'todo';
interface Step {
  label: string;
  state: StepState;
}

/** Remembers when each step became active, so "taking too long" is measured per step. */
function useStepClock(activeLabel: string | undefined) {
  const since = useRef<{ label?: string; at: number }>({ at: Date.now() });
  if (since.current.label !== activeLabel) since.current = { label: activeLabel, at: Date.now() };
  return since.current.at;
}

function StepList({ steps }: { steps: Step[] }) {
  return (
    <ol className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5" aria-live="polite">
      {steps.map((s, i) => (
        <li key={s.label} className="flex items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.1em]',
              s.state === 'done' && 'border-hit/40 bg-hit/10 text-hit',
              s.state === 'active' && 'border-chase/50 bg-chase/10 text-chase',
              s.state === 'todo' && 'border-hairline text-muted-foreground',
            )}
          >
            {s.state === 'done' && <Check className="h-3 w-3" strokeWidth={3} />}
            {s.state === 'active' && <Loader2 className="h-3 w-3 animate-spin" />}
            {s.label}
          </span>
          {i < steps.length - 1 && <span className="text-muted-foreground" aria-hidden>→</span>}
        </li>
      ))}
    </ol>
  );
}

const mins = (ms: number) => Math.max(1, Math.ceil(ms / 60_000));

/**
 * Live tracker for a locked market. Before the card exists: LOCKED ✓ → BUYING → OPENING → REVEALING.
 * Once the card is detected the steps switch to: Card detected ✓ → Reading value → Settling onchain → Settled ✓,
 * and any step stuck over 90s explains why and what happens next.
 */
export default function RipProgress({ session }: { session: RipSession }) {
  const pack = usePackProgress(session);
  const now = useNow(1000);
  const bought = !!pack?.purchase_sig;
  const opened = !!(pack?.opened_at && pack.card_mint);
  const valueKnown = pack?.insured_value != null;

  const settling = opened;
  let steps: Step[];
  let activeLabel: string | undefined;
  if (!settling) {
    const active = !bought ? 'Buying' : 'Opening';
    activeLabel = active;
    steps = [
      { label: 'Locked', state: 'done' },
      { label: 'Buying', state: bought ? 'done' : 'active' },
      { label: 'Opening', state: bought ? 'active' : 'todo' },
      { label: 'Revealing', state: 'todo' },
    ];
  } else {
    activeLabel = valueKnown ? 'Settling onchain' : 'Reading value';
    steps = [
      { label: 'Card detected', state: 'done' },
      { label: 'Reading value', state: valueKnown ? 'done' : 'active' },
      { label: 'Settling onchain', state: valueKnown ? 'active' : 'todo' },
      { label: 'Settled', state: 'todo' },
    ];
  }

  const since = useStepClock(activeLabel);
  const slow = now - since > SLOW_MS;
  const refundIn = session.lockedAt ? Math.max(0, session.lockedAt + REFUND_AFTER_MS - now) : REFUND_AFTER_MS;

  let note: string | null = null;
  if (slow) {
    if (activeLabel === 'Buying') note = `Waiting on the ripper to approve the pack purchase. If no pack is bought, every bet refunds automatically in about ${mins(refundIn)} min.`;
    else if (activeLabel === 'Opening') note = `The payment is sent, but Collector Crypt hasn't released the card yet. This usually clears itself. If it doesn't, bets refund in about ${mins(refundIn)} min.`;
    else if (activeLabel === 'Reading value') note = `Waiting on Collector Crypt's value for this card. Auto-refund in ${mins(refundIn)} min if it doesn't arrive.`;
    else note = `The value is in, but the settlement transaction is taking longer than usual (devnet can be slow). It keeps retrying; if it never lands, bets refund in about ${mins(refundIn)} min.`;
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <StepList steps={steps} />
      {note && (
        <p role="status" className="max-w-[40ch] rounded-xl border border-chase/30 bg-chase/[0.06] p-2.5 text-xs text-muted-foreground">
          {note}
        </p>
      )}
    </div>
  );
}
