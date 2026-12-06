/**
 * Collector Crypt cuts card names at about 32 characters ("2002 #037 Lanturn 1st Edition PS"). When the name ends in a
 * broken grader prefix, drop it and append the real grade ("PSA 9") so the full label reads correctly.
 */
const CUT_GRADER = /\s+(?:P|PS|B|BG|C|CG|S|SG|T|TA)$/i;

export function fullCardName(name: string, grade?: string | null): string {
  let n = name.trim();
  const g = (grade ?? '').trim();
  if (g && n.toLowerCase().includes(g.toLowerCase())) return n;
  if (CUT_GRADER.test(n)) n = n.replace(CUT_GRADER, '');
  // A cut like "... PSA" or "... PSA 9" is already whole; only add the grade when the name doesn't carry one.
  if (g && !/\b(PSA|BGS|CGC|SGC|CBCS|TAG)\b/i.test(n)) n = `${n} ${g}`;
  return n;
}
