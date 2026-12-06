import type { ReactNode } from 'react';
import { TONE_TEXT as TONE, type RingTone } from '@/lib/tones';
import { cn } from '@/lib/utils';

interface Props {
  /** 1 = full ring, 0 = empty. */
  progress: number;
  tone?: RingTone;
  /** Track/stroke thickness in viewBox units (ring is 100 units wide). */
  thickness?: number;
  glow?: boolean;
  pulse?: boolean;
  className?: string;
  children?: ReactNode;
}

/** Resolution-independent circular countdown. Size it with className (w/h); put anything inside via children. */
export default function CountdownRing({ progress, tone = 'hit', thickness = 3, glow = true, pulse = false, className, children }: Props) {
  const r = 50 - thickness / 2 - 1;
  const c = 2 * Math.PI * r;
  const p = Math.min(1, Math.max(0, progress));

  return (
    <div className={cn('relative grid shrink-0 place-items-center', className)}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" strokeWidth={thickness} className="text-hairline" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p)}
          className={cn(TONE[tone], 'transition-[stroke-dashoffset,color] duration-200 ease-linear', pulse && 'animate-pulse')}
          style={glow ? { filter: 'drop-shadow(0 0 3px currentColor)' } : undefined}
        />
      </svg>
      {children && <div className="relative">{children}</div>}
    </div>
  );
}
