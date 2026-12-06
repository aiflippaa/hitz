import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import AutoLockWatcher from './AutoLockWatcher';
import BottomNav from './BottomNav';
import TopBar from './TopBar';
import { SITE_URL } from '@/lib/config';
import { cn } from '@/lib/utils';

/** Lobby and market go wide on desktop; forms and lists stay phone-width. */
function widthFor(pathname: string) {
  if (pathname === '/' || /^\/market\/[^/]+$/.test(pathname)) return 'max-w-md md:max-w-3xl lg:max-w-6xl';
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

  return (
    <div className="relative min-h-screen">
      <TopBar />
      <AutoLockWatcher />
      <main className={cn('mx-auto w-full px-4 pb-32 pt-5 md:px-6 md:pb-16 md:pt-8', widthFor(pathname))}>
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
