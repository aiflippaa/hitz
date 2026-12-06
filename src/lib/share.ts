import { fullCardName } from './cardName';
import { SITE_URL } from './config';
import type { RipSession } from './types';

/** The public share URL for a market. On hitz.rip a Netlify function adds per-market link-preview tags to it. */
export const marketLink = (id: string) => `${SITE_URL}/m/${id}`;
/** Transparent OBS view of a market. */
export const overlayLink = (id: string) => `${SITE_URL}/m/${id}/overlay`;
/** hitz.rip/m/<id>, the form written in post text. */
export const shortLink = (id: string) => `${SITE_URL.replace(/^https?:\/\//, '')}/m/${id}`;

/** Plain-text line for stream chat. */
export const chatMessage = (id: string) => `Bet on this rip before it locks: ${shortLink(id)}`;

export type ResultLabel = 'HIT' | 'BRICK' | 'CHASE';

/** CHASE beats HIT beats BRICK, same as the result screens. Null until the market has a real result. */
export function resultLabel(s: RipSession): ResultLabel | null {
  if (s.status !== 'SETTLED' || !s.result) return null;
  return s.result.chase ? 'CHASE' : s.result.hit ? 'HIT' : 'BRICK';
}

/**
 * Default post text, without the link (the link is passed separately so X and the native share sheet
 * don't print it twice). `withLink` appends hitz.rip/m/<id> for places that only take plain text.
 */
export function sharePost(s: RipSession, creator: boolean, withLink = false): string {
  const pack = s.pack.name;
  const label = resultLabel(s);
  let body: string;
  if (label && s.result) {
    body = `${pack} pulled ${fullCardName(s.result.card.name, s.result.card.grade)} (${label}). Settled onchain on HITZ.`;
  } else if (s.status === 'VOID') {
    body = `${pack} rip was refunded. Settled onchain on HITZ.`;
  } else if (creator) {
    body = `Ripping ${pack} live on HITZ. Did I hit? Bet it before it locks.`;
  } else {
    body = `${pack} rip live on HITZ. Did he hit? Bet it before it locks.`;
  }
  return withLink ? `${body} ${shortLink(s.id)}` : body;
}

/** Clipboard write that also works inside in-app browsers where navigator.clipboard is missing. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
