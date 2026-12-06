import { Copy, Download, Loader2, MessageSquare, MonitorPlay, Send, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import QrCode from '@/components/QrCode';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useImageSaver } from '@/hooks/useImageSaver';
import { useIsCreator } from '@/hooks/useIsCreator';
import { useToast } from '@/hooks/use-toast';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { renderMarketShareCardSafe } from '@/lib/marketShareCard';
import { fetchReactions } from '@/lib/reactions';
import { chatMessage, copyText, marketLink, overlayLink, sharePost, shortLink } from '@/lib/share';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

interface Props {
  session: RipSession;
  /** Highlights the button (used on result screens and the go-live success banner). */
  tone?: 'ghost' | 'primary' | 'hit';
  label?: string;
  className?: string;
  /** Opens with the "For streamers" tools at the top (the creator's Stream tools button). */
  streamerFirst?: boolean;
}

/**
 * One Share button for any market: native share sheet (where the browser has one), Post to X, Copy link,
 * Download share image. The creator also gets a "For streamers" section: overlay link, chat message and a QR code.
 */
export default function ShareMenu({ session, tone = 'ghost', label = 'Share', className, streamerFirst = false }: Props) {
  const { toast } = useToast();
  const { save, overlay } = useImageSaver();
  const [open, setOpen] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  // Auto-rip markets are signed by the HITZ auto-ripper, so "is mine" alone would hide the creator's tools.
  const creator = useIsCreator(session);
  const link = marketLink(session.id);
  const text = sharePost(session, creator);
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const status = session.status;
  const resultKey = session.result?.card.image ?? '';

  // The image is drawn when the menu opens (so the countdown and pool are current), not on every page load.
  useEffect(() => {
    if (!open) return;
    let dead = false;
    let objectUrl: string | undefined;
    setBlob(null);
    setUrl(null);
    setFailed(false);
    // Top reactions go on the card; a slow lookup never holds the image up for more than 2.5 seconds.
    Promise.race([fetchReactions(session.id), new Promise<null>((r) => window.setTimeout(() => r(null), 2500))])
      .catch(() => null)
      .then((rx) => renderMarketShareCardSafe(session, rx?.counts))
      .then((b) => {
        if (dead) return;
        objectUrl = URL.createObjectURL(b);
        setBlob(b);
        setUrl(objectUrl);
      })
      .catch(() => {
        if (dead) return;
        setFailed(true);
        toast({ title: 'Could not draw the share image', description: 'Copy link and Post to X still work.', variant: 'destructive' });
      });
    return () => {
      dead = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // Redraw when the menu opens or the market changes state, not on every pool tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, session.id, status, resultKey]);

  const copy = async (value: string, what: string) => {
    const ok = await copyText(value);
    toast(ok ? { title: `${what} copied` } : { title: 'Copy failed', description: value, variant: 'destructive' });
  };

  const nativeShare = async () => {
    try {
      await navigator.share({ title: 'HITZ', text, url: link });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      void copy(link, 'Link');
    }
  };

  const postToX = () => {
    window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(link)}`, '_blank', 'noopener,noreferrer');
  };

  // Share sheet with the PNG file where supported, else a blob download, else the image full screen.
  const download = () => save(blob, `hitz-${session.id.slice(0, 6)}.png`, 'HITZ');

  const shareSection = (
    <div className="flex flex-col gap-3">
      <div className="aspect-[1200/630] w-full overflow-hidden rounded-2xl border border-hairline bg-surface-sunken">
        {url ? (
          <img src={url} alt="Share preview" width={1200} height={630} decoding="async" className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full place-items-center text-sm text-muted-foreground">
            {failed ? 'Could not draw the image.' : <Loader2 className="h-5 w-5 animate-spin" />}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-2">
        {canNativeShare && (
          <button type="button" onClick={() => void nativeShare()} className={actionButtonVariants({ tone: 'hit', size: 'md', block: true })}>
            <Send className="h-4 w-4" /> Share…
          </button>
        )}
        <button type="button" onClick={postToX} className={actionButtonVariants({ tone: canNativeShare ? 'ghost' : 'primary', size: 'md', block: true })}>
          Post to X
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => void copy(link, 'Link')} className={actionButtonVariants({ tone: 'ghost', size: 'md', block: true })}>
            <Copy className="h-4 w-4" /> Copy link
          </button>
          <button type="button" onClick={() => void download()} disabled={!blob} className={actionButtonVariants({ tone: 'ghost', size: 'md', block: true })}>
            <Download className="h-4 w-4" /> Save image
          </button>
        </div>
      </div>
    </div>
  );

  const streamerSection = creator ? (
    <section aria-label="For streamers" className="flex flex-col gap-3 rounded-2xl border border-hairline bg-surface-sunken p-4">
      <h3 className="kicker">For streamers</h3>
      <div className="flex flex-col gap-1">
        <button type="button" onClick={() => void copy(overlayLink(session.id), 'Stream overlay link')} className={actionButtonVariants({ tone: 'hit', size: 'md', block: true })}>
          <MonitorPlay className="h-4 w-4" /> Copy stream overlay link
        </button>
        <p className="text-xs text-muted-foreground">Add as a Browser Source in OBS, 1080x1920 or 1920x1080. Add ?sound=1 to the link for sounds.</p>
      </div>
      <div className="flex flex-col gap-1">
        <button type="button" onClick={() => void copy(chatMessage(session.id), 'Chat message')} className={actionButtonVariants({ tone: 'ghost', size: 'md', block: true })}>
          <MessageSquare className="h-4 w-4" /> Copy chat message
        </button>
        <p className="break-all text-xs text-muted-foreground">{chatMessage(session.id)}</p>
      </div>
      <div className="flex items-center gap-4">
        <QrCode value={link} size={132} className="shrink-0" />
        <p className="min-w-0 text-xs text-muted-foreground">
          Viewers scan this from your stream to open the market. <span className="break-all font-semibold text-foreground">{shortLink(session.id)}</span>
        </p>
      </div>
    </section>
  ) : null;

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cn(actionButtonVariants({ tone, size: 'md' }), className)}>
        {streamerFirst ? <MonitorPlay className="h-4 w-4" /> : <Share2 className="h-4 w-4" />} {label}
      </button>
      {overlay}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-md overflow-y-auto rounded-3xl border-hairline bg-surface p-5">
          <DialogHeader className="text-left">
            <DialogTitle className="font-display text-2xl uppercase">{streamerFirst && creator ? 'Stream tools' : 'Share this market'}</DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">{text}</DialogDescription>
          </DialogHeader>
          {streamerFirst ? (
            <>
              {streamerSection}
              {shareSection}
            </>
          ) : (
            <>
              {shareSection}
              {streamerSection}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
