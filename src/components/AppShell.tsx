import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import AutoLockWatcher from './AutoLockWatcher';
import BottomNav from './BottomNav';
import FirstVisit from './FirstVisit';
import NetworkBanner from './NetworkBanner';
import TopBar from './TopBar';
import { SITE_URL } from '@/lib/config';
import { cn } from '@/lib/utils';

/** Lobby and market go wide on desktop; forms and lists stay phone-width. */
function widthFor(pathname: string) {
  if (pathname === '/' || /^\/(market|m)\/[^/]+$/.test(pathname)) return 'max-w-md md:max-w-3xl lg:max-w-6xl';
  if (pathname === '/me') return 'max-w-md md:max-w-2xl';
  if (pathname === '/ripper') return 'max-w-md md:max-w-3xl';
  if (pathname === '/leaders' || pathname.startsWith('/u/')) return 'max-w-md md:max-w-2xl';
  if (pathname.startsWith('/replay/')) return 'max-w-md md:max-w-3xl lg:max-w-6xl';
  if (pathname.startsWith('/dev')) return 'max-w-md md:max-w-3xl lg:max-w-5xl';
  return 'max-w-md';
}

export default function AppShell() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  // Mobile keyboards cover the lower half of the screen: bring a focused field back into view above it.
  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t || !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (!window.matchMedia('(pointer: coarse)').matches) return;
      // Wait for the keyboard to finish opening, then center the field in what is left.
      window.setTimeout(() => t.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);
    };
    document.addEventListener('focusin', onFocus);
    return () => document.removeEventListener('focusin', onFocus);
  }, []);

  return (
    <div className="relative min-h-screen min-h-dvh overflow-x-clip">
      <TopBar />
      <NetworkBanner />
      <AutoLockWatcher />
      <FirstVisit />
      <main className={cn('mx-auto w-full min-w-0 px-4 pb-[calc(8rem+env(safe-area-inset-bottom))] pt-6 md:px-6 md:pb-16 md:pt-8', widthFor(pathname))} style={{ paddingLeft: 'max(1rem, env(safe-area-inset-left))', paddingRight: 'max(1rem, env(safe-area-inset-right))' }}>
        <Outlet />
        <footer className="mt-12 border-t border-hairline pt-5 text-center text-xs text-muted-foreground">
          <a href={SITE_URL} className="font-semibold text-foreground underline-offset-4 hover:underline">
            hitz.rip
          </a>{' '}
          · Test USDC (bets) on Solana devnet. Not real money.
          <br />
          Pack and card data from Collector Crypt. Not affiliated.
        </footer>
      </main>
      <BottomNav />
    </div>
  );
}
