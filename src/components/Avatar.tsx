import { useMemo } from 'react';
import { cn } from '@/lib/utils';

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic mirrored 5x5 avatar generated from the wallet address. */
export default function Avatar({ seed, size = 48, className }: { seed: string; size?: number; className?: string }) {
  const { cells, hue } = useMemo(() => {
    let x = hash(seed) || 1;
    const next = () => {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      return (x >>> 0) / 4294967296;
    };
    const hue = Math.floor(next() * 360);
    const cells: [number, number][] = [];
    for (let y = 0; y < 5; y++) {
      for (let c = 0; c < 3; c++) {
        if (next() > 0.5) {
          cells.push([c, y]);
          if (c < 2) cells.push([4 - c, y]);
        }
      }
    }
    return { cells, hue };
  }, [seed]);

  return (
    <svg
      viewBox="0 0 5 5"
      width={size}
      height={size}
      role="img"
      aria-label="Generated avatar"
      className={cn('shrink-0 rounded-xl border border-hairline', className)}
      style={{ background: `hsl(${hue} 30% 14%)` }}
    >
      {cells.map(([cx, cy]) => (
        <rect key={`${cx}-${cy}`} x={cx} y={cy} width="1" height="1" fill={`hsl(${hue} 70% 62%)`} />
      ))}
    </svg>
  );
}
