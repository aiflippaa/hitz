import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

const TONES = {
  hit: { base: 'border-hit/40 bg-hit/[0.08] text-hit', fill: 'bg-hit text-hit-foreground', glow: 'shadow-glow-hit' },
  brick: { base: 'border-brick/40 bg-brick/[0.08] text-brick', fill: 'bg-brick text-brick-foreground', glow: 'shadow-glow-brick' },
  chase: { base: 'border-chase/40 bg-chase/[0.08] text-chase', fill: 'bg-chase text-chase-foreground', glow: 'shadow-glow-chase' },
  primary: { base: 'border-foreground/30 bg-foreground/[0.06] text-foreground', fill: 'bg-foreground text-background', glow: '' },
} as const;

interface Props {
  label: string;
  sublabel?: string;
  tone: keyof typeof TONES;
  icon?: ReactNode;
  onConfirm: () => void;
  disabled?: boolean;
  holdMs?: number;
}

/** Oversized press-and-hold button so irreversible ripper actions can't fire on a stray tap. */
export default function HoldButton({ label, sublabel, tone, icon, onConfirm, disabled, holdMs = 900 }: Props) {
  const [progress, setProgress] = useState(0);
  const raf = useRef<number | null>(null);
  const confirmRef = useRef(onConfirm);
  const t = TONES[tone];

  useEffect(() => {
    confirmRef.current = onConfirm;
  }, [onConfirm]);

  const cancel = () => {
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = null;
    setProgress(0);
  };

  const begin = () => {
    if (disabled || raf.current !== null) return;
    const start = performance.now();
    const loop = () => {
      const p = Math.min(1, (performance.now() - start) / holdMs);
      setProgress(p);
      if (p >= 1) {
        raf.current = null;
        setProgress(0);
        navigator.vibrate?.(30);
        confirmRef.current();
        return;
      }
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
  };

  useEffect(() => () => {
    if (raf.current !== null) cancelAnimationFrame(raf.current);
  }, []);

  const content = (
    <span className="flex flex-col items-center justify-center gap-0.5">
      <span className="flex items-center gap-2 font-display text-3xl uppercase leading-none tracking-[0.03em]">
        {icon}
        {label}
      </span>
      {sublabel && <span className="text-[11px] font-semibold uppercase tracking-[0.14em] opacity-75">{sublabel}</span>}
    </span>
  );

  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={begin}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
          e.preventDefault();
          begin();
        }
      }}
      onKeyUp={cancel}
      className={cn(
        'relative h-[84px] w-full touch-none select-none overflow-hidden rounded-[20px] border transition-shadow duration-200 ease-hitz disabled:opacity-40',
        t.base,
        !disabled && t.glow,
      )}
    >
      <span className="absolute inset-0 flex items-center justify-center">{content}</span>
      <span
        aria-hidden
        className={cn('absolute inset-0 flex items-center justify-center', t.fill)}
        style={{ clipPath: `inset(0 ${100 - progress * 100}% 0 0)` }}
      >
        {content}
      </span>
      <span className="sr-only">Press and hold to confirm</span>
    </button>
  );
}
