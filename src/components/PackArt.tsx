import { useEffect, useState } from 'react';
import { useMachine } from '@/hooks/useMachines';
import type { Pack } from '@/lib/types';
import { usd } from '@/lib/format';
import { cn } from '@/lib/utils';

const SIZES = {
  sm: 'h-[72px] w-[54px] text-[9px]',
  md: 'h-32 w-24 text-xs',
  lg: 'h-44 w-32 text-sm',
} as const;

/** Intrinsic pixel size per tier, so the browser reserves the space before the image loads. */
const PX = { sm: { w: 54, h: 72 }, md: { w: 96, h: 128 }, lg: { w: 128, h: 176 } } as const;

/**
 * Official Collector Crypt pack art from /api/machines. Small sizes prefer the thumbnail, larger sizes the
 * transparent render. If an API image fails to load, /public/packs/<packType>.png is tried; if that also
 * fails, the typographic placeholder is shown.
 */
export default function PackArt({ pack, size = 'md', className }: { pack: Pack; size?: keyof typeof SIZES; className?: string }) {
  const machine = useMachine(pack.id);
  const candidates = (size === 'sm'
    ? [machine?.thumb ?? pack.image, machine?.imageNobg ?? pack.imageNobg, machine?.image]
    : [machine?.imageNobg ?? pack.imageNobg, machine?.image, machine?.thumb ?? pack.image]
  )
    .concat(pack.id.includes('_') ? [`/packs/${pack.id}.png`] : [])
    .filter((u, i, a): u is string => !!u && a.indexOf(u) === i);

  const key = candidates.join('|');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => setAttempt(0), [key]);
  const src = candidates[attempt];

  if (src) {
    return (
      <div className={cn('grid shrink-0 place-items-center', SIZES[size], className)}>
        <img
          key={src}
          src={src}
          alt={`${pack.name} pack`}
          width={PX[size].w}
          height={PX[size].h}
          loading="lazy"
          decoding="async"
          onError={() => setAttempt((n) => n + 1)}
          className="h-full w-full object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.25)]"
        />
      </div>
    );
  }

  return (
    <div data-tier={pack.tier} className={cn('pack-art shrink-0', SIZES[size], className)}>
      <div className="pack-art__crimp top-0" />
      <div className="pack-art__crimp bottom-0" />
      <div className="relative z-10 flex h-full flex-col items-center justify-center gap-1 px-1.5 text-center">
        <span className="break-words font-display text-[1.3em] uppercase leading-[0.95]">{pack.name}</span>
        {size !== 'sm' && (
          <span className="mt-1 rounded-full bg-background/50 px-2 py-0.5 text-[0.8em] font-bold tabular-nums">{usd(pack.price)}</span>
        )}
      </div>
    </div>
  );
}
