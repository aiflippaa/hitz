/** Calls one of our Supabase edge functions. Always resolves: failures come back as { ok: false, error }. */
export type FnResult<T> = ({ ok: true } & T) | { ok: false; error: string; code?: string } & Partial<T>;

export async function callFn<T extends object>(name: string, body: Record<string, unknown>): Promise<FnResult<T>> {
  const base = import.meta.env.VITE_SUPABASE_URL as string;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
  try {
    const res = await fetch(`${base}/functions/v1/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => null)) as (Record<string, unknown> & { ok?: boolean; error?: string }) | null;
    if (!json) return { ok: false, error: `The server answered HTTP ${res.status} with no data. Try again.` };
    if (json.ok === false || !res.ok) return { ...(json as object), ok: false, error: json.error ?? `HTTP ${res.status}` } as FnResult<T>;
    return json as FnResult<T>;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? `Network problem: ${e.message}` : 'Network problem. Check your connection and try again.' };
  }
}

export const toBase64 = (bytes: Uint8Array): string => {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s);
};
