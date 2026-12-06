import { useEffect, useSyncExternalStore } from 'react';
import { getMachinesState, groupByCategory, loadMachines, startMachinesRefresh, subscribeMachines } from '@/lib/machines';

/** Live Collector Crypt packs, grouped by menuCategory. Starts the 10-minute refresh on first use. */
export function useMachines() {
  const state = useSyncExternalStore(subscribeMachines, getMachinesState, getMachinesState);
  useEffect(() => {
    startMachinesRefresh();
  }, []);
  return { ...state, groups: groupByCategory(state.machines), reload: () => loadMachines(true) };
}

/** One pack by code, re-rendering when the list refreshes. */
export function useMachine(code: string | undefined) {
  const state = useSyncExternalStore(subscribeMachines, getMachinesState, getMachinesState);
  return code ? state.machines.find((m) => m.code === code) : undefined;
}
