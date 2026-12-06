import { useContext } from 'react';
import { HitzStoreContext } from '@/lib/hitzStoreContext';

export function useHitz() {
  const ctx = useContext(HitzStoreContext);
  if (!ctx) throw new Error('useHitz must be used inside <HitzStoreProvider>');
  return ctx;
}
