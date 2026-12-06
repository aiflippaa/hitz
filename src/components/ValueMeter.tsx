import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { usd } from '@/lib/format';
import { cn } from '@/lib/utils';

interface Props {
  value: number;
  packPrice: number;
  chaseThreshold: number;
  delay?: number;
}

function useCountUp(target: number, durationMs: number, delayMs: number) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    const startAt = performance.now() + delayMs;
    const loop = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - startAt) / durationMs));
      setV(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs, delayMs]);
  return v;
}

/** Pulled value vs pack price and chase line. */
export default function ValueMeter({ value, packPrice, chaseThreshold, delay = 0 }: Props) {
  const shown = useCountUp(value, 1100, delay * 1000);
  const max = Math.max(value, chaseThreshold) * 1.12;
  const pct = (v: number) => Math.min(100, (v / max) * 100);
  const tone = value >= chaseThreshold ? 'chase' : value > packPrice ? 'hit' : 'brick';
  const toneText = { hit: 'text-hit text-glow-hit', brick: 'text-brick text-glow-brick', chase: 'text-chase text-glow-chase' }[tone];
  const toneBg = { hit: 'bg-hit', brick: 'bg-brick', chase: 'bg-chase' }[tone];

  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="kicker">Pulled value</div>
          <div className={cn('mt-1 font-display text-5xl leading-none tabular-nums', toneText)}>{usd(shown, true)}</div>
        </div>
        <div className="text-right">
          <div className="font-display text-2xl leading-none tabular-nums">{(value / packPrice).toFixed(2)}x</div>
          <div className="text-[11px] text-muted-foreground">of pack price</div>
        </div>
      </div>

      <div className="relative mt-5 h-3 rounded-full bg-surface-sunken">
        <motion.div
          className={cn('h-full rounded-full', toneBg)}
          initial={{ width: 0 }}
          animate={{ width: `${pct(value)}%` }}
          transition={{ duration: 1.1, ease: [0.2, 0.8, 0.2, 1], delay }}
        />
        <span className="absolute -top-1 h-5 w-0.5 rounded-full bg-foreground" style={{ left: `${pct(packPrice)}%` }} />
        <span className="absolute -top-1 h-5 w-0.5 rounded-full bg-chase" style={{ left: `${pct(chaseThreshold)}%` }} />
      </div>
      <div className="relative mt-2 h-4 text-[10px] font-bold uppercase tracking-wider tabular-nums">
        <span className="absolute -translate-x-1/2 whitespace-nowrap text-foreground" style={{ left: `${Math.max(8, pct(packPrice))}%` }}>
          Pack {usd(packPrice)}
        </span>
        <span className="absolute -translate-x-1/2 whitespace-nowrap text-chase" style={{ left: `${Math.min(84, pct(chaseThreshold))}%` }}>
          Chase {usd(chaseThreshold)}
        </span>
      </div>
    </div>
  );
}
