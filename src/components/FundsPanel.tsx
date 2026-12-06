import { ExternalLink } from 'lucide-react';
import ActionButton from './ActionButton';
import FaucetButton from './FaucetButton';
import { USDC_DEV_FAUCET } from '@/lib/gacha';
import { actionButtonVariants } from '@/lib/buttonVariants';

/** Both kinds of free devnet funds: Test USDC for bets (in-app faucet) and USDC-Dev for test packs (external faucet). */
export default function FundsPanel({ onDone }: { onDone?: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <section className="hitz-card flex flex-col gap-2 p-4">
        <p className="kicker">1 · For bets</p>
        <p className="text-sm text-muted-foreground">Test USDC is what you stake on HIT, BRICK, YES and NO. It is minted by the HITZ program and confirmed in Solflare.</p>
        <FaucetButton block />
      </section>
      <section className="hitz-card flex flex-col gap-2 p-4">
        <p className="kicker">2 · For packs (ripper only)</p>
        <p className="text-sm text-muted-foreground">USDC-Dev pays for test packs on Collector Crypt&apos;s dev machines. Only needed if you go live as a ripper.</p>
        <a href={USDC_DEV_FAUCET} target="_blank" rel="noreferrer" className={actionButtonVariants({ tone: 'ghost', size: 'md', block: true })}>
          Get USDC-Dev <ExternalLink className="h-4 w-4" />
        </a>
      </section>
      <p className="text-center text-xs text-muted-foreground">Both are devnet tokens with no real value. You need a little devnet SOL for fees too.</p>
      {onDone && (
        <ActionButton tone="primary" size="lg" block onClick={onDone}>
          Start playing
        </ActionButton>
      )}
    </div>
  );
}
