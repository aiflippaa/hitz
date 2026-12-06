import { motion } from 'framer-motion';
import PackArt from './PackArt';
import type { Pack } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Glow colour by pack price tier, from design tokens (cheap = hit, mid = chase, premium = brick). */
const glowFor = (price: number) => (price >= 100 ? 'bg-brick/40' : price >= 50 ? 'bg-chase/40' : 'bg-hit/40');
const lightFor = (price: number) => (price >= 100 ? 'bg-brick' : price >= 50 ? 'bg-chase' : 'bg-hit');

/**
 * The full pack machine, large and centered, with a soft glow in the pack's colours. While `ripping` it shakes
 * gently and its lights pulse. Name and price sit below it.
 */
export default function PackMachine({ pack, ripping, className }: { pack: Pack; ripping: boolean; className?: string }) {
  return (
    <div className={cn('relative flex h-full w-full flex-col items-center justify-center', className)}>
      <motion.div
        aria-hidden
        className={cn('absolute left-1/2 top-[44%] h-[70%] w-[70%] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl', glowFor(pack.price))}
        animate={{ opacity: ripping ? [0.55, 1, 0.55] : 0.7, scale: ripping ? [1, 1.12, 1] : 1 }}
        transition={{ duration: 1.4, repeat: ripping ? Infinity : 0, ease: 'easeInOut' }}
      />
      <motion.div
        className="relative z-10 h-[68%] w-[70%]"
        animate={ripping ? { x: [0, -3, 3, -2, 2, 0], rotate: [0, -1.2, 1.2, -0.8, 0.8, 0] } : { y: [0, -4, 0] }}
        transition={ripping ? { duration: 0.6, repeat: Infinity, ease: 'easeInOut' } : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
      >
        <PackArt pack={pack} size="lg" className="!h-full !w-full" />
        {ripping && (
          <div className="absolute -top-1 left-1/2 flex -translate-x-1/2 gap-2" aria-hidden>
            {[0, 1, 2].map((i) => (
              <motion.span
                key={i}
                className={cn('h-2 w-2 rounded-full shadow-card', lightFor(pack.price))}
                animate={{ opacity: [0.25, 1, 0.25] }}
                transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.3 }}
              />
            ))}
          </div>
        )}
      </motion.div>
      {/* Name only: the price is shown once, large, in the page header. */}
      <div className="relative z-10 mt-2 w-full min-w-0 px-2 text-center">
        <p className="line-clamp-2 break-words text-balance font-display text-lg uppercase leading-[1.05]">{pack.name}</p>
      </div>
    </div>
  );
}
