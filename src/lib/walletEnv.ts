import { SITE_URL } from './config';

/** Where the page is running, for picking the right Solflare connection path. */
export type WalletEnv =
  /** Solflare injected: desktop extension or the Solflare in-app browser (iOS + Android). */
  | 'injected'
  /** iPhone/iPad browser without Solflare: open hitz.rip inside the Solflare app. */
  | 'ios'
  /** Android browser without Solflare injected: Mobile Wallet Adapter. */
  | 'android'
  /** Desktop browser without the extension: show "Get Solflare". */
  | 'desktop';

interface SolflareWindow {
  solflare?: { isSolflare?: boolean };
  SolflareApp?: unknown;
}

export const hasSolflare = () => {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as SolflareWindow;
  return !!w.solflare?.isSolflare || !!w.SolflareApp;
};

export const isIOS = () =>
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

export const isAndroid = () => typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

export function detectWalletEnv(): WalletEnv {
  if (hasSolflare()) return 'injected';
  if (isIOS()) return 'ios';
  if (isAndroid()) return 'android';
  return 'desktop';
}

/** Query flag that tells the page to connect as soon as it opens inside Solflare. */
export const AUTO_CONNECT_PARAM = 'sf_connect';

/** The current page on hitz.rip, so the in-app browser lands where the user was. */
export function currentHitzUrl(): string {
  const path = typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : '/';
  const url = new URL(path, SITE_URL);
  url.searchParams.set(AUTO_CONNECT_PARAM, '1');
  return url.toString();
}

/** The current page as a plain hitz.rip link (no connect flag): what the desktop QR code opens on a phone. */
export function currentPhoneUrl(): string {
  const path = typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}${window.location.hash}` : '/';
  return new URL(path, SITE_URL).toString();
}

/** Solflare universal link that opens a URL in the Solflare in-app browser. */
export const solflareBrowseLink = (url = currentHitzUrl()) =>
  `https://solflare.com/ul/v1/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(SITE_URL)}`;

export const SOLFLARE_DOWNLOAD = 'https://solflare.com/download';
export const SOLFLARE_HOME = 'https://solflare.com';
