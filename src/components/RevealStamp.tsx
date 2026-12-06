import { motion } from 'framer-motion';
import ResultTag from './ResultTag';

type StampKind = 'hit' | 'brick' | 'void';

/** Verdict stamp that slams onto the slab after it flips. Holo foil only on a HIT. */
export default function RevealStamp({ kind, chase = false, delay = 0.9 }: { kind: StampKind; chase?: boolean; delay?: number }) {
  return (
    <div className="pointer-events-none flex flex-col items-center gap-2">
      <motion.div
        initial={{ scale: 2.2, rotate: -16, opacity: 0 }}
        animate={{ scale: 1, rotate: -6, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 18, delay }}
      >
        <ResultTag kind={kind === 'void' ? 'void' : kind} holo={kind === 'hit'} size="xl" className="bg-background/90">
          {kind.toUpperCase()}
        </ResultTag>
      </motion.div>
      {chase && kind === 'hit' && (
        <motion.div
          initial={{ scale: 0.7, opacity: 0, y: -8 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 380, damping: 20, delay: delay + 0.35 }}
        >
          <ResultTag kind="chase" holo size="md" className="bg-background/90">
            CHASE
          </ResultTag>
        </motion.div>
      )}
    </div>
  );
}
