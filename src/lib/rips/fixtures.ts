import { getRipResult, type ParsedRip } from './collectorCrypt';
import { toRipError } from './errors';

export interface RipFixture {
  id: string;
  title: string;
  signatures: { purchase: string; opened: string; buyback: string };
  expected: {
    outcome: 'HIT' | 'BRICK';
    memo: string;
    /** packType from /api/pack/status. */
    packType: string;
    packPriceUsdc: number;
    cardValueUsd: number;
    cardMint: string;
    cardName: string;
    ripper: string;
  };
}

/** Real mainnet rips used as parser regression tests on /dev/rips. */
export const RIP_FIXTURES: RipFixture[] = [
  {
    id: 'A',
    title: 'Rip A',
    signatures: {
      purchase: '3Umcyzyfh6ghEWNbCuYZG25EQFBTWoH3hK5icbWVwP1trfFGSh8FR8kHHsZQJMJNdAEvKpXpDJgKAfpC2jrP6wxw',
      opened: 'RrA6CzG6etgwjSd7ksmZEuiTRYeeKHri2g8aLo9pk4DExHAgs7BQWe9FEZ1WGbPPaZ8dm9DEbp7T34hTeh5kJZq',
      buyback: '3DeShwsnLKLRMtLiBMq6Bp5w9hDwMdF1Dc9wf4VsVPMq1XidChrJc3YZbZeamPp2w1x9dfUkQkkVraNSzbGk68KR',
    },
    expected: {
      outcome: 'HIT',
      memo: 'cc-afa9876a-8941-4f80-ab9b-b02ac88b28f9',
      packType: 'pokemon_50',
      packPriceUsdc: 50,
      cardValueUsd: 74.8,
      cardMint: '3SWM8PGzgnb5XpUTXtk4wtbGYvZvhgdJxqTNDqyETDVQ',
      cardName: '1999 #2 Articuno-Holo BGS 8 Fossil',
      ripper: 'H6n2bv6pLWUsn3CynLjTchqnLhgp5aHndHRQhdNW6DUg',
    },
  },
  {
    id: 'B',
    title: 'Rip B',
    signatures: {
      purchase: '4ZWmY6Vjcd3kbvagKchHCWNXeC9u8wP6FSkUKfC6u6tk6TeZUAehwskjj5U6bUZxPSQXmYU5a1yVDQLM7FKePVaY',
      opened: '24bgHP7c3RVYB8yCScNYTfRBj9ENFQMarDpYJw2uyHEzy73pM1cfmUYeNbHhNCdWEs9kMXVS1xeMVi3b1o9owvDD',
      buyback: '4BfqDMtMcvJ79a76TeUVhZJTWuBHyHns8npe3n7XBt4uuNy7JL7iLDmCgWw2P5FyvBW6ikHkYBxtuDd38oVZQZif',
    },
    expected: {
      outcome: 'BRICK',
      memo: 'comic-f8d91287-b3cb-45b6-b362-3bd339e97ef2',
      packType: 'edoom_25',
      packPriceUsdc: 25,
      cardValueUsd: 23.4,
      cardMint: 'A8QGcvjnTG5UBGnKMSHtKbmp87c2WazASjayXY3Twwrw',
      cardName: '1993 #52 Longshot PSA 9 Marvel Masterpieces',
      ripper: 'H6n2bv6pLWUsn3CynLjTchqnLhgp5aHndHRQhdNW6DUg',
    },
  },
];

export interface FixtureCheck {
  label: string;
  expected: string;
  actual: string;
  pass: boolean;
}

export interface FixtureRun {
  rip?: ParsedRip;
  checks: FixtureCheck[];
  pass: boolean;
}

const money = (n: number) => `$${n.toFixed(2)}`;
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const short = (s: string) => `${s.slice(0, 6)}…${s.slice(-4)}`;

/** Parse from the Opened tx, compare every field, then check the other entry points and the fairness rule. */
export async function runFixture(fx: RipFixture): Promise<FixtureRun> {
  const e = fx.expected;
  const checks: FixtureCheck[] = [];

  let rip: ParsedRip;
  try {
    rip = await getRipResult(fx.signatures.opened);
  } catch (err) {
    const re = toRipError(err);
    return { checks: [{ label: 'Parse (Opened tx)', expected: 'parsed', actual: `${re.code}: ${re.message}`, pass: false }], pass: false };
  }

  const nameOk = norm(rip.card.name).includes(norm(e.cardName)) || norm(e.cardName).includes(norm(rip.card.name));
  checks.push(
    { label: 'Outcome', expected: e.outcome, actual: rip.outcome, pass: rip.outcome === e.outcome },
    { label: 'Pack type (API)', expected: e.packType, actual: rip.packType ?? 'none', pass: rip.packType === e.packType },
    { label: 'Chain vs API', expected: 'no flags', actual: rip.flags.length ? rip.flags.join(' ') : 'no flags', pass: rip.flags.length === 0 },
    { label: 'Pack price', expected: money(e.packPriceUsdc), actual: money(rip.packPriceUsdc), pass: Math.abs(rip.packPriceUsdc - e.packPriceUsdc) < 0.005 },
    { label: 'Card value', expected: money(e.cardValueUsd), actual: money(rip.cardValueUsd), pass: Math.abs(rip.cardValueUsd - e.cardValueUsd) < 0.005 },
    { label: 'Card mint', expected: short(e.cardMint), actual: short(rip.card.mint), pass: rip.card.mint === e.cardMint },
    { label: 'Card name', expected: e.cardName, actual: rip.card.name, pass: nameOk },
    { label: 'Memo', expected: e.memo, actual: rip.memo, pass: rip.memo === e.memo },
    { label: 'Ripper', expected: short(e.ripper), actual: short(rip.ripper), pass: rip.ripper === e.ripper },
  );

  // Same rip from the other two transactions.
  for (const kind of ['purchase', 'buyback'] as const) {
    const label = kind === 'purchase' ? 'From Pack tx' : 'From Buyback tx';
    try {
      const r = await getRipResult(fx.signatures[kind]);
      const same = r.memo === rip.memo && r.outcome === rip.outcome && r.cardValueUsd === rip.cardValueUsd && r.card.mint === rip.card.mint;
      checks.push({ label, expected: `${rip.outcome} · ${money(rip.cardValueUsd)}`, actual: `${r.outcome} · ${money(r.cardValueUsd)}`, pass: same });
    } catch (err) {
      const re = toRipError(err);
      checks.push({ label, expected: 'same result', actual: `${re.code}: ${re.message}`, pass: false });
    }
  }

  // Fairness: lock at the purchase slot must reject; lock one slot earlier must accept.
  try {
    await getRipResult(fx.signatures.opened, { afterSlot: rip.slot });
    checks.push({ label: `Lock at slot ${rip.slot}`, expected: 'rejected', actual: 'accepted', pass: false });
  } catch (err) {
    const re = toRipError(err);
    checks.push({ label: `Lock at slot ${rip.slot}`, expected: 'rejected', actual: re.code === 'TOO_EARLY' ? 'rejected' : re.code, pass: re.code === 'TOO_EARLY' });
  }
  try {
    await getRipResult(fx.signatures.opened, { afterSlot: rip.slot - 1 });
    checks.push({ label: `Lock at slot ${rip.slot - 1}`, expected: 'accepted', actual: 'accepted', pass: true });
  } catch (err) {
    checks.push({ label: `Lock at slot ${rip.slot - 1}`, expected: 'accepted', actual: toRipError(err).code, pass: false });
  }

  return { rip, checks, pass: checks.every((c) => c.pass) };
}
