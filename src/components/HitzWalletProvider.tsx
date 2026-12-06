import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { WalletReadyState, type WalletName } from '@solana/wallet-adapter-base';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DEVNET_GENESIS } from '@/lib/config';
import { HitzWalletContext, walletErrorBus, type HitzWallet, type WalletStatus } from '@/lib/hitzWalletContext';
import { AUTO_CONNECT_PARAM, detectWalletEnv, solflareBrowseLink, type WalletEnv } from '@/lib/walletEnv';

export const SOLFLARE = 'Solflare' as WalletName;
export const MWA = 'Mobile Wallet Adapter' as WalletName;
/** The only wallets HITZ will ever select. Wallet Standard may detect others (Phantom etc.); they are ignored. */
export const ALLOWED_WALLETS = new Set<string>([SOLFLARE, MWA]);

const isRejection = (e: unknown) => {
  const err = e as { name?: string; message?: string; error?: { code?: number; message?: string } } | null;
  const text = `${err?.name ?? ''} ${err?.message ?? ''} ${err?.error?.message ?? ''}`;
  return err?.error?.code === 4001 || /reject|cancel|denied|declined|closed/i.test(text);
};

/** Solflare-only wallet state machine: detection, deep link, connect-then-continue, network check. */
export default function HitzWalletProvider({ children }: { children: ReactNode }) {
  const { wallets, wallet, select, connect: adapterConnect, disconnect: adapterDisconnect, connected, connecting, publicKey } = useWallet();
  const { connection } = useConnection();
  const [env, setEnv] = useState<WalletEnv>(detectWalletEnv);
  const [failure, setFailure] = useState<{ kind: 'rejected' | 'error'; message: string } | null>(null);
  const [wrongNetwork, setWrongNetwork] = useState(false);
  const [requested, setRequested] = useState(false);
  const queue = useRef<(() => void)[]>([]);

  // Extensions and the in-app browser can inject after first paint.
  useEffect(() => {
    const re = () => setEnv(detectWalletEnv());
    const timers = [300, 1000, 2500].map((ms) => window.setTimeout(re, ms));
    window.addEventListener('load', re);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener('load', re);
    };
  }, []);

  // Never keep a non-Solflare wallet selected (e.g. a stale "Phantom" name in storage).
  useEffect(() => {
    if (wallet && !ALLOWED_WALLETS.has(wallet.adapter.name)) select(null);
  }, [wallet, select]);

  const fail = useCallback((e: unknown) => {
    queue.current = [];
    setRequested(false);
    setFailure(
      isRejection(e)
        ? { kind: 'rejected', message: 'Connection cancelled in Solflare.' }
        : { kind: 'error', message: e instanceof Error && e.message ? e.message : 'Could not connect to Solflare.' },
    );
  }, []);

  useEffect(() => walletErrorBus.on((e) => requested && fail(e)), [requested, fail]);

  const targetName = useMemo<WalletName | null>(() => {
    if (env === 'injected') {
      const sf = wallets.find((w) => w.adapter.name === SOLFLARE && w.readyState === WalletReadyState.Installed);
      return sf ? SOLFLARE : null;
    }
    if (env === 'android') return wallets.some((w) => w.adapter.name === MWA) ? MWA : null;
    return null;
  }, [env, wallets]);

  const connect = useCallback(() => {
    setFailure(null);
    if (env === 'ios' || (env === 'android' && !targetName)) {
      // Open hitz.rip inside Solflare's in-app browser; it auto-connects there.
      window.location.href = solflareBrowseLink();
      return;
    }
    if (env === 'desktop' || !targetName) {
      setFailure({ kind: 'error', message: 'Solflare was not detected in this browser.' });
      return;
    }
    setRequested(true);
    if (wallet?.adapter.name === targetName) {
      adapterConnect().catch(fail);
    } else {
      // Selecting triggers the adapter's auto-connect (gated to Solflare / MWA in App).
      select(targetName);
    }
  }, [env, targetName, wallet, adapterConnect, select, fail]);

  // Opened via the Solflare deep link: connect straight away, then clean the URL.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get(AUTO_CONNECT_PARAM) !== '1') return;
    if (env !== 'injected' || !targetName) return;
    url.searchParams.delete(AUTO_CONNECT_PARAM);
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    if (!connected) connect();
  }, [env, targetName, connected, connect]);

  // Connected: verify the network, then run whatever the user was trying to do.
  useEffect(() => {
    if (!connected) return;
    setFailure(null);
    setRequested(false);
    let live = true;
    connection
      .getGenesisHash()
      .then((g) => live && setWrongNetwork(g !== DEVNET_GENESIS))
      .catch(() => undefined);
    const pending = queue.current;
    queue.current = [];
    pending.forEach((fn) => window.setTimeout(fn, 0));
    return () => {
      live = false;
    };
  }, [connected, connection]);

  const disconnect = useCallback(async () => {
    queue.current = [];
    setFailure(null);
    setRequested(false);
    await adapterDisconnect().catch(() => undefined);
  }, [adapterDisconnect]);

  const requireWallet = useCallback(
    (action: () => void) => {
      if (connected && !wrongNetwork) {
        action();
        return true;
      }
      if (!connected) {
        queue.current = [...queue.current, action];
        connect();
      }
      return false;
    },
    [connected, wrongNetwork, connect],
  );

  const status: WalletStatus = connected
    ? wrongNetwork
      ? 'wrong-network'
      : 'connected'
    : connecting || requested
      ? 'connecting'
      : failure
        ? failure.kind
        : env === 'desktop'
          ? 'unavailable'
          : 'idle';

  const message =
    status === 'wrong-network'
      ? 'HITZ runs on Solana devnet. The app is connected to a different network.'
      : status === 'rejected' || status === 'error'
        ? failure?.message ?? null
        : null;

  const value = useMemo<HitzWallet>(
    () => ({ env, status, message, address: publicKey?.toBase58() ?? null, connect, disconnect, requireWallet }),
    [env, status, message, publicKey, connect, disconnect, requireWallet],
  );

  return <HitzWalletContext.Provider value={value}>{children}</HitzWalletContext.Provider>;
}
