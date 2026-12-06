import { motion } from 'framer-motion';
import { useEffect, useState, useSyncExternalStore, type ComponentType, type SVGProps } from 'react';
import { BrickIcon, CrownIcon, EyeIcon, FlameIcon, SkullIcon } from './icons';
import type { FloatReaction } from '@/hooks/useMarketChannel';
import { peekReactions, reactionsVersion, requestReactions, subscribeReactions, topReactions, type ReactionCounts, type ReactionKind } from '@/lib/reactions';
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

/** A short ring of dots that flies out of a button when a reaction is added. */
function Burst({ onDone }: { onDone: () => void }) {
  return (
    <span className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden>
      {Array.from({ length: 7 }, (_, i) => {
        const a = (i / 7) * Math.PI * 2;
        return (
          <motion.span
            key={i}
            className="absolute h-1.5 w-1.5 rounded-full bg-current"
            initial={{ x: 0, y: 0, opacity: 0.9, scale: 1 }}
            animate={{ x: Math.cos(a) * 24, y: Math.sin(a) * 24, opacity: 0, scale: 0.4 }}
            transition={{ duration: 0.5, ease: 'easeOut' }}
            onAnimationComplete={i === 0 ? onDone : undefined}
          />
        );
      })}
    </span>
  );
}

/** Four reaction buttons with the live count on each. Yours stay lit; tapping again removes it. */
export function ReactionBar({
  onSend,
  counts,
  mine = [],
  className,
}: {
  onSend: (k: ReactionKind) => void;
  counts?: ReactionCounts;
  mine?: ReactionKind[];
  className?: string;
}) {
  const [burst, setBurst] = useState<{ kind: ReactionKind; id: number } | null>(null);
  return (
    <div className={cn('flex items-center gap-2', className)} role="group" aria-label="Reactions">
      {REACTIONS.map(({ kind, label, Icon, tint }) => {
        const on = mine.includes(kind);
        const n = counts?.[kind] ?? 0;
        return (
          <button
            key={kind}
            type="button"
            aria-label={`${label}${n ? `, ${n}` : ''}`}
            aria-pressed={on}
            onClick={() => {
              if (!on) setBurst({ kind, id: Date.now() });
              onSend(kind);
            }}
            className={cn(
              'relative inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-[hsl(var(--line))] bg-surface-raised px-2.5 text-muted-foreground transition-colors duration-200 ease-hitz hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95',
              on && cn(tint, 'border-current'),
            )}
          >
            <Icon className="h-5 w-5 shrink-0" />
            {n > 0 && <span className="text-xs font-semibold tabular-nums text-foreground">{n > 999 ? '999+' : n}</span>}
            {burst?.kind === kind && <Burst key={burst.id} onDone={() => setBurst((b) => (b?.id === burst.id ? null : b))} />}
          </button>
        );
      })}
    </div>
  );
}

/** The top reactions of one market as small icon + count pairs. Renders nothing until someone has reacted. */
export function ReactionSummary({ sessionId, counts, large, max = 3, className }: { sessionId?: string; counts?: ReactionCounts; large?: boolean; max?: number; className?: string }) {
  useSyncExternalStore(subscribeReactions, reactionsVersion);
  useEffect(() => {
    if (!counts) requestReactions(sessionId);
  }, [sessionId, counts]);
  const top = topReactions(counts ?? peekReactions(sessionId), max);
  if (!top.length) return null;
  return (
    <span className={cn('inline-flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold tabular-nums text-muted-foreground', large ? 'text-3xl' : 'text-xs', className)} aria-label="Top reactions">
      {top.map(({ kind, n }) => {
        const Icon = ICON[kind];
        return (
          <span key={kind} className="inline-flex items-center gap-1">
            <Icon className={cn(large ? 'h-7 w-7' : 'h-3.5 w-3.5', TINT[kind])} />
            {n}
          </span>
        );
      })}
    </span>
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
