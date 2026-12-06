import { useEffect, useState } from 'react';
import { lookupDomain, peekDomain } from '@/lib/sns';

/** Primary .sol domain for a wallet, or null while loading / when none exists. */
export function useDomain(address?: string): string | null {
  const [name, setName] = useState<string | null>(() => peekDomain(address) ?? null);

  useEffect(() => {
    if (!address) {
      setName(null);
      return;
    }
    let live = true;
    const cached = peekDomain(address);
    if (cached !== undefined) setName(cached);
    else {
      setName(null);
      lookupDomain(address).then((n) => live && setName(n));
    }
    return () => {
      live = false;
    };
  }, [address]);

  return name;
}
