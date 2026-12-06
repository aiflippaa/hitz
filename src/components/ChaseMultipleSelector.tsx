import { HITZ_CONFIG } from '@/lib/config';
import { usd } from '@/lib/format';
import { cn } from '@/lib/utils';

interface Props {
  value: number;
  onChange: (v: number) => void;
  packPrice?: number;
}

export default function ChaseMultipleSelector({ value, onChange, packPrice }: Props) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <span className="kicker">Chase threshold</span>
        {packPrice !== undefined && (
          <span className="text-xs font-bold tabular-nums text-chase">≥ {usd(packPrice * value)}</span>
        )}
      </div>
      <div role="radiogroup" className="grid grid-cols-3 gap-2 rounded-2xl border border-hairline bg-surface-sunken p-1">
        {HITZ_CONFIG.chaseMultipleOptions.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={value === m}
            onClick={() => onChange(m)}
            className={cn(
              'h-11 rounded-xl font-display text-xl uppercase transition-all duration-200 ease-hitz',
              value === m ? 'bg-chase text-chase-foreground shadow-glow-chase' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {m}x
          </button>
        ))}
      </div>
    </div>
  );
}
