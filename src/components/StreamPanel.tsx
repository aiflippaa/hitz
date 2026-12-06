import { ExternalLink, Pencil, Play, Video, X } from 'lucide-react';
import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import StreamLinkEditor from './StreamLinkEditor';
import { useIsCreator } from '@/hooks/useIsCreator';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { useStream } from '@/lib/streams';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

export interface StreamPanelHandle {
  /** Scrolls to the panel and starts the inline player (or opens the stream in a new tab). */
  watch: () => void;
}

/**
 * The market's stream. Twitch, YouTube and Kick play inline (muted, plays inline on iPhone); other platforms open in a
 * new tab. Sits directly above the bet panel so viewers can watch and bet together. The creator can add or edit the link.
 */
const StreamPanel = forwardRef<StreamPanelHandle, { session: RipSession; className?: string }>(function StreamPanel({ session, className }, ref) {
  const stream = useStream(session.id);
  const creator = useIsCreator(session);
  const [playing, setPlaying] = useState(false);
  const [editing, setEditing] = useState(false);
  const box = useRef<HTMLElement>(null);
  const final = session.status === 'SETTLED' || session.status === 'VOID';

  const watch = () => {
    if (!stream) return;
    if (!stream.embed) {
      window.open(stream.url, '_blank', 'noopener,noreferrer');
      return;
    }
    setPlaying(true);
    box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  useImperativeHandle(ref, () => ({ watch }));

  // Nothing to show: no link, and either not the creator or the market is over.
  if (!stream && (!creator || final)) return null;

  if (!stream) {
    return (
      <section ref={box} className={cn('hitz-card flex flex-col gap-3 p-4', className)}>
        {editing ? (
          <StreamLinkEditor rip={session.id} current={null} onDone={() => setEditing(false)} />
        ) : (
          <button type="button" onClick={() => setEditing(true)} className="flex items-center gap-3 text-left">
            <Video className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block font-display text-lg uppercase leading-none">Streaming this rip?</span>
              <span className="mt-1 block text-xs text-muted-foreground">Add your stream link. Viewers get a LIVE badge and can watch here while they bet.</span>
            </span>
          </button>
        )}
      </section>
    );
  }

  return (
    <section ref={box} className={cn('hitz-card flex scroll-mt-28 flex-col gap-3 overflow-hidden p-3', className)}>
      <div className="flex items-center gap-2 px-1">
        <span className="inline-flex h-6 items-center gap-1 rounded-full bg-brick px-2 text-[10px] font-extrabold uppercase tracking-[0.16em] text-brick-foreground">
          <Video className="h-3 w-3" aria-hidden /> Live
        </span>
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">Streaming on {stream.label}</p>
        {creator && !final && (
          <button type="button" onClick={() => setEditing((v) => !v)} aria-label="Edit stream link" className="grid h-9 w-9 place-items-center rounded-xl text-muted-foreground hover:text-foreground">
            <Pencil className="h-4 w-4" />
          </button>
        )}
      </div>

      {editing && <StreamLinkEditor rip={session.id} current={stream.url} onDone={() => setEditing(false)} className="px-1" />}

      {playing && stream.embed ? (
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-surface-sunken">
          <iframe
            src={stream.embed}
            title={`${stream.label} stream`}
            className="absolute inset-0 h-full w-full"
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
            allowFullScreen
          />
          <button
            type="button"
            onClick={() => setPlaying(false)}
            aria-label="Close stream"
            className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full bg-background/80 text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div className="flex gap-2">
          <button type="button" onClick={watch} className={cn(actionButtonVariants({ tone: 'brick', size: 'md' }), 'flex-1')}>
            <Play className="h-4 w-4" /> Watch stream
          </button>
          {stream.embed && (
            <a href={stream.url} target="_blank" rel="noopener noreferrer" aria-label={`Open on ${stream.label}`} className={actionButtonVariants({ tone: 'ghost', size: 'md' })}>
              <ExternalLink className="h-4 w-4" />
            </a>
          )}
        </div>
      )}
      {playing && stream.embed && <p className="px-1 text-xs text-muted-foreground">Muted to start. Tap the player to unmute. Bets are right below.</p>}
    </section>
  );
});

export default StreamPanel;
