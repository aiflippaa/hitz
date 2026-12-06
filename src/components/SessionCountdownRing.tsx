import { motion } from 'framer-motion';
import { CheckCircle2, Lock, Sparkles, Undo2 } from 'lucide-react';
import CountdownRing from './CountdownRing';
import { useCountdown } from '@/hooks/useNow';
import { fitFont, fmtClock } from '@/lib/clock';
import { countdownTone, TONE_TEXT as TEXT } from '@/lib/tones';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';


/** Countdown ring with seconds while open, status glyph afterwards. Used by the ripper console. */
export default function SessionCountdownRing({ session, size = 188 }: { session: RipSession; size?: number }) {
  const { secs, progress } = useCountdown(session.openedAt, session.closesAt);
  const open = session.status === 'OPEN' && secs > 0;
  const tone = countdownTone(secs, open);

  return (
    <CountdownRing progress={open ? progress : 0} tone={tone} thickness={5}>
      <div style={{ width: size, height: size }} className="flex flex-col items-center justify-center">
        {open ? (
          <>
            <motion.span
              key={secs}
              initial={{ scale: 1.3, opacity: 0.4 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
              className={cn('whitespace-nowrap font-display leading-none tabular-nums', TEXT[tone])}
              style={{ fontSize: fitFont(fmtClock(secs), size * 0.28, size * 0.72) }}
            >
              {fmtClock(secs)}
            </motion.span>
            <span className="mt-1 text-[9px] font-bold uppercase tracking-[0.2em] text-muted-foreground">left</span>
          </>
        ) : (
          <StatusGlyph status={session.status} />
        )}
      </div>
    </CountdownRing>
  );
}

function StatusGlyph({ status }: { status: RipSession['status'] }) {
  const map = {
    OPEN: { icon: Lock, label: 'Waiting to lock', cls: 'text-foreground' },
    LOCKED: { icon: Lock, label: 'Locked', cls: 'text-foreground' },
    RIPPING: { icon: Sparkles, label: 'Ripping', cls: 'text-chase' },
    SETTLED: { icon: CheckCircle2, label: 'Settled', cls: 'text-muted-foreground' },
    VOID: { icon: Undo2, label: 'Void', cls: 'text-muted-foreground' },
  } as const;
  const { icon: Icon, label, cls } = map[status];
  return (
    <div className={cn('flex flex-col items-center gap-1.5', cls)}>
      <Icon className={cn('h-7 w-7', status === 'RIPPING' && 'animate-pulse')} strokeWidth={2.25} />
      <span className="font-display text-lg uppercase leading-none tracking-wide">{label}</span>
    </div>
  );
}
