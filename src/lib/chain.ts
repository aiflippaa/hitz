/**
 * HITZ program client (devnet). PDAs, account reads, event parsing and instruction builders.
 * Every market action is an instruction on the deployed program, signed in Solflare.
 */
import { AnchorProvider, BN, BorshCoder, EventParser, Program, type Wallet } from '@coral-xyz/anchor';
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from '@solana/web3.js';
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import idl from '@/idl/workspaceIDL.json';
import type { Workspace } from '@/idl/workspace';
import { CONFIG_PDA, PROGRAM_ID, USDC_DECIMALS, USDC_MINT } from './config';
import type { MarketKind, Side } from './types';

export const programId = new PublicKey(PROGRAM_ID);
export const configPda = new PublicKey(CONFIG_PDA);
export const usdcMint = new PublicKey(USDC_MINT);

const UNIT = 10 ** USDC_DECIMALS;
export const toBase = (usdc: number) => new BN(Math.round(usdc * UNIT));
export const fromBase = (v: BN | bigint | number | string) => Number(v.toString()) / UNIT;

// ───────── PDAs ─────────
const u64le = (n: number | BN) => new BN(n).toArrayLike(Buffer, 'le', 8);
export const ripPda = (id: number | BN) => PublicKey.findProgramAddressSync([Buffer.from('rip'), u64le(id)], programId)[0];
export const marketPda = (rip: PublicKey, kind: 0 | 1) => PublicKey.findProgramAddressSync([Buffer.from('market'), rip.toBuffer(), Buffer.from([kind])], programId)[0];
export const vaultPda = (market: PublicKey) => PublicKey.findProgramAddressSync([Buffer.from('vault'), market.toBuffer()], programId)[0];
export const betPda = (market: PublicKey, user: PublicKey, side: 0 | 1) =>
  PublicKey.findProgramAddressSync([Buffer.from('bet'), market.toBuffer(), user.toBuffer(), Buffer.from([side])], programId)[0];
export const userStatsPda = (user: PublicKey) => PublicKey.findProgramAddressSync([Buffer.from('user'), user.toBuffer()], programId)[0];
export const ataOf = (owner: PublicKey) => getAssociatedTokenAddressSync(usdcMint, owner);

/** Market kind/side ↔ HITZ sides. HitBrick: A=HIT, B=BRICK. Chase: A=YES, B=NO. */
export const sideIndex = (side: Side): 0 | 1 => (side === 'HIT' || side === 'YES' ? 0 : 1);
export const sideOf = (kind: MarketKind, idx: number): Side => (kind === 'HIT_BRICK' ? (idx === 0 ? 'HIT' : 'BRICK') : idx === 0 ? 'YES' : 'NO');
export const kindIndex = (kind: MarketKind): 0 | 1 => (kind === 'HIT_BRICK' ? 0 : 1);

// ───────── Program ─────────
const readOnlyWallet: Wallet = {
  publicKey: Keypair.generate().publicKey,
  payer: Keypair.generate(),
  signTransaction: async (tx) => tx,
  signAllTransactions: async (txs) => txs,
} as Wallet;

const programs = new WeakMap<Connection, Program<Workspace>>();
export function getProgram(connection: Connection): Program<Workspace> {
  const hit = programs.get(connection);
  if (hit) return hit;
  const provider = new AnchorProvider(connection, readOnlyWallet, { commitment: 'confirmed' });
  const p = new Program<Workspace>(idl as Workspace, provider);
  programs.set(connection, p);
  return p;
}

const coder = new BorshCoder(idl as Workspace);
export const eventParser = new EventParser(programId, coder);

// ───────── Decoded accounts ─────────
export interface RipAccount {
  address: string;
  id: number;
  ripper: string;
  packName: string;
  packPrice: number;
  chaseThreshold: number;
  status: 'Open' | 'Locked' | 'Resolved';
  createdAt: number;
  lockSlot: number;
  lockedAt: number;
  pulledValue: number;
  ripSignature: Uint8Array;
  refundMode: boolean;
  hitBrickMarket: string;
  chaseMarket: string;
}
export interface MarketAccount {
  address: string;
  rip: string;
  kind: MarketKind;
  totalA: number;
  totalB: number;
}
export interface BetAccount {
  address: string;
  user: string;
  market: string;
  side: number;
  amount: number;
  claimed: boolean;
}
export interface ConfigAccount {
  resolver: string;
  ripCount: number;
  betCount: number;
  volume: number;
  uniqueBettors: number;
}

const enumKey = (v: Record<string, unknown>) => Object.keys(v)[0];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* eslint-disable @typescript-eslint/no-explicit-any */
function decodeRip(address: PublicKey, a: any): RipAccount {
  return {
    address: address.toBase58(),
    id: Number(a.id.toString()),
    ripper: a.ripper.toBase58(),
    packName: a.packName,
    packPrice: fromBase(a.packPrice),
    chaseThreshold: fromBase(a.chaseThreshold),
    status: cap(enumKey(a.status)) as RipAccount['status'],
    createdAt: Number(a.createdAt.toString()) * 1000,
    lockSlot: Number(a.lockSlot.toString()),
    lockedAt: Number(a.lockedAt.toString()) * 1000,
    pulledValue: fromBase(a.pulledValue),
    ripSignature: Uint8Array.from(a.ripSignature as number[]),
    refundMode: !!a.refundMode,
    hitBrickMarket: a.hitBrickMarket.toBase58(),
    chaseMarket: a.chaseMarket.toBase58(),
  };
}
function decodeMarket(address: PublicKey, a: any): MarketAccount {
  return {
    address: address.toBase58(),
    rip: a.rip.toBase58(),
    kind: enumKey(a.kind) === 'hitBrick' ? 'HIT_BRICK' : 'CHASE',
    totalA: fromBase(a.totalA),
    totalB: fromBase(a.totalB),
  };
}
function decodeBet(address: PublicKey, a: any): BetAccount {
  return { address: address.toBase58(), user: a.user.toBase58(), market: a.market.toBase58(), side: a.side, amount: fromBase(a.amount), claimed: !!a.claimed };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface ChainSnapshot {
  rips: RipAccount[];
  markets: Map<string, MarketAccount>;
  bets: BetAccount[];
  config: ConfigAccount | null;
}

/** Every rip, market and bet account plus the config, in four RPC calls. */
export async function fetchSnapshot(connection: Connection): Promise<ChainSnapshot> {
  const p = getProgram(connection);
  const [rips, markets, bets, config] = await Promise.all([
    p.account.rip.all(),
    p.account.market.all(),
    p.account.bet.all(),
    p.account.config.fetchNullable(configPda),
  ]);
  return {
    rips: rips.map((r) => decodeRip(r.publicKey, r.account)),
    markets: new Map(markets.map((m) => [m.publicKey.toBase58(), decodeMarket(m.publicKey, m.account)])),
    bets: bets.map((b) => decodeBet(b.publicKey, b.account)),
    config: config
      ? {
          resolver: config.resolver.toBase58(),
          ripCount: Number(config.ripCount.toString()),
          betCount: Number(config.betCount.toString()),
          volume: fromBase(config.volume),
          uniqueBettors: Number(config.uniqueBettors.toString()),
        }
      : null,
  };
}

export async function fetchUsdcBalance(connection: Connection, owner: PublicKey): Promise<number> {
  try {
    const bal = await connection.getTokenAccountBalance(ataOf(owner), 'confirmed');
    return Number(bal.value.uiAmount ?? 0);
  } catch {
    return 0; // no token account yet
  }
}

// ───────── Instructions ─────────
export async function faucetIx(connection: Connection, user: PublicKey) {
  return getProgram(connection)
    .methods.faucet()
    .accountsStrict({
      config: configPda,
      usdcMint,
      userAta: ataOf(user),
      user,
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export async function createRipIx(connection: Connection, ripper: PublicKey, input: { packName: string; packPrice: number; chaseThreshold: number }) {
  const p = getProgram(connection);
  const cfg = await p.account.config.fetch(configPda);
  const rip = ripPda(cfg.ripCount);
  const hit = marketPda(rip, 0);
  const chase = marketPda(rip, 1);
  const ix = await p.methods
    .createRip(input.packName, toBase(input.packPrice), toBase(input.chaseThreshold))
    .accountsStrict({
      config: configPda,
      usdcMint,
      rip,
      hitBrickMarket: hit,
      chaseMarket: chase,
      hitBrickVault: vaultPda(hit),
      chaseVault: vaultPda(chase),
      ripper,
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
  return { ix, rip: rip.toBase58() };
}

export async function placeBetIxs(connection: Connection, bettor: PublicKey, input: { rip: string; market: string; side: Side; amount: number }): Promise<TransactionInstruction[]> {
  const market = new PublicKey(input.market);
  const side = sideIndex(input.side);
  const ata = ataOf(bettor);
  const ix = await getProgram(connection)
    .methods.placeBet(side, toBase(input.amount))
    .accountsStrict({
      config: configPda,
      rip: new PublicKey(input.rip),
      market,
      bet: betPda(market, bettor, side),
      userStats: userStatsPda(bettor),
      bettorAta: ata,
      vault: vaultPda(market),
      bettor,
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
  return [createAssociatedTokenAccountIdempotentInstruction(bettor, ata, bettor, usdcMint), ix];
}

export async function lockRipIx(connection: Connection, ripper: PublicKey, rip: string) {
  return getProgram(connection).methods.lockRip().accountsStrict({ rip: new PublicKey(rip), ripper }).instruction();
}

export async function claimIx(connection: Connection, user: PublicKey, input: { rip: string; market: string; bet: string }) {
  const market = new PublicKey(input.market);
  return getProgram(connection)
    .methods.claim()
    .accountsStrict({
      rip: new PublicKey(input.rip),
      market,
      bet: new PublicKey(input.bet),
      vault: vaultPda(market),
      usdcMint,
      userAta: ataOf(user),
      user,
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

// ───────── Sending ─────────
export interface TxSigner {
  publicKey: PublicKey;
  signTransaction?: <T extends Transaction>(tx: T) => Promise<T>;
  sendTransaction: (tx: Transaction, connection: Connection) => Promise<string>;
}

/** Small fixed priority fee and a ceiling for the simulation pass. Both are negligible on devnet. */
const PRIORITY_MICRO_LAMPORTS = 1_000;
const SIM_CU_LIMIT = 400_000;
const PLACEHOLDER_BLOCKHASH = '11111111111111111111111111111111';

const budgetIxs = (units: number) => [
  ComputeBudgetProgram.setComputeUnitLimit({ units }),
  ComputeBudgetProgram.setComputeUnitPrice({ microLamports: PRIORITY_MICRO_LAMPORTS }),
];

/**
 * Dry-runs the exact instructions (unsigned, latest blockhash substituted by the RPC) so a bad account, missing
 * funds or a program error surfaces before Solflare is opened, and so its security check has a transaction
 * that is known to simulate cleanly. Returns the compute units the transaction needs.
 */
async function simulateIxs(connection: Connection, payer: PublicKey, ixs: TransactionInstruction[]): Promise<number> {
  const message = new TransactionMessage({ payerKey: payer, recentBlockhash: PLACEHOLDER_BLOCKHASH, instructions: [...budgetIxs(SIM_CU_LIMIT), ...ixs] }).compileToV0Message();
  const { value } = await connection.simulateTransaction(new VersionedTransaction(message), {
    sigVerify: false,
    replaceRecentBlockhash: true,
    commitment: 'confirmed',
  });
  if (value.err) {
    // Logs are included so txErrorMessage can recognise program error names (BettingClosed, etc.).
    throw new Error(`Simulation failed: ${typeof value.err === 'string' ? value.err : JSON.stringify(value.err)} ${(value.logs ?? []).join(' | ')}`);
  }
  return value.unitsConsumed ?? 200_000;
}

/**
 * Simulates the exact transaction that is about to be signed (same blockhash, fee payer and compute budget).
 * Runs immediately before the wallet opens, so Solflare's own simulation sees a transaction we already know passes.
 */
async function simulateFinal(connection: Connection, tx: Transaction): Promise<void> {
  const { value } = await connection.simulateTransaction(new VersionedTransaction(tx.compileMessage()), { sigVerify: false, commitment: 'confirmed' });
  if (value.err) {
    throw new Error(`Simulation failed: ${typeof value.err === 'string' ? value.err : JSON.stringify(value.err)} ${(value.logs ?? []).join(' | ')}`);
  }
}

/**
 * Simulates, then signs in Solflare and submits through our devnet RPC, so the wallet's own network setting
 * doesn't matter. The signed transaction has an explicit fee payer, a compute budget sized from the simulation
 * and a blockhash fetched right before signing. Returns the confirmed signature and slot.
 */
export async function sendIxs(connection: Connection, signer: TxSigner, ixs: TransactionInstruction[]): Promise<{ signature: string; slot: number }> {
  const used = await simulateIxs(connection, signer.publicKey, ixs);
  const units = Math.min(SIM_CU_LIMIT, Math.max(30_000, Math.ceil(used * 1.3) + 5_000));
  // Fetched after the simulation so the blockhash is as fresh as possible when the wallet opens.
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: signer.publicKey, blockhash, lastValidBlockHeight }).add(...budgetIxs(units), ...ixs);
  await simulateFinal(connection, tx);
  let signature: string;
  if (signer.signTransaction) {
    const signed = await signer.signTransaction(tx);
    signature = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: false, preflightCommitment: 'confirmed' });
  } else {
    signature = await signer.sendTransaction(tx, connection);
  }
  const res = await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed');
  if (res.value.err) throw new Error(`Transaction failed: ${JSON.stringify(res.value.err)}`);
  return { signature, slot: res.context.slot };
}

const PROGRAM_ERRORS: Record<string, string> = {
  BettingClosed: 'Betting is closed for this rip.',
  InvalidSide: 'Invalid side.',
  InvalidAmount: 'Enter an amount above zero.',
  NotRipper: 'Only the ripper can do that.',
  NotLocked: 'This rip is not locked yet.',
  NotResolved: 'This rip is not settled yet.',
  AlreadyClaimed: 'Already claimed.',
  NothingToClaim: 'Nothing to claim on this bet.',
  Paused: 'HITZ is paused.',
  Inactive: 'HITZ is not active.',
};

/** Human message for wallet, RPC and program errors. */
export function txErrorMessage(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  if (/reject|denied|cancel|declined|4001/i.test(raw)) return 'Transaction cancelled in Solflare.';
  for (const [code, msg] of Object.entries(PROGRAM_ERRORS)) if (raw.includes(code)) return msg;
  if (/insufficient funds|0x1\b/i.test(raw)) return 'Not enough test USDC or SOL. Use the faucet, and make sure the wallet has a little devnet SOL for fees.';
  if (/Attempt to debit an account but found no record of a prior credit|AccountNotFound/i.test(raw)) return 'This wallet has no devnet SOL for fees. Get some at faucet.solana.com.';
  if (/blockhash/i.test(raw)) return 'The network was slow. Try again.';
  return raw.length > 160 ? `${raw.slice(0, 160)}…` : raw;
}

export const solscanTx = (sig: string, cluster: 'devnet' | 'mainnet') => `https://solscan.io/tx/${sig}${cluster === 'devnet' ? '?cluster=devnet' : ''}`;
export const solscanAccount = (addr: string, cluster: 'devnet' | 'mainnet') => `https://solscan.io/account/${addr}${cluster === 'devnet' ? '?cluster=devnet' : ''}`;
