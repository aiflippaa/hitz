import { Play } from 'lucide-react';
import { useStream } from '@/lib/streams';
import { cn } from '@/lib/utils';

/** Red LIVE badge shown when the market's creator is streaming the rip. Renders nothing without a stream link. */
export default function StreamLiveBadge({ id, className }: { id: string | null | undefined; className?: string }) {
  const stream = useStream(id);
  if (!stream) return null;
  return (
    <span
      title={`Streaming on ${stream.label}`}
      className={cn(
        'inline-flex h-6 shrink-0 whitespace-nowrap items-center gap-1 rounded-full bg-brick px-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-brick-foreground shadow-[0_0_16px_hsl(var(--brick)/0.45)]',
        className,
      )}
    >
      <Play className="h-3 w-3 fill-current" aria-hidden />
      {stream.label && stream.label.length <= 10 ? `On ${stream.label}` : 'Streaming'}
    </span>
  );
}
