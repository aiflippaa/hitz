import { useEffect, useRef, useState } from 'react';
import { HITZ_CONFIG } from '@/lib/config';
import { amount as fmtAmount } from '@/lib/format';
import { cn } from '@/lib/utils';

interface Props {
  value: number;
  onChange: (v: number) => void;
  balance?: number;
  showBalance?: boolean;
}

const PRESETS: readonly number[] = HITZ_CONFIG.betPresets;

const chip =
  'h-12 rounded-2xl border text-base font-bold tabular-nums transition-all duration-200 ease-hitz active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const idle = 'border-hairline bg-surface-raised text-foreground/85 hover:border-foreground/30';
const active = 'border-foreground bg-foreground text-background shadow-[0_0_24px_-6px_hsl(var(--foreground)/0.5)]';

/** Stake picker: 1 · 5 · 10 · 25 USDC presets plus a custom amount. */
export default function AmountChips({ value, onChange, balance = 0, showBalance = false }: Props) {
  const [custom, setCustom] = useState(() => !PRESETS.includes(value));
  const [draft, setDraft] = useState(() => (PRESETS.includes(value) ? '' : String(value)));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (custom) inputRef.current?.focus();
  }, [custom]);

  return (
    <section aria-label="Bet amount">
      <div className="mb-2 flex items-baseline justify-between">
        <span className="kicker">Amount · Test USDC (bets)</span>
        {showBalance && <span className="text-xs tabular-nums text-muted-foreground">Balance {fmtAmount(balance)}</span>}
      </div>
      <div className="grid grid-cols-5 gap-2">
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => {
              setCustom(false);
              onChange(p);
            }}
            className={cn(chip, !custom && value === p ? active : idle)}
            aria-pressed={!custom && value === p}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setCustom(true);
            const n = parseFloat(draft);
            if (n > 0) onChange(n);
          }}
          className={cn(chip, 'text-xs uppercase tracking-wider', custom ? active : idle)}
          aria-pressed={custom}
        >
          Custom
        </button>
      </div>
      {custom && (
        <label className="mt-2 flex items-baseline gap-1 rounded-2xl border border-foreground/30 bg-surface-sunken px-4 py-2.5">
          <span className="font-display text-2xl text-muted-foreground">$</span>
          <input
            ref={inputRef}
            inputMode="decimal"
            placeholder="0"
            value={draft}
            onChange={(e) => {
              const v = e.target.value.replace(/[^0-9.]/g, '');
              setDraft(v);
              onChange(Math.max(0, parseFloat(v) || 0));
            }}
            // 16px+ prevents iOS Safari from zooming on focus.
            className="w-full bg-transparent font-display text-3xl tabular-nums leading-none outline-none placeholder:text-muted-foreground/50"
            aria-label="Custom bet amount in test USDC"
          />
          <span className="text-xs font-bold text-muted-foreground">USDC</span>
        </label>
      )}
    </section>
  );
}
