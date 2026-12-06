import { NavLink } from 'react-router-dom';
import { Flame, Radio, Ticket, Trophy } from 'lucide-react';
import { useMemo } from 'react';
import { useHitz } from '@/hooks/useHitz';
import { buildPositions, isClaimable } from '@/lib/positions';
import { cn } from '@/lib/utils';

const TABS = [
  { to: '/', label: 'Live', icon: Radio, end: true },
  { to: '/ripper', label: 'Rip', icon: Flame, end: false },
  { to: '/leaders', label: 'Leaders', icon: Trophy, end: false },
  { to: '/me', label: 'My Bets', icon: Ticket, end: false },
];

export default function BottomNav() {
  const { bets, sessions } = useHitz();
  const claimable = useMemo(() => buildPositions(bets, sessions).filter(isClaimable).length, [bets, sessions]);

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 md:hidden border-t border-hairline/60 bg-background/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
      <div className="mx-auto grid h-[68px] max-w-md grid-cols-4">
        {TABS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                'relative flex flex-col items-center justify-center gap-1 text-[11px] font-semibold uppercase tracking-[0.12em] transition-colors duration-200 ease-hitz',
                isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive && <span className="absolute top-0 h-0.5 w-10 rounded-full bg-hit" />}
                <span className="relative">
                  <Icon className={cn('h-5 w-5', isActive && 'text-hit')} strokeWidth={2.25} />
                  {label === 'My Bets' && claimable > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-hit px-1 text-[9px] font-bold text-hit-foreground">
                      {claimable}
                    </span>
                  )}
                </span>
                {label}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
