import { useWallet } from '@solana/wallet-adapter-react';
import type { RipSession } from '@/lib/types';

/**
 * True when the connected wallet created this market. Manual markets: the onchain ripper (session.isMine).
 * Auto-rip markets: the onchain ripper is the HITZ auto-ripper, so the human creator is session.auto.creator.
 */
export function useIsCreator(session: RipSession | null | undefined): boolean {
  const { publicKey } = useWallet();
  const me = publicKey?.toBase58();
  return !!session && !!me && (session.isMine || session.auto?.creator === me);
}
