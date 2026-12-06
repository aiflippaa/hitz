/**
 * Collector Crypt Gacha API client (read endpoints only, no key needed).
 * Docs: https://docs.collectorcrypt.com/gacha/api
 *
 * The API is for speed and metadata. Anything that decides money (pack price, pulled card, value)
 * is cross-checked against mainnet transactions by the resolver, and chain wins on a disagreement.
 *
 * Memo format is "<slug>-<uuid>". The slug is the partner / API-key slug ("cc" = Collector Crypt's own
 * site, "comic" = a partner site). It is NOT the pack type; the pack type comes from /api/pack/status.
 */
import { accentPokemon } from './format';

export const CC_API = 'https://gacha.collectorcrypt.com';

const USDC = 1e6;

/** A pack the API currently sells (one row of GET /api/machines). */
export interface Machine {
  /** The packType, e.g. "pokemon_50". Stored onchain as the rip's pack_name. */
  code: string;
  name: string;
  shortName: string;
  category: string;
  /** USD. */
  price: number;
  /** Units left across all rarity tiers (0 = sold out). Undefined when the API did not report stock. */
  stock?: number;
  /** Absolute URLs. */
  thumb?: string;
  image?: string;
  imageNobg?: string;
  order: number;
}

interface RawMachine {
  code?: string;
  name?: string;
  shortName?: string;
  mobile_name?: string;
  menuCategory?: string;
  menuOrder?: number;
  price?: number | string;
  image?: string | null;
  thumbnailUrl?: string | null;
  imageNobg?: string | null;
  public?: boolean;
  stock?: Record<string, number>;
}

const absoluteOn = (base: string, u?: string | null) => (u ? (/^https?:\/\//i.test(u) ? u : `${base}${u.startsWith('/') ? '' : '/'}${u}`) : undefined);

async function getJson<T>(path: string, timeoutMs = 8000, base = CC_API): Promise<T> {
  const res = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`Collector Crypt API ${base}${path.split('?')[0]} returned ${res.status}`);
  return (await res.json()) as T;
}

/** GET /api/machines: the live pack list. Pass the dev base URL for the Test mode (dev-gacha) list. */
export async function fetchMachines(base = CC_API): Promise<Machine[]> {
  const absolute = (u?: string | null) => absoluteOn(base, u);
  const body = await getJson<{ machines?: RawMachine[] } | RawMachine[]>('/api/machines', 8000, base);
  const list = Array.isArray(body) ? body : (body.machines ?? []);
  return list
    .filter((m): m is RawMachine & { code: string } => !!m.code && m.public !== false && Number(m.price) > 0)
    .map((m) => ({
      code: m.code,
      // The full `name` is what the UI shows everywhere. shortName is kept only as raw API data, never displayed.
      name: accentPokemon(m.name?.trim() || m.shortName?.trim() || m.code),
      shortName: m.shortName?.trim() || m.name?.trim() || m.code,
      category: accentPokemon(m.menuCategory?.trim() || 'Other'),
      price: Number(m.price),
      stock: m.stock ? Object.values(m.stock).reduce((s, n) => s + (Number(n) || 0), 0) : undefined,
      thumb: absolute(m.thumbnailUrl),
      image: absolute(m.image),
      imageNobg: absolute(m.imageNobg),
      order: Number(m.menuOrder ?? 999),
    }))
    .sort((a, b) => a.order - b.order || a.price - b.price);
}

export interface PackStatus {
  memo: string | null;
  pack: { wallet?: string; transaction_signature: string | null; pack_type?: string | null; status?: string | null } | null;
  send: { nft_address: string | null; transaction_signature: string | null; insured_value?: number | null } | null;
  buyback: { refund_amount: string | null; transaction_signature: string | null; status: string | null; webhook_confirmed?: boolean }[];
}

/** GET /api/pack/status by memo or by any rip signature. */
export function fetchPackStatus(q: { memo?: string; signature?: string }): Promise<PackStatus> {
  const qs = q.memo ? `memo=${encodeURIComponent(q.memo)}` : `signature=${encodeURIComponent(q.signature ?? '')}`;
  return getJson<PackStatus>(`/api/pack/status?${qs}`);
}

export interface Winner {
  winner: string;
  nft_address: string;
  insuredValue?: number | null;
  created_at?: string;
  memo_slug?: string;
  pack_type?: string;
  prize_tier?: number;
  nft?: {
    content?: {
      metadata?: { name?: string; description?: string; attributes?: { trait_type?: string; value?: unknown }[] };
      files?: { cc_cdn?: string; cdn_uri?: string; uri?: string }[];
    };
  };
}

/** GET /api/getAllWinners?wallet=. Rows carry no memo, so callers match on nft_address from pack/status. */
export async function fetchWinners(wallet: string): Promise<Winner[]> {
  const body = await getJson<{ data?: Winner[] }>(`/api/getAllWinners?wallet=${encodeURIComponent(wallet)}`, 12000);
  return body.data ?? [];
}

/** Card face: files[0] (files[1] is the card back). cc_cdn, then cdn_uri, then uri. */
export function winnerImage(w: Winner): string | undefined {
  const f = w.nft?.content?.files?.[0];
  return f?.cc_cdn || f?.cdn_uri || f?.uri || undefined;
}

export interface WinnerCard {
  name: string;
  image?: string;
  grade?: string;
  cert?: string;
  insuredValue?: number;
}

/** Name and grade/attributes from content.metadata. */
export function winnerCard(w: Winner): WinnerCard {
  const attrs: Record<string, string> = {};
  for (const a of w.nft?.content?.metadata?.attributes ?? []) if (a.trait_type) attrs[String(a.trait_type)] = String(a.value ?? '');
  const find = (re: RegExp) => Object.entries(attrs).find(([k]) => re.test(k))?.[1];
  const name = w.nft?.content?.metadata?.name?.trim() || w.nft_address;
  const company = find(/grading company|grader|^company$/i);
  const gradeNum = find(/^(the )?grade$/i);
  const fromName = /\b(PSA|BGS|CGC|SGC|CBCS|TAG|Beckett)\s*([\d.]+)/i.exec(name);
  const grade = company && gradeNum ? `${company} ${gradeNum}` : fromName ? `${fromName[1].toUpperCase()} ${fromName[2]}` : gradeNum;
  return { name, image: winnerImage(w), grade, cert: find(/cert/i) ?? find(/serial/i), insuredValue: w.insuredValue ?? undefined };
}

/** Wins for a wallet, matched to one rip by the card mint (the memo is not on the row). */
export async function findWinnerByMint(wallet: string, mint: string): Promise<Winner | null> {
  return (await fetchWinners(wallet)).find((w) => w.nft_address === mint) ?? null;
}

/** GET /api/buyback/check?memo= (6 decimals as a string). Null until the buyback exists. */
export async function fetchBuybackCheck(memo: string): Promise<{ usd: number; signature?: string; nft?: string } | null> {
  const j = await getJson<{ exists?: boolean; buybackAmount?: string | number; transactionSignature?: string; nft?: string }>(
    `/api/buyback/check?memo=${encodeURIComponent(memo)}`,
  );
  if (!j.exists || j.buybackAmount == null) return null;
  return { usd: Number(j.buybackAmount) / USDC, signature: j.transactionSignature, nft: j.nft };
}

/** GET /api/buyback/available?nft= (6 decimals). Null once the card is already bought back or the window closed. */
export async function fetchBuybackAvailable(nft: string): Promise<number | null> {
  const j = await getJson<{ available?: boolean; amount?: number | string }>(`/api/buyback/available?nft=${encodeURIComponent(nft)}`);
  return j.available && j.amount != null ? Number(j.amount) / USDC : null;
}
