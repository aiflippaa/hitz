/**
 * Failure toasts: always say what happened and what to do next, never just "Bet failed".
 * `explainError` turns raw wallet / RPC / server errors into one plain sentence.
 */
export function explainError(raw?: string | null): string {
  const e = (raw ?? '').trim();
  if (/reject|declin|denied|cancel|closed|refus|not signed|user abort/i.test(e)) return 'Solflare was closed or the request was declined before signing.';
  if (/insufficient|not enough|0x1\b|exceeds balance/i.test(e)) return 'Your wallet balance is too low for this.';
  if (/blockhash|expired|timed? ?out|timeout/i.test(e)) return 'The transaction did not confirm in time (devnet can be slow).';
  if (/failed to fetch|network|429|rate.?limit|unreachable|offline/i.test(e)) return 'The network is busy or could not be reached.';
  if (!e) return 'Something went wrong on our side.';
  return /[.!?]$/.test(e) ? e : `${e}.`;
}

/** Toast props: `${what} failed` + the reason + the next step. */
export function failureToast(what: string, raw: string | null | undefined, next: string) {
  return { title: `${what} failed`, description: `${explainError(raw)} ${next}`, variant: 'destructive' as const };
}
