import { useState } from 'react';
import { HITZ_CONFIG } from '@/lib/config';
import { fmtDuration } from '@/lib/clock';
import { cn } from '@/lib/utils';

const { minDurationSecs: MIN, maxDurationSecs: MAX } = HITZ_CONFIG;

/** Parses the custom inputs into seconds, or an inline error. Blank fields count as 0. */
export function parseCustom(hours: string, minutes: string): { secs: number | null; error: string | null } {
  const h = hours.trim() === '' ? 0 : Number(hours);
  const m = minutes.trim() === '' ? 0 : Number(minutes);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || m < 0) return { secs: null, error: 'Use whole numbers for hours and minutes.' };
  const secs = h * 3600 + m * 60;
  if (secs < MIN) return { secs: null, error: 'Minimum is 1 minute.' };
  if (secs > MAX) return { secs: null, error: 'Maximum is 24 hours.' };
  return { secs, error: null };
}

interface Props {
  /** Selected duration in seconds, or null while the custom inputs are invalid. */
  value: number | null;
  onChange: (secs: number | null) => void;
  /** Reports whether the custom fields are open, so the parent can show the right error. */
  className?: string;
}

/** Preset chips (1m to 24h) plus a Custom option with hours + minutes. Range: 1 minute to 24 hours. */
export default function DurationPicker({ value, onChange, className }: Props) {
  const isPreset = value != null && (HITZ_CONFIG.timerOptions as readonly number[]).includes(value);
  const [custom, setCustom] = useState(false);
  const [hours, setHours] = useState('0');
  const [minutes, setMinutes] = useState('10');
  const parsed = parseCustom(hours, minutes);
  const showError = custom && parsed.error;

  const pick = (secs: number) => {
    setCustom(false);
    onChange(secs);
  };
  const openCustom = () => {
    setCustom(true);
    onChange(parseCustom(hours, minutes).secs);
  };
  const edit = (h: string, m: string) => {
    setHours(h);
    setMinutes(m);
    onChange(parseCustom(h, m).secs);
  };

  return (
    <div className={className}>
      <div role="radiogroup" aria-label="Betting timer" className="grid grid-cols-3 gap-2">
        {HITZ_CONFIG.timerOptions.map((s) => {
          const active = !custom && isPreset && value === s;
          return (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => pick(s)}
              className={cn(
                'min-h-[48px] rounded-2xl border-2 font-display text-xl uppercase tracking-wide transition-colors duration-200 ease-hitz',
                active ? 'border-hit bg-hit/[0.1] text-hit' : 'border-hairline bg-surface-sunken text-muted-foreground hover:text-foreground',
              )}
            >
              {fmtDuration(s)}
            </button>
          );
        })}
        <button
          type="button"
          role="radio"
          aria-checked={custom}
          onClick={openCustom}
          className={cn(
            'col-span-3 min-h-[48px] rounded-2xl border-2 font-display text-xl uppercase tracking-wide transition-colors duration-200 ease-hitz',
            custom ? 'border-hit bg-hit/[0.1] text-hit' : 'border-hairline bg-surface-sunken text-muted-foreground hover:text-foreground',
          )}
        >
          Custom
        </button>
      </div>

      {custom && (
        <div className="mt-3 flex items-end gap-3">
          <label className="flex flex-1 flex-col gap-1">
            <span className="kicker">Hours</span>
            <input
              inputMode="numeric"
              value={hours}
              onChange={(e) => edit(e.target.value.replace(/[^0-9]/g, '').slice(0, 2), minutes)}
              aria-label="Hours"
              // 16px+ keeps iOS Safari from zooming on focus.
              className="w-full rounded-2xl border border-hairline bg-surface-sunken px-4 py-3 font-display text-3xl tabular-nums leading-none outline-none focus:border-hit/60"
            />
          </label>
          <label className="flex flex-1 flex-col gap-1">
            <span className="kicker">Minutes</span>
            <input
              inputMode="numeric"
              value={minutes}
              onChange={(e) => edit(hours, e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
              aria-label="Minutes"
              className="w-full rounded-2xl border border-hairline bg-surface-sunken px-4 py-3 font-display text-3xl tabular-nums leading-none outline-none focus:border-hit/60"
            />
          </label>
        </div>
      )}
      {showError && (
        <p role="alert" className="mt-2 text-sm font-semibold text-brick">
          {parsed.error}
        </p>
      )}
      {custom && !parsed.error && parsed.secs != null && <p className="mt-2 text-xs text-muted-foreground">Betting stays open for {fmtDuration(parsed.secs)}.</p>}
    </div>
  );
}
