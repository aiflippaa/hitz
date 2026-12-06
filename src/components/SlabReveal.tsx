import { motion } from 'framer-motion';
import CardArt from './CardArt';
import PackArt from './PackArt';
import { usd } from '@/lib/format';
import type { Outcome, Pack, PulledCard } from '@/lib/types';
import { cn } from '@/lib/utils';

interface Props {
  pack: Pack;
  card?: PulledCard;
  outcome?: Outcome;
  flipped: boolean;
  className?: string;
}

const GLOW: Record<Outcome, string> = {
  hit: 'shadow-glow-hit',
  brick: 'shadow-glow-brick',
  chase: 'shadow-glow-chase',
};

/** Graded slab that flips in 3D from the real pack machine art (while OPEN/LOCKED) to the pulled card. */
export default function SlabReveal({ pack, card, outcome, flipped, className }: Props) {
  return (
    <div className={cn('slab-scene h-[320px] w-[200px]', className)}>
      <motion.div
        className="relative h-full w-full"
        style={{ transformStyle: 'preserve-3d' }}
        initial={false}
        animate={flipped ? { rotateY: 180, y: 0 } : { rotateY: [0, -6, 6, 0], y: [0, -4, 0] }}
        transition={flipped ? { duration: 0.95, ease: [0.2, 0.8, 0.2, 1] } : { duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
      >
        {/* Sealed back */}
        <div className="slab-face slab-shell">
          <div className="slab-label flex items-start justify-between gap-2">
            <span className="line-clamp-2 min-w-0 break-words text-[10px] font-extrabold uppercase leading-tight">{pack.name}</span>
            <span className="shrink-0 text-[10px] font-bold tabular-nums">{usd(pack.price, pack.price % 1 !== 0)}</span>
          </div>
          <div className="slab-sealed flex min-h-0 flex-1 items-center justify-center rounded-[10px] p-2">
            <PackArt pack={pack} size="lg" className="h-full w-full" />
          </div>
        </div>

        {/* Card face */}
        <div className={cn('slab-face slab-shell', flipped && outcome && GLOW[outcome])} style={{ transform: 'rotateY(180deg)' }}>
          <div className="slab-label">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-[11px] font-extrabold uppercase leading-tight">{card?.name ?? '—'}</div>
                <div className="truncate text-[9px] font-semibold uppercase opacity-70">{card?.set ?? ''}</div>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-display text-lg leading-none">{card?.grade?.split(' ')[1] ?? ''}</div>
                <div className="text-[8px] font-bold uppercase opacity-70">{card?.grade?.split(' ')[0] ?? ''}</div>
              </div>
            </div>
            <div className="mt-1 text-[8px] font-semibold tabular-nums opacity-60">{card?.serial}</div>
          </div>
          <div data-outcome={outcome ?? 'brick'} className="card-art relative flex items-end overflow-hidden p-3">
            {card && (
              <div className="absolute inset-0 z-10 p-1.5">
                <CardArt card={card} />
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
