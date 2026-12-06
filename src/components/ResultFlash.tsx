import { AnimatePresence, motion } from 'framer-motion';
import { useEffect } from 'react';
import { usd } from '@/lib/format';
import { cn } from '@/lib/utils';

export type FlashTone = 'win' | 'loss' | 'refund';

interface Props {
  open: boolean;
  onClose: () => void;
  tone: FlashTone;
  staked: number;
  payout: number;
}

const COPY: Record<FlashTone, { title: string; layer: string; text: string }> = {
  win: { title: 'You hit', layer: 'bg-hit', text: 'text-hit text-glow-hit' },
  loss: { title: 'Bricked', layer: 'bg-brick', text: 'text-brick text-glow-brick' },
  refund: { title: 'Refunded', layer: 'bg-foreground', text: 'text-foreground' },
};

/** Full-screen green / red flash with the viewer's own result. */
export default function ResultFlash({ open, onClose, tone, staked, payout }: Props) {
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(onClose, 2600);
    return () => clearTimeout(t);
  }, [open, onClose]);

  const c = COPY[tone];
  const delta = payout - staked;
  const line =
    tone === 'refund' ? `${usd(payout, true)} back to you` : delta >= 0 ? `+${usd(delta, true)}` : `−${usd(Math.abs(delta), true)}`;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="alert"
          className="fixed inset-0 z-[100] flex cursor-pointer items-center justify-center overflow-hidden bg-background/90"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
        >
          <motion.div
            className={cn('absolute inset-0', c.layer)}
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0.92, 0.16] }}
            transition={{ duration: 1, times: [0, 0.12, 1], ease: 'easeOut' }}
          />
          <div className="relative flex flex-col items-center px-6 text-center">
            <motion.span
              className={cn('font-display text-[22vw] uppercase leading-[0.85] sm:text-9xl', c.text)}
              initial={{ scale: 1.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.08 }}
            >
              {c.title}
            </motion.span>
            <motion.span
              className="mt-4 font-display text-5xl tabular-nums"
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.35, duration: 0.4 }}
            >
              {line}
            </motion.span>
            <motion.span
              className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.8 }}
            >
              Tap to close
            </motion.span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
