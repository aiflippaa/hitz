import { useEffect, useState } from 'react';
import { useConnection } from '@solana/wallet-adapter-react';
import { PublicKey } from '@solana/web3.js';

/**
 * The lock transaction signature. The indexer fills it in a few seconds after the lock, so when it is not there yet
 * but the lock slot is, find the signature on the rip account whose slot is the lock slot.
 */
export function useLockSignature(ripAddress: string, lockSlot: number | undefined, indexed: string | undefined): { sig: string | undefined; looking: boolean } {
  const { connection } = useConnection();
  const [found, setFound] = useState<string | undefined>();
  const [looking, setLooking] = useState(false);

  useEffect(() => {
    if (indexed || !lockSlot) return;
    let live = true;
    setLooking(true);
    const find = async () => {
      try {
        const sigs = await connection.getSignaturesForAddress(new PublicKey(ripAddress), { limit: 100 }, 'confirmed');
        const hit = sigs.find((s) => s.slot === lockSlot && !s.err);
        if (live && hit) setFound(hit.signature);
      } catch {
        /* retried below */
      } finally {
        if (live) setLooking(false);
      }
    };
    void find();
    const t = setInterval(() => void find(), 6000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [connection, ripAddress, lockSlot, indexed]);

  return { sig: indexed ?? found, looking: looking && !indexed && !found };
}
