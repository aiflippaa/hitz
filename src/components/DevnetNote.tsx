import { cn } from '@/lib/utils';

/** One-line heads-up shown next to any action that opens Solflare for a devnet transaction. */
export default function DevnetNote({ className }: { className?: string }) {
  return <p className={cn('text-center text-xs text-muted-foreground', className)}>Devnet transaction — Solflare may ask you to confirm.</p>;
}
