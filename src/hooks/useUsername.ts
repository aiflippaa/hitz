import { useEffect, useSyncExternalStore } from 'react';
import { useDomain } from './useDomain';
import { shortAddr } from '@/lib/format';
import { namesVersion, peekUsername, requestUsername, subscribeNames } from '@/lib/profiles';

/** The wallet's claimed HITZ username, or null (undefined only for a moment while it is being looked up). */
export function useUsername(address?: string): string | null | undefined {
  useSyncExternalStore(subscribeNames, namesVersion, namesVersion);
  useEffect(() => requestUsername(address), [address]);
  return peekUsername(address);
}

/** Username, then primary .sol name, then short address. */
export function useDisplayName(address?: string, chars = 4): string {
  const username = useUsername(address);
  const domain = useDomain(address);
  return username ?? domain ?? (address ? shortAddr(address, chars) : '');
}
