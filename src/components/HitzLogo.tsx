import { cn } from '@/lib/utils';

export default function HitzLogo({ className }: { className?: string }) {
  return (
    <span className={cn('font-display text-[28px] uppercase leading-none tracking-[0.01em]', className)}>
      HIT<span className="text-hit text-glow-hit">Z</span>
    </span>
  );
}
