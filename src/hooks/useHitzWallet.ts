import { useContext } from 'react';
import { HitzWalletContext } from '@/lib/hitzWalletContext';

export function useHitzWallet() {
  const ctx = useContext(HitzWalletContext);
  if (!ctx) throw new Error('useHitzWallet must be used inside <HitzWalletProvider>');
  return ctx;
}
