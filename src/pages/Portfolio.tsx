import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useWallet } from '@solana/wallet-adapter-react';
import ActionButton from '@/components/ActionButton';
import EmptyState from '@/components/EmptyState';
import FaucetButton from '@/components/FaucetButton';
import PositionRow from '@/components/PositionRow';
import SolflareConnectButton from '@/components/SolflareConnectButton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useHitz } from '@/hooks/useHitz';
import { useHitzWallet } from '@/hooks/useHitzWallet';
import { useToast } from '@/hooks/use-toast';
import { actionButtonVariants } from '@/lib/buttonVariants';
import { amount, usd } from '@/lib/format';
import { buildPositions, isClaimable, summarize, type Position } from '@/lib/positions';
import { playCash } from '@/lib/sound';
import { cn } from '@/lib/utils';

type TabKey = 'open' | 'claimable' | 'won' | 'lost' | 'refunded';

const EMPTY: Record<TabKey, string> = {
  open: 'Bets on rips that haven\u2019t settled yet show up here.',
  claimable: 'Winnings and refunds waiting to be claimed show up here.',
  won: 'Winning bets show up here. Refunds are not wins.',
  lost: 'Losing bets show up here. Hopefully it stays empty.',
  refunded: 'Bets that were refunded (expired market or one-sided pool) show up here.',
};

const Portfolio = () => {
  const { connected } = useWallet();
  const { bets, sessions, balance, claimAll } = useHitz();
  const { toast } = useToast();
  const { requireWallet } = useHitzWallet();

  const positions = useMemo(() => buildPositions(bets, sessions), [bets, sessions]);
  const groups = useMemo<Record<TabKey, Position[]>>(
    () => ({
      open: positions.filter((p) => p.state === 'PENDING'),
      claimable: positions.filter(isClaimable),
      won: positions.filter((p) => p.state === 'WON'),
      lost: positions.filter((p) => p.state === 'LOST'),
      refunded: positions.filter((p) => p.state === 'REFUND'),
    }),
    [positions],
  );
  const { staked, payout, claimable } = summarize(positions);
  const settledStake = positions.filter((p) => p.state !== 'PENDING').reduce((s, p) => s + p.bet.amount, 0);
  const pnl = payout - settledStake;
  const refundClaimable = positions.filter((p) => isClaimable(p) && p.state === 'REFUND').reduce((s, p) => s + p.payout, 0);

  const [tab, setTab] = useState<TabKey>(() => (groups.claimable.length ? 'claimable' : 'open'));

  if (!connected) {
    return (
      <div className="flex flex-col gap-6 pt-6">
        <div>
          <p className="kicker">My bets</p>
          <h1 className="mt-2 font-display text-6xl uppercase leading-[0.9]">Your slips</h1>
          <p className="mt-4 text-[15px] text-muted-foreground">Connect Solflare to see your positions and claim winnings.</p>
        </div>
        <SolflareConnectButton size="lg" block />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-5xl uppercase leading-none">My bets</h1>

      <section className="hitz-card stage-spotlight p-5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="kicker">Test USDC · devnet</p>
            <div className="mt-2 font-display text-5xl leading-none tabular-nums">{amount(balance)}</div>
          </div>
          <dl className="grid grid-cols-2 gap-x-5 gap-y-1 text-right text-xs tabular-nums">
            <dt className="text-muted-foreground">Staked</dt>
            <dd className="font-semibold">{usd(staked, true)}</dd>
            <dt className="text-muted-foreground">P&amp;L</dt>
            <dd className={cn('font-semibold', pnl > 0 ? 'text-hit' : pnl < 0 ? 'text-brick' : '')}>
              {pnl >= 0 ? '+' : '\u2212'}
              {usd(Math.abs(pnl), true)}
            </dd>
          </dl>
        </div>
        <FaucetButton block className="mt-4" />
      </section>

      {claimable > 0 && (
        <section className="hitz-card flex items-center justify-between gap-3 border-hit/40 p-4 shadow-glow-hit">
          <div>
            <div className="kicker text-hit">Ready to claim</div>
            <div className="font-display text-3xl leading-none tabular-nums text-hit">{usd(claimable, true)}</div>
            {refundClaimable > 0 && (
              <div className="mt-1 text-xs text-muted-foreground">
                {usd(claimable - refundClaimable, true)} winnings + {usd(refundClaimable, true)} refunds
              </div>
            )}
          </div>
          <ActionButton
            tone="hit"
            onClick={() =>
              requireWallet(() => {
                void claimAll().then((res) => {
                  if (res.ok) {
                    playCash();
                    toast({ title: `Claimed ${usd(res.amount, true)}`, description: 'Sent to your test USDC balance.' });
                  } else {
                    toast({ title: 'Claim failed', description: res.error, variant: 'destructive' });
                  }
                });
              })
            }
          >
            Claim all
          </ActionButton>
        </section>
      )}

      <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}>
        <TabsList className="grid h-12 w-full grid-cols-5 rounded-2xl border border-hairline bg-surface-sunken p-1">
          {(
            [
              ['open', 'Open'],
              ['claimable', 'Claim'],
              ['won', 'Won'],
              ['lost', 'Lost'],
              ['refunded', 'Refunded'],
            ] as const
          ).map(([key, label]) => (
            <TabsTrigger
              key={key}
              value={key}
              className="h-full gap-0.5 rounded-xl px-0.5 font-display text-[12px] uppercase sm:gap-1 sm:text-[15px] data-[state=active]:bg-surface-raised"
            >
              {label}
              <span
                className={cn(
                  'text-xs tabular-nums',
                  key === 'claimable' && groups.claimable.length ? 'text-hit' : 'text-muted-foreground',
                )}
              >
                {groups[key].length}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>

        {(Object.keys(EMPTY) as TabKey[]).map((key) => (
          <TabsContent key={key} value={key} className="mt-4">
            {groups[key].length ? (
              <ul className="flex flex-col gap-3">
                {groups[key].map((p) => (
                  <li key={p.bet.id}>
                    <PositionRow position={p} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title="Nothing here yet"
                body={EMPTY[key]}
                action={
                  key === 'open' ? (
                    <Link to="/" className={actionButtonVariants({ tone: 'hit', size: 'md' })}>
                      Find a live rip
                    </Link>
                  ) : undefined
                }
              />
            )}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
};

export default Portfolio;
