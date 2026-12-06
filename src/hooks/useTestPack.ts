import { useEffect, useState } from 'react';
import { loadDevMachines, pickTestPack, type TestPackPick } from '@/lib/devMachines';

export interface TestPackState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  pick: TestPackPick | null;
  error: string | null;
}

/** Resolves which dev-gacha machine a Test mode rip buys for this market's pack. Idle outside Test mode. */
export function useTestPack(code: string, price: number, name: string, category: string | undefined, enabled: boolean): TestPackState {
  const [state, setState] = useState<TestPackState>({ status: 'idle', pick: null, error: null });

  useEffect(() => {
    if (!enabled) {
      setState({ status: 'idle', pick: null, error: null });
      return;
    }
    let live = true;
    setState({ status: 'loading', pick: null, error: null });
    loadDevMachines()
      .then((list) => live && setState({ status: 'ready', pick: pickTestPack(code, price, name, category, list), error: null }))
      .catch((e) => live && setState({ status: 'error', pick: null, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [code, price, name, category, enabled]);

  return state;
}
