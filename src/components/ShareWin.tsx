import { Download, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { SITE_URL } from '@/lib/config';
import { amount, shortAddr } from '@/lib/format';
import { fullCardName } from '@/lib/cardName';
import { peekDomain } from '@/lib/sns';
import { renderShareCard } from '@/lib/shareCard';
import type { RipSession } from '@/lib/types';

/** Win card preview with "Share on X" and "Save image". */
export default function ShareWin({ session, profit }: { session: RipSession; profit: number }) {
  const { toast } = useToast();
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const card = session.result?.card;
  const sessionId = session.id;
  const isHit = !!session.result?.hit;
  const cardName = card ? fullCardName(card.name, card.grade) : '';
  const cents = Math.round(profit * 100);

  useEffect(() => {
    if (!card) return;
    let dead = false;
    let objectUrl: string | undefined;
    setBlob(null);
    setUrl(null);
    setFailed(false);
    renderShareCard({
      hit: isHit,
      cardName,
      cardGrade: card.grade,
      cardCert: card.serial,
      cardImage: card.image,
      profit: cents / 100,
      ripper: peekDomain(session.ripper.address) ?? shortAddr(session.ripper.address, 4),
      packName: session.pack.name,
    })
      .then((b) => {
        if (dead) return;
        objectUrl = URL.createObjectURL(b);
        setBlob(b);
        setUrl(objectUrl);
      })
      .catch(() => !dead && setFailed(true));
    return () => {
      dead = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // Regenerate only when the win itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, cents, isHit, cardName, card?.image]);

  if (!card) return null;

  const shareOnX = () => {
    const text = `Called it. ${cardName} — ${isHit ? 'HIT' : 'BRICK'}. +${amount(cents / 100)} USDC on hitz.rip`;
    const link = `${SITE_URL}/market/${sessionId}`;
    window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(link)}`, '_blank', 'noopener,noreferrer');
  };

  const save = async () => {
    if (!blob || !url) return;
    const file = new File([blob], 'hitz-win.png', { type: 'image/png' });
    // iOS Safari: the share sheet is the reliable route to "Save Image" / Photos.
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'HITZ win' });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
      }
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hitz-win.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast({ title: 'Image ready', description: 'If nothing downloaded, press and hold the image above and choose Save Image.' });
  };

  return (
    <div className="mt-5 flex flex-col gap-3 border-t border-hairline pt-5">
      <div className="holo aspect-[16/9] w-full overflow-hidden rounded-2xl border border-hairline bg-surface-sunken">
        {url ? (
          <img src={url} alt="Your HITZ win card" className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full place-items-center text-sm text-muted-foreground">
            {failed ? 'Could not draw the card.' : <Loader2 className="h-5 w-5 animate-spin" />}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={shareOnX} className={actionButtonVariants({ tone: 'primary', size: 'md', block: true })}>
          Share on X
        </button>
        <button type="button" onClick={save} disabled={!blob} className={actionButtonVariants({ tone: 'ghost', size: 'md', block: true })}>
          <Download className="h-4 w-4" /> Save image
        </button>
      </div>
    </div>
  );
}
