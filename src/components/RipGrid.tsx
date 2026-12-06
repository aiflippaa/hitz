import { AnimatePresence, motion } from 'framer-motion';
import type { ReactNode } from 'react';
import LiveRipCard from './LiveRipCard';
import type { RipSession } from '@/lib/types';

interface Props {
  title: ReactNode;
  sessions: RipSession[];
  empty?: ReactNode;
}

/** Responsive grid of rip cards: 1 col mobile, 2 tablet, 3 desktop. */
export default function RipGrid({ title, sessions, empty }: Props) {
  if (!sessions.length && !empty) return null;
  return (
    <section>
      <header className="mb-3 flex items-center gap-2">
        {title}
        <span className="text-sm font-semibold tabular-nums text-muted-foreground">{sessions.length}</span>
      </header>
      {sessions.length ? (
        <motion.ul layout className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence initial={false}>
            {sessions.map((s) => (
              <motion.li
                key={s.id}
                layout
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
              >
                <LiveRipCard session={s} />
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
      ) : (
        <p className="rounded-[20px] border border-dashed border-hairline px-4 py-8 text-center text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  );
}
