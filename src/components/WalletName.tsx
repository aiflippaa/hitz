import StreakFlame from './StreakFlame';
import { useDomain } from '@/hooks/useDomain';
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
}

/** Primary .sol domain for a wallet, falling back to a shortened address, plus streak flame. */
export default function WalletName({ address, fallback, chars = 4, className, streak = true }: Props) {
  const domain = useDomain(address);
  const n = useStreak(streak ? address : undefined);
  const text = domain ?? fallback ?? (address ? shortAddr(address, chars) : '');
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5', className)} title={address}>
      <span className="truncate">{text}</span>
      <StreakFlame n={n} />
    </span>
  );
}
