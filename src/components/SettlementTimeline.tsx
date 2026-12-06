import { Check, Loader2 } from 'lucide-react';
import { fmtSlot } from '@/lib/format';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

export default function SettlementTimeline({ session }: { session: RipSession }) {
  const s = session.status;
  const steps = [
    {
      label: 'Betting locked onchain',
      detail: session.lockSlot ? `Devnet slot ${fmtSlot(session.lockSlot)}` : undefined,
      done: !!session.lockedAt,
    },
    {
      label: 'Rip signed on Collector Crypt',
      detail: session.result?.ripSlot ? `Mainnet slot ${fmtSlot(session.result.ripSlot)}` : session.result ? 'Confirmed' : 'Waiting for the ripper',
      done: s === 'RIPPING' || s === 'SETTLED',
    },
    { label: 'Resolver reads first rip after lock', detail: undefined, done: s === 'SETTLED' },
    { label: 'Markets settled', detail: undefined, done: s === 'SETTLED' },
  ];
  const activeIdx = steps.findIndex((x) => !x.done);

  return (
    <ol className="flex flex-col">
      {steps.map((step, i) => {
        const active = i === activeIdx && s !== 'VOID';
        return (
          <li key={step.label} className="relative flex gap-3 pb-4 last:pb-0">
            {i < steps.length - 1 && (
              <span className={cn('absolute left-[13px] top-7 h-[calc(100%-20px)] w-px', step.done ? 'bg-hit/50' : 'bg-hairline')} />
            )}
            <span
              className={cn(
                'grid h-7 w-7 shrink-0 place-items-center rounded-full border',
                step.done ? 'border-hit bg-hit text-hit-foreground' : active ? 'border-chase text-chase' : 'border-hairline text-muted-foreground',
              )}
            >
              {step.done ? <Check className="h-4 w-4" strokeWidth={3} /> : active ? <Loader2 className="h-4 w-4 animate-spin" /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
            </span>
            <div className="pt-0.5">
              <div className={cn('text-sm font-semibold', !step.done && !active && 'text-muted-foreground')}>{step.label}</div>
              {step.detail && <div className="text-xs tabular-nums text-muted-foreground">{step.detail}</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
