import { useEffect } from 'react';

/** Images already requested. Held so the decoded bitmap is not garbage-collected before the reveal needs it. */
const held = new Map<string, HTMLImageElement>();

/** Starts fetching and decoding an image right away, so the reveal never paints a grey placeholder. */
export function preloadImage(src?: string | null): void {
  if (!src || held.has(src) || typeof Image === 'undefined') return;
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  held.set(src, img);
  void img.decode?.().catch(() => {
    // A failed decode is not fatal: the normal <img> load still runs and retries on its own.
  });
}

/** Preload as soon as the URL is known (e.g. the moment the pulled card is detected, before the reveal starts). */
export function usePreloadImage(src?: string | null): void {
  useEffect(() => preloadImage(src), [src]);
}
