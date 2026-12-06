import type { KeyboardEvent, MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import StreakFlame from './StreakFlame';
import { useDomain } from '@/hooks/useDomain';
import { useUsername } from '@/hooks/useUsername';
import { useStreak } from '@/hooks/useResults';
import { shortAddr } from '@/lib/format';
import { cn } from '@/lib/utils';

interface Props {
  address?: string;
  /** Shown when there is no .sol domain. Defaults to the shortened address. */
  fallback?: string;
  chars?: number;
  className?: string;
  /** Show the win-streak flame for 3+ wins in a row. */
  streak?: boolean;
  /** Tapping opens the profile (/u/username, or /u/wallet). Turn off only where the name is the page's own title. */
  link?: boolean;
}

/**
 * HITZ username, then primary .sol domain, then a shortened address, plus streak flame.
 * It is a button-like span rather than an <a>, so it can sit inside a card that is itself a link:
 * the click is handled here and does not bubble to the card.
 */
export default function WalletName({ address, fallback, chars = 4, className, streak = true, link = true }: Props) {
  const navigate = useNavigate();
  const username = useUsername(address);
  const domain = useDomain(address);
  const n = useStreak(streak ? address : undefined);
  const text = username ?? domain ?? fallback ?? (address ? shortAddr(address, chars) : '');
  const clickable = link && !!address;

  const open = (e: MouseEvent | KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    navigate(`/u/${username ?? address}`);
  };

  return (
    <span
      className={cn('inline-flex min-w-0 items-center gap-1.5', clickable && 'cursor-pointer hover:underline hover:underline-offset-4', className)}
      title={address}
      {...(clickable
        ? {
            role: 'link',
            tabIndex: 0,
            onClick: open,
            onKeyDown: (e: KeyboardEvent) => {
              if (e.key === 'Enter') open(e);
            },
          }
        : {})}
    >
      <span className="truncate">{text}</span>
      <StreakFlame n={n} />
    </span>
  );
}
