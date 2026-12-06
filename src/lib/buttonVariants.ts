import { cva, type VariantProps } from 'class-variance-authority';

export const actionButtonVariants = cva(
  'inline-flex select-none items-center justify-center gap-2 font-display uppercase tracking-[0.04em] transition-all duration-200 ease-hitz active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
  {
    variants: {
      tone: {
        hit: 'bg-hit text-hit-foreground shadow-glow-hit hover:brightness-110',
        brick: 'bg-brick text-brick-foreground shadow-glow-brick hover:brightness-110',
        chase: 'bg-chase text-chase-foreground shadow-glow-chase hover:brightness-110',
        primary: 'bg-foreground text-background hover:bg-foreground/90',
        ghost: 'border border-hairline bg-surface-raised text-foreground hover:border-foreground/30',
      },
      size: {
        sm: 'h-10 rounded-xl px-4 text-[15px]',
        md: 'h-12 rounded-2xl px-5 text-lg',
        lg: 'h-14 rounded-2xl px-6 text-xl',
        xl: 'h-[72px] rounded-[20px] px-6 text-2xl',
      },
      block: { true: 'w-full', false: '' },
    },
    defaultVariants: { tone: 'primary', size: 'md', block: false },
  },
);

export type ActionButtonVariants = VariantProps<typeof actionButtonVariants>;
