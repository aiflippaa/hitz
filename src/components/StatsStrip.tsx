import { useHitz } from '@/hooks/useHitz';
import { useAnimatedNumber } from '@/hooks/useAnimatedNumber';

const int = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/** Exact for small totals (0, 12.5, 480), compact only once it is genuinely large. */
const volumeText = (n: number) => (n < 10_000 ? money.format(n) : compact.format(n));

function Stat({ label, value, format }: { label: string; value: number; format: (n: number) => string }) {
  const shown = useAnimatedNumber(value, { duration: 700 });
  return (
    <div className="flex min-w-0 flex-col gap-1 bg-surface px-2 py-2.5 md:px-4">
      <dd className="truncate font-display text-lg leading-none tabular-nums md:text-2xl">{format(shown)}</dd>
      <dt className="truncate text-[8px] font-bold uppercase tracking-[0.1em] text-muted-foreground md:text-[10px]">{label}</dt>
    </div>
  );
}

/** Protocol totals from the markets that exist. Always shown, even at zero. */
export default function StatsStrip() {
  const { stats } = useHitz();
  return (
    // gap-px over a hairline background draws the dividers in both the 2x2 and 1x4 layouts.
    <dl className="grid grid-cols-4 gap-px overflow-hidden rounded-2xl border border-hairline bg-hairline shadow-card">
      <Stat label="Markets" value={stats.marketsRun} format={(n) => int.format(Math.round(n))} />
      <Stat label="Bets placed" value={stats.betsPlaced} format={(n) => int.format(Math.round(n))} />
      <Stat label="Wagered" value={stats.volume} format={volumeText} />
      <Stat label="Bettors" value={stats.uniqueBettors} format={(n) => int.format(Math.round(n))} />
    </dl>
  );
}
