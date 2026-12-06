import type { ComponentType, SVGProps } from 'react';
import { BrickIcon, FlameIcon, TargetIcon } from './icons';
import type { BadgeKey } from '@/lib/social';
import { cn } from '@/lib/utils';

const BADGES: Record<BadgeKey, { label: string; help: string; Icon: ComponentType<SVGProps<SVGSVGElement>>; rare: boolean }> = {
  FIRST_CALL: { label: 'First call', help: 'Settled a first bet', Icon: TargetIcon, rare: false },
  STREAK_X5: { label: 'Streak x5', help: '5 wins in a row', Icon: FlameIcon, rare: true },
  CHASE_HUNTER: { label: 'Chase hunter', help: 'Won a CHASE YES', Icon: TargetIcon, rare: false },
  BRICK_PROPHET: { label: 'Brick prophet', help: '5 correct BRICK calls', Icon: BrickIcon, rare: true },
};

export const ALL_BADGES = Object.keys(BADGES) as BadgeKey[];

/** Mini slab-label pin. Holo foil only on rare badges. */
export default function BadgePin({ badge, locked = false }: { badge: BadgeKey; locked?: boolean }) {
  const b = BADGES[badge];
  return (
    <span
      title={`${b.label}: ${b.help}`}
      className={cn(
        'inline-flex h-6 items-center gap-1 rounded-md border px-2 text-[10px] font-bold uppercase tracking-[0.12em]',
        locked ? 'border-hairline text-muted-foreground/50' : 'border-foreground/25 bg-slab-label/10 text-foreground',
        !locked && b.rare && 'holo',
      )}
    >
      <b.Icon className="h-3 w-3" />
      {b.label}
    </span>
  );
}
