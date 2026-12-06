import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type TagKind = 'hit' | 'brick' | 'chase' | 'void';

const STYLE: Record<TagKind, string> = {
  hit: 'border-hit/50 bg-hit/10 text-hit',
  brick: 'border-brick/50 bg-brick/10 text-brick',
  chase: 'border-chase/50 bg-chase/10 text-chase',
  void: 'border-hairline bg-muted text-muted-foreground',
};
const SIZE = { sm: 'h-5 px-1.5 text-xs', md: 'h-7 px-2.5 text-base', lg: 'h-10 px-4 text-2xl', xl: 'h-14 px-6 text-5xl' } as const;

interface Props {
  kind: TagKind;
  /** Holo foil sweep. Only pass true for wins and HIT results. */
  holo?: boolean;
  size?: keyof typeof SIZE;
  className?: string;
  children?: ReactNode;
}

/** Text result tag in Anton caps: HIT green, BRICK red, CHASE gold. */
export default function ResultTag({ kind, holo = false, size = 'md', className, children }: Props) {
  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-md border font-display uppercase leading-none tracking-wide',
        SIZE[size],
        STYLE[kind],
        holo && 'holo',
        className,
      )}
    >
      {children ?? kind}
    </span>
  );
}
