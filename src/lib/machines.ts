/**
 * Live pack list from Collector Crypt (GET /api/machines), cached in memory and localStorage and
 * refreshed every 10 minutes. There is no hardcoded pack list: if the API has never answered, the picker
 * says so and offers a retry. Images in /public/packs/<code>.png are used only when an API image fails.
 */
import { fetchMachines, type Machine } from './ccApi';

export const MACHINES_TTL_MS = 10 * 60_000;
// v2: names are stored in full (and accented); v1 caches held unaccented names.
const STORAGE_KEY = 'hitz:machines:v2';

export interface MachinesState {
  machines: Machine[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  at: number;
}

let state: MachinesState = hydrate();
let inflight: Promise<void> | null = null;
let timer: number | undefined;
const listeners = new Set<() => void>();

function hydrate(): MachinesState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { machines: Machine[]; at: number };
      if (Array.isArray(parsed.machines) && parsed.machines.length) return { machines: parsed.machines, status: 'idle', error: null, at: parsed.at };
    }
  } catch {
    /* storage unavailable or corrupt: start empty */
  }
  return { machines: [], status: 'idle', error: null, at: 0 };
}

function set(next: Partial<MachinesState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export const getMachinesState = () => state;
export const subscribeMachines = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
export const getMachine = (code: string) => state.machines.find((m) => m.code === code);

/** Fetch unless the cache is fresh. A failed refresh keeps the last good list. */
export function loadMachines(force = false): Promise<void> {
  if (!force && state.machines.length && Date.now() - state.at < MACHINES_TTL_MS) return Promise.resolve();
  if (inflight) return inflight;
  set({ status: 'loading' });
  inflight = fetchMachines()
    .then((machines) => {
      if (!machines.length) throw new Error('Collector Crypt returned no packs.');
      const at = Date.now();
      set({ machines, status: 'ready', error: null, at });
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ machines, at }));
      } catch {
        /* ignore quota errors */
      }
    })
    .catch((e) => set({ status: 'error', error: e instanceof Error ? e.message : String(e) }))
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Start the 10-minute refresh loop (idempotent). */
export function startMachinesRefresh() {
  void loadMachines();
  if (timer === undefined) timer = window.setInterval(() => void loadMachines(true), MACHINES_TTL_MS);
}

// Start as soon as anything imports this module, so names and art are ready before the first render needs them.
if (typeof window !== 'undefined') startMachinesRefresh();

/** Packs grouped by menuCategory, in the API's menu order. */
export function groupByCategory(machines: Machine[]): { category: string; machines: Machine[] }[] {
  const groups = new Map<string, Machine[]>();
  for (const m of machines) groups.set(m.category, [...(groups.get(m.category) ?? []), m]);
  return [...groups.entries()].map(([category, list]) => ({ category, machines: list }));
}

/** "pokemon_50" -> "Pokemon 50". Only used when a code is not in the live list. */
export const humanizeCode = (code: string) =>
  code
    .split(/[_-]/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
