import { Volume2, VolumeX } from 'lucide-react';
import { setSoundEnabled, useSoundEnabled } from '@/lib/sound';
import { cn } from '@/lib/utils';

/** Header mute toggle. Sound is on by default. */
export default function SoundToggle({ className }: { className?: string }) {
  const on = useSoundEnabled();
  return (
    <button
      type="button"
      onClick={() => setSoundEnabled(!on)}
      aria-pressed={on}
      aria-label={on ? 'Mute sound' : 'Unmute sound'}
      className={cn(
        'grid h-11 w-11 place-items-center rounded-full border border-hairline bg-surface-raised transition-colors duration-200 ease-hitz hover:border-foreground/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        on ? 'text-foreground' : 'text-muted-foreground',
        className,
      )}
    >
      {on ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
    </button>
  );
}
