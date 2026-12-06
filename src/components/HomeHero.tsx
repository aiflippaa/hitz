import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { actionButtonVariants } from '@/lib/buttonVariants';
import type { RipSession } from '@/lib/types';

const ease = [0.2, 0.8, 0.2, 1] as const;

/** Compact, product-first header: eyebrow, one-line headline, subline, two actions. */
export default function HomeHero({ featured }: { featured?: RipSession }) {
  const howItWorks = () => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <section className="pt-1">
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }} className="kicker">
        Live pack-rip markets · Solana
      </motion.p>

      <motion.h1
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease }}
        className="mt-2 whitespace-nowrap font-display text-[32px] uppercase leading-none tracking-[-0.01em]"
      >
        Did he hit? <span className="text-hit text-glow-hit">Bet it.</span>
      </motion.h1>

      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.45, delay: 0.1 }}
        className="mt-2 max-w-[52ch] font-sans text-sm leading-snug text-muted-foreground"
      >
        Call HIT or BRICK on live Collector Crypt rips. Settles from chain in seconds.
      </motion.p>

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease, delay: 0.15 }}
        className="mt-4 grid max-w-md grid-cols-2 gap-3"
      >
        <Link to="/ripper" className={actionButtonVariants({ tone: 'hit', size: 'lg', block: true })}>
          Go live
        </Link>
        {featured ? (
          <Link to={`/market/${featured.id}`} className={actionButtonVariants({ tone: 'ghost', size: 'lg', block: true })}>
            Watch live
          </Link>
        ) : (
          <button type="button" onClick={howItWorks} className={actionButtonVariants({ tone: 'ghost', size: 'lg', block: true })}>
            How it works
          </button>
        )}
      </motion.div>
    </section>
  );
}
