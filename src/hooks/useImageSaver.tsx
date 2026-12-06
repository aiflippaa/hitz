import { X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useToast } from '@/hooks/use-toast';

export type SaveResult = 'shared' | 'downloaded' | 'preview' | 'cancelled' | 'failed';

/** In-app browsers (Android WebView, iOS wallet browsers) usually swallow <a download>, so they go straight to the full-screen image. */
const looksLikeWebView = (): boolean => {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const androidWebView = /Android/i.test(ua) && /; wv\)|Version\/[\d.]+ Chrome\//i.test(ua);
  const iosWebView = /iPhone|iPad|iPod/i.test(ua) && !/Safari\//i.test(ua);
  return androidWebView || iosWebView;
};

/**
 * One way to share or save any generated PNG, on every browser:
 *  1. navigator.share with the file when the browser can share files (Android and iPhone share sheet),
 *  2. otherwise a blob download (the URL is revoked afterwards),
 *  3. if both fail (or the browser is an in-app webview) a full-screen image with "Press and hold to save".
 * It never throws: every failure ends in a toast or the full-screen image. Render `overlay` once next to the button.
 */
export function useImageSaver() {
  const { toast } = useToast();
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null);
  const lastDownload = useRef<{ name: string; at: number } | null>(null);

  // Each preview object URL is released when it is replaced or closed.
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview.url);
  }, [preview]);

  const showPreview = useCallback((blob: Blob, name: string) => {
    setPreview({ url: URL.createObjectURL(blob), name });
  }, []);

  const save = useCallback(
    async (blob: Blob | null, name: string, title = 'HITZ'): Promise<SaveResult> => {
      if (!blob) {
        toast({ title: 'Image not ready yet', description: 'Give it a second and tap again.' });
        return 'failed';
      }
      try {
        const file = new File([blob], name, { type: 'image/png' });
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ files: [file], title });
            return 'shared';
          } catch (e) {
            if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
            // NotAllowedError (gesture expired) and friends: carry on to the download.
          }
        }

        // Tapping Save again right after a download means it didn't land: show the image to press and hold.
        const prev = lastDownload.current;
        if (looksLikeWebView() || (prev && prev.name === name && Date.now() - prev.at < 30_000)) {
          showPreview(blob, name);
          return 'preview';
        }

        const url = URL.createObjectURL(blob);
        try {
          const a = document.createElement('a');
          a.href = url;
          a.download = name;
          a.rel = 'noopener';
          a.style.display = 'none';
          document.body.appendChild(a);
          a.click();
          a.remove();
        } finally {
          window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
        }
        lastDownload.current = { name, at: Date.now() };
        toast({ title: 'Image saved', description: 'Check your downloads. Nothing there? Tap Save again to open it full screen.' });
        return 'downloaded';
      } catch {
        try {
          showPreview(blob, name);
          toast({ title: 'Could not save automatically', description: 'Press and hold the image to save it.' });
          return 'preview';
        } catch {
          toast({ title: 'Could not save the image', description: 'Try again, or take a screenshot.', variant: 'destructive' });
          return 'failed';
        }
      }
    },
    [showPreview, toast],
  );

  const overlay: ReactNode = preview
    ? createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Save image"
          className="fixed inset-0 z-[300] flex flex-col items-center justify-center gap-4 bg-background/95 p-4"
          // A Radix dialog underneath turns pointer events off on the body: this layer must stay tappable.
          style={{ pointerEvents: 'auto', paddingTop: 'max(1rem, env(safe-area-inset-top))', paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
        >
          <button
            type="button"
            onClick={() => setPreview(null)}
            aria-label="Close"
            className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full border border-hairline bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            style={{ top: 'max(0.75rem, env(safe-area-inset-top))' }}
          >
            <X className="h-5 w-5" />
          </button>
          <img src={preview.url} alt="Your HITZ card" className="max-h-[75dvh] w-full max-w-full rounded-2xl border border-hairline object-contain" style={{ WebkitTouchCallout: 'default' }} />
          <p className="text-center text-sm font-semibold">Press and hold the image to save it</p>
        </div>,
        document.body,
      )
    : null;

  return { save, overlay };
}
