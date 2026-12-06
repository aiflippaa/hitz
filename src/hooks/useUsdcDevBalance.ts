import { useEffect, useState } from 'react';
import { useConnection } from '@solana/wallet-adapter-react';
import { usdcDevBalance } from '@/lib/gacha';

/**
 * USDC-Dev balance (the devnet token Collector Crypt's dev environment charges for packs).
 * Separate from the Test USDC used for bets. Refreshes every 20s while `enabled`.
 */
export function useUsdcDevBalance(address: string | undefined, enabled = true): number | null {
  const { connection } = useConnection();
  const [balance, setBalance] = useState<number | null>(null);

  useEffect(() => {
    if (!address || !enabled) {
      setBalance(null);
      return;
    }
    let live = true;
    const load = () =>
      usdcDevBalance(connection, address)
        .then((b) => live && setBalance(b))
        .catch(() => live && setBalance(null));
    void load();
    const t = setInterval(load, 20_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [address, enabled, connection]);

  return balance;
}
