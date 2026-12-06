import { Droplets, Loader2 } from 'lucide-react';
import { useState } from 'react';
import ActionButton from './ActionButton';
import { useHitz } from '@/hooks/useHitz';
import { useHitzWallet } from '@/hooks/useHitzWallet';
import { useToast } from '@/hooks/use-toast';
import { HITZ_CONFIG } from '@/lib/config';
import { amount } from '@/lib/format';

/** Mints test USDC through the program's own faucet instruction, signed in Solflare. */
export default function FaucetButton({ block = false, className }: { block?: boolean; className?: string }) {
  const { faucet } = useHitz();
  const { requireWallet } = useHitzWallet();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    const res = await faucet();
    setBusy(false);
    if (res.ok) toast({ title: `+${amount(HITZ_CONFIG.faucetAmount)} Test USDC (bets)`, description: 'Devnet funds only, with no real value.' });
    else toast({ title: 'Faucet failed', description: res.error, variant: 'destructive' });
  };

  return (
    <ActionButton tone="ghost" size="md" block={block} className={className} disabled={busy} onClick={() => requireWallet(() => void run())}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Droplets className="h-4 w-4" />} Get {amount(HITZ_CONFIG.faucetAmount)} Test USDC (bets)
    </ActionButton>
  );
}
