import { useMemo } from 'react';
import ActionButton from './ActionButton';
import SideChip from './SideChip';
import { useHitz } from '@/hooks/useHitz';
import { useToast } from '@/hooks/use-toast';
import { usd } from '@/lib/format';
import { failureToast } from '@/lib/failure';
import { buildPositions, summarize } from '@/lib/positions';
import type { RipSession } from '@/lib/types';
import { cn } from '@/lib/utils';

const STATE_CLS = { PENDING: 'text-muted-foreground', WON: 'text-hit', LOST: 'text-brick', REFUND: 'text-muted-foreground' };

/** The viewer's bets on one rip, plus claim. */
export default function SessionPositions({ session }: { session: RipSession }) {
  const { bets, claimSession } = useHitz();
  const { toast } = useToast();
  const positions = useMemo(
    () => buildPositions(bets.filter((b) => b.sessionId === session.id), [session]),
    [bets, session],
  );
  if (!positions.length) return null;
  const { staked, claimable } = summarize(positions);

  return (
    <section className="hitz-card p-4">
      <header className="mb-3 flex items-baseline justify-between">
        <h3 className="font-display text-2xl uppercase leading-none">Your bets</h3>
        <span className="text-xs tabular-nums text-muted-foreground">Staked {usd(staked, true)}</span>
      </header>
      <ul className="divide-y divide-hairline">
        {positions.map((p) => (
          <li key={p.bet.id} className="flex items-center justify-between gap-3 py-2.5">
            <div className="flex items-center gap-2">
              <SideChip side={p.bet.side} />
              <span className="text-sm tabular-nums">{usd(p.bet.amount, true)}</span>
            </div>
            <span className={cn('text-sm font-bold tabular-nums', STATE_CLS[p.state])}>
              {p.state === 'PENDING' ? 'Pending' : p.state === 'LOST' ? 'Lost' : `${usd(p.payout, true)}${p.bet.claimed ? ' · claimed' : ''}`}
            </span>
          </li>
        ))}
      </ul>
      {claimable > 0 && (
        <ActionButton
          tone="hit"
          size="lg"
          block
          className="mt-3"
          onClick={() => {
            void claimSession(session.id).then((res) => {
              if (res.ok) toast({ title: `Claimed ${usd(res.amount, true)}`, description: 'Sent to your test USDC balance.' });
              else toast(failureToast('Claim', res.error, 'Your payout is safe onchain. Tap Claim to try again.'));
            });
          }}
        >
          Claim {usd(claimable, true)}
        </ActionButton>
      )}
    </section>
  );
}
