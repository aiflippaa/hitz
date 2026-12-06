import { AlertTriangle } from 'lucide-react';
import { useHitzWallet } from '@/hooks/useHitzWallet';
import type { WalletEnv } from '@/lib/walletEnv';

const STEPS: Record<WalletEnv, string[]> = {
  desktop: ['Click the Solflare icon in your browser toolbar.', 'Open Settings, then Network.', 'Choose Devnet, then reload this page.'],
  android: ['Open the Solflare app.', 'Go to Settings, then Network.', 'Choose Devnet, then come back here and reload.'],
  ios: ['Open the Solflare app.', 'Go to Settings, then Network.', 'Choose Devnet, then come back here and reload.'],
  injected: ['Open the Solflare menu, then Settings.', 'Tap Network and choose Devnet.', 'Reload this page.'],
};

/** Shown under the header while the wallet is connected but not on Solana devnet. Steps depend on the device. */
export default function NetworkBanner() {
  const { status, env } = useHitzWallet();
  if (status !== 'wrong-network') return null;
  return (
    <div role="alert" className="border-b border-brick/40 bg-brick/10">
      <div className="mx-auto flex max-w-6xl gap-3 px-4 py-3 md:px-6">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-brick" aria-hidden />
        <div className="min-w-0 text-sm">
          <p className="font-semibold text-foreground">Switch Solflare to Devnet</p>
          <p className="text-xs text-muted-foreground">HITZ runs on Solana devnet with test USDC. Nothing here uses real money.</p>
          <ol className="mt-1.5 list-decimal pl-4 text-xs text-muted-foreground">
            {STEPS[env].map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
