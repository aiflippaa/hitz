/**
 * Tiny shared store: which markets are being locked right now (auto-lock at 0:00 or the LOCK & RIP button),
 * so every screen can show "Locking…" without prop drilling.
 */
import { useSyncExternalStore } from 'react';

const active = new Set<string>();
const subs = new Set<() => void>();
let snapshot: ReadonlySet<string> = new Set();

export function setLocking(id: string, on: boolean) {
  if (on) active.add(id);
  else active.delete(id);
  snapshot = new Set(active);
  subs.forEach((fn) => fn());
}

export const useIsLocking = (id: string): boolean =>
  useSyncExternalStore(
    (fn) => {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
    () => snapshot.has(id),
    () => false,
  );
