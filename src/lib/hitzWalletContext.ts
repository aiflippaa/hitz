import { createContext } from 'react';
import type { WalletEnv } from './walletEnv';

export type WalletStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  /** User dismissed the request in Solflare. */
  | 'rejected'
  /** The app's RPC is not devnet. */
  | 'wrong-network'
  | 'error'
  /** Desktop without the Solflare extension. */
  | 'unavailable';

export interface HitzWallet {
  env: WalletEnv;
  status: WalletStatus;
  /** User-facing message for rejected / error / wrong-network. */
  message: string | null;
  address: string | null;
  /** Starts the right Solflare flow for this device. */
  connect: () => void;
  disconnect: () => Promise<void>;
  /**
   * Runs `action` now if connected; otherwise connects first and then runs it.
   * Returns true when it ran immediately.
   */
  requireWallet: (action: () => void) => boolean;
}

export const HitzWalletContext = createContext<HitzWallet | null>(null);

/** Errors raised by the wallet adapter (auto-connect included) are forwarded here from <WalletProvider onError>. */
type Listener = (e: unknown) => void;
const listeners = new Set<Listener>();
export const walletErrorBus = {
  emit: (e: unknown) => listeners.forEach((l) => l(e)),
  on: (l: Listener) => {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};
