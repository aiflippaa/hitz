import { Link, NavLink } from 'react-router-dom';
import HitTicker from './HitTicker';
import HitzLogo from './HitzLogo';
import SoundToggle from './SoundToggle';
import SolflareConnectButton from './SolflareConnectButton';
import { cn } from '@/lib/utils';

const NAV = [
  { to: '/', label: 'Live', end: true },
  { to: '/ripper', label: 'Go live', end: false },
  { to: '/leaders', label: 'Leaders', end: false },
  { to: '/me', label: 'My bets', end: false },
];

export default function TopBar() {
  return (
    <header className="sticky top-0 z-40 border-b border-hairline/60 bg-background/80 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 min-[400px]:px-4 md:px-6">
        <div className="flex shrink-0 items-center gap-4 md:gap-8">
          {/* Devnet badge sits under the wordmark so it can never collide with the wallet pill. */}
          <Link to="/" className="flex shrink-0 flex-col items-start gap-1" aria-label="HITZ home (devnet)">
            <HitzLogo />
            <span className="rounded-full border border-hairline px-1.5 py-[2px] text-[8px] font-semibold uppercase leading-none tracking-[0.16em] text-muted-foreground">
              Devnet
            </span>
          </Link>
          <nav className="hidden items-center gap-1 md:flex">
            {NAV.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'rounded-full px-3.5 py-2 text-sm font-semibold transition-colors duration-200 ease-hitz',
                    isActive ? 'bg-surface-raised text-foreground' : 'text-muted-foreground hover:text-foreground',
                  )
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
        <div className="flex min-w-0 items-center gap-1.5 min-[400px]:gap-2">
          <SoundToggle />
          <SolflareConnectButton />
        </div>
      </div>
      <HitTicker />
    </header>
  );
}
