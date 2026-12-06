import { Check, Loader2, X } from 'lucide-react';
import RipResultCard from './RipResultCard';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { usd } from '@/lib/format';
import type { FixtureRun, RipFixture } from '@/lib/rips/fixtures';
import { cn } from '@/lib/utils';

export type FixtureState = { status: 'idle' } | { status: 'running' } | { status: 'done'; run: FixtureRun };

/** One built-in rip: expected vs actual for every field, then the parsed card. */
export default function RipFixtureTest({ fixture, state, onRun, disabled }: { fixture: RipFixture; state: FixtureState; onRun: () => void; disabled: boolean }) {
  const e = fixture.expected;
  const run = state.status === 'done' ? state.run : null;

  return (
    <section className="flex flex-col gap-3">
      <div className="hitz-card p-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="kicker">{fixture.title} · expected</p>
            <h3 className="mt-1 font-display text-2xl uppercase leading-none">
              <span className={e.outcome === 'HIT' ? 'text-hit' : 'text-brick'}>{e.outcome}</span>{' '}
              <span className="text-muted-foreground">·</span> {e.packType} → {usd(e.cardValueUsd, true)}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {run && <Verdict pass={run.pass} />}
            <button type="button" onClick={onRun} disabled={disabled} className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}>
              {state.status === 'running' ? <Loader2 className="h-4 w-4 animate-spin" /> : run ? 'Re-run' : 'Run'}
            </button>
          </div>
        </header>

        {run && (
          <div className="-mx-4 mt-4 overflow-x-auto px-4">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead>
                <tr className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                  <th className="py-2 pr-3 font-bold">Field</th>
                  <th className="py-2 pr-3 font-bold">Expected</th>
                  <th className="py-2 pr-3 font-bold">Actual</th>
                  <th className="w-8 py-2" />
                </tr>
              </thead>
              <tbody>
                {run.checks.map((c) => (
                  <tr key={c.label} className="border-t border-hairline/70 align-top">
                    <td className="py-2 pr-3 text-muted-foreground">{c.label}</td>
                    <td className="py-2 pr-3 font-medium">{c.expected}</td>
                    <td className={cn('break-words py-2 pr-3 font-medium', !c.pass && 'text-brick')}>{c.actual}</td>
                    <td className="py-2">
                      {c.pass ? <Check className="h-4 w-4 text-hit" strokeWidth={3} /> : <X className="h-4 w-4 text-brick" strokeWidth={3} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {run?.rip && <RipResultCard rip={run.rip} />}
    </section>
  );
}

function Verdict({ pass }: { pass: boolean }) {
  return (
    <span
      className={cn(
        'rounded-full border px-3 py-1 text-xs font-extrabold uppercase tracking-[0.14em]',
        pass ? 'border-hit/40 bg-hit/10 text-hit' : 'border-brick/40 bg-brick/10 text-brick',
      )}
    >
      {pass ? 'Pass' : 'Fail'}
    </span>
  );
}
