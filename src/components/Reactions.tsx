import { motion } from 'framer-motion';
import { useState, type ComponentType, type SVGProps } from 'react';
import { BrickIcon, CrownIcon, EyeIcon, FlameIcon, SkullIcon } from './icons';
import type { FloatReaction, ReactionKind } from '@/hooks/useMarketChannel';
import { cn } from '@/lib/utils';

type Icon = ComponentType<SVGProps<SVGSVGElement>>;
const REACTIONS: { kind: ReactionKind; label: string; Icon: Icon; tint: string }[] = [
  { kind: 'flame', label: 'Flame', Icon: FlameIcon, tint: 'text-hit' },
  { kind: 'brick', label: 'Brick', Icon: BrickIcon, tint: 'text-brick' },
  { kind: 'skull', label: 'Skull', Icon: SkullIcon, tint: 'text-brick' },
  { kind: 'crown', label: 'Crown', Icon: CrownIcon, tint: 'text-chase' },
];
const TINT = Object.fromEntries(REACTIONS.map((r) => [r.kind, r.tint])) as Record<ReactionKind, string>;
const ICON = Object.fromEntries(REACTIONS.map((r) => [r.kind, r.Icon])) as Record<ReactionKind, Icon>;

/** "N watching" presence pill. */
export function Watching({ count, className }: { count: number; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground', className)}>
      <EyeIcon className="h-3.5 w-3.5" />
      <span className="tabular-nums text-foreground">{count}</span> watching
    </span>
  );
}

/** Four monochrome reaction buttons; each tints briefly on tap. */
export function ReactionBar({ onSend, className }: { onSend: (k: ReactionKind) => void; className?: string }) {
  const [lit, setLit] = useState<ReactionKind | null>(null);
  return (
    <div className={cn('flex items-center gap-2', className)} role="group" aria-label="Reactions">
      {REACTIONS.map(({ kind, label, Icon, tint }) => (
        <button
          key={kind}
          type="button"
          aria-label={label}
          onClick={() => {
            onSend(kind);
            setLit(kind);
            window.setTimeout(() => setLit((c) => (c === kind ? null : c)), 450);
          }}
          className={cn(
            'grid h-11 w-11 place-items-center rounded-xl border border-[hsl(var(--line))] bg-surface-raised text-muted-foreground transition-colors duration-200 ease-hitz active:scale-95',
            lit === kind && tint,
          )}
        >
          <Icon className="h-5 w-5" />
        </button>
      ))}
    </div>
  );
}

/** Reactions from everyone watching float up the screen. */
export function FloatingReactions({ floats, onDone, bottom = 96 }: { floats: FloatReaction[]; onDone: (id: string) => void; bottom?: number }) {
  return (
    <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden" aria-hidden>
      {floats.map((f) => {
        const Icon = ICON[f.kind];
        return (
          <motion.div
            key={f.id}
            className={cn('absolute', TINT[f.kind])}
            style={{ left: `${f.x}%`, bottom }}
            initial={{ y: 0, opacity: 0, scale: 0.7 }}
            animate={{ y: -320, opacity: [0, 1, 1, 0], scale: 1.1, x: [0, 14, -14, 8] }}
            transition={{ duration: 2.4, ease: 'easeOut' }}
            onAnimationComplete={() => onDone(f.id)}
          >
            <Icon className="h-7 w-7" />
          </motion.div>
        );
      })}
    </div>
  );
}
