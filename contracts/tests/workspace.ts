import * as anchor from "@coral-xyz/anchor";
import BN from "bn.js";
import { expect } from "chai";
import { PublicKey } from "@solana/web3.js";
import {
  AccountRole,
  address,
  appendTransactionMessageInstruction,
  createTransactionMessage,
  generateKeyPairSigner,
  getAddressCodec,
  getProgramDerivedAddress,
  lamports,
  setTransactionMessageFeePayerSigner,
  signTransactionMessageWithSigners,
} from "@solana/kit";
import type { Address } from "@solana/kit";
import { FailedTransactionMetadata, LiteSVM } from "litesvm";
import fs from "fs";
import path from "path";

type Signer = Awaited<ReturnType<typeof generateKeyPairSigner>>;

const TOKEN_PROGRAM = address("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ATA_PROGRAM = address("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const SYSTEM_PROGRAM = address("11111111111111111111111111111111");
const ONE_SOL = 1_000_000_000n;

describe("workspace", () => {
  const repoRoot = process.cwd();
  const idl = JSON.parse(
    fs.readFileSync(path.resolve(repoRoot, "target/idl/workspace.json"), "utf8")
  ) as anchor.Idl;
  const coder = new anchor.BorshCoder(idl);
  const programAddress = address((idl as any).address);
  const programSoPath = path.resolve(repoRoot, "target/deploy/workspace.so");
  const codec = getAddressCodec();
  const enc = new TextEncoder();

  const u64le = (n: number | bigint) => {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setBigUint64(0, BigInt(n), true);
    return b;
  };

  const w = (a: Address) => ({ address: a, role: AccountRole.WRITABLE });
  const r = (a: Address) => ({ address: a, role: AccountRole.READONLY });
  const ws = (s: Signer) => ({
    address: s.address,
    role: AccountRole.WRITABLE_SIGNER,
    signer: s,
  });
  const rs = (s: Signer) => ({
    address: s.address,
    role: AccountRole.READONLY_SIGNER,
    signer: s,
  });

  async function pda(seeds: Uint8Array[]): Promise<Address> {
    const [a] = await getProgramDerivedAddress({ programAddress, seeds });
    return a;
  }

  async function ataOf(owner: Address, mint: Address): Promise<Address> {
    const [a] = await getProgramDerivedAddress({
      programAddress: ATA_PROGRAM,
      seeds: [codec.encode(owner), codec.encode(TOKEN_PROGRAM), codec.encode(mint)],
    });
    return a;
  }

  async function buildTx(svm: LiteSVM, ix: any, payer: Signer) {
    const msg = appendTransactionMessageInstruction(
      ix,
      setTransactionMessageFeePayerSigner(payer, createTransactionMessage({ version: 0 }))
    );
    const withLifetime = svm.setTransactionMessageLifetimeUsingLatestBlockhash(msg);
    return signTransactionMessageWithSigners(withLifetime, { abortSignal: undefined });
  }

  async function send(svm: LiteSVM, ix: any, payer: Signer) {
    const tx = await buildTx(svm, ix, payer);
    const res = svm.sendTransaction(tx);
    if (res instanceof FailedTransactionMetadata) {
      throw new Error(res.meta().prettyLogs());
    }
    svm.expireBlockhash();
    return res;
  }

  async function expectFailure(svm: LiteSVM, ix: any, payer: Signer, includes: string) {
    const tx = await buildTx(svm, ix, payer);
    const res = svm.simulateTransaction(tx);
    expect(res).to.be.instanceOf(FailedTransactionMetadata);
    const logText = (res as FailedTransactionMetadata).meta().logs().join("\n");
    expect(logText).to.include(includes);
  }

  function fetchAccount(svm: LiteSVM, name: string, addr: Address): any {
    const acc: any = svm.getAccount(addr);
    if (!acc || ("exists" in acc && !acc.exists)) {
      throw new Error(`Missing account ${name} at ${addr}`);
    }
    return coder.accounts.decode(name, Buffer.from(acc.data));
  }

  function tokenBalance(svm: LiteSVM, addr: Address): bigint {
    const acc: any = svm.getAccount(addr);
    if (!acc || ("exists" in acc && !acc.exists)) return 0n;
    const data: Uint8Array = acc.data;
    return new DataView(data.buffer, data.byteOffset, data.byteLength).getBigUint64(64, true);
  }

  function warp(svm: LiteSVM, seconds: number) {
    const clock = svm.getClock();
    clock.unixTimestamp = clock.unixTimestamp + BigInt(seconds);
    svm.setClock(clock);
  }

  async function newEnv() {
    const svm = new LiteSVM()
      .withSysvars()
      .withBuiltins()
      .withTransactionHistory(0n)
      .withLogBytesLimit(256n * 1024n);
    svm.addProgramFromFile(programAddress, programSoPath);

    const clock = svm.getClock();
    clock.unixTimestamp = BigInt(Math.floor(Date.now() / 1000));
    svm.setClock(clock);

    const authority = await generateKeyPairSigner();
    const resolver = await generateKeyPairSigner();
    const ripper = await generateKeyPairSigner();
    const alice = await generateKeyPairSigner();
    const bob = await generateKeyPairSigner();
    for (const s of [authority, resolver, ripper, alice, bob]) {
      svm.airdrop(s.address, lamports(100n * ONE_SOL));
    }

    const configPDA = await pda([enc.encode("config"), codec.encode(authority.address)]);
    const mintPDA = await pda([enc.encode("usdc_mint")]);

    return { svm, authority, resolver, ripper, alice, bob, configPDA, mintPDA };
  }

  type Env = Awaited<ReturnType<typeof newEnv>>;

  async function initConfig(env: Env) {
    const data = coder.instruction.encode("initialize_config", {
      resolver: new PublicKey(env.resolver.address),
    });
    const ix = {
      programAddress,
      accounts: [
        w(env.configPDA),
        w(env.mintPDA),
        ws(env.authority),
        r(TOKEN_PROGRAM),
        r(SYSTEM_PROGRAM),
      ],
      data,
    };
    return send(env.svm, ix, env.authority);
  }

  async function faucet(env: Env, user: Signer) {
    const userAta = await ataOf(user.address, env.mintPDA);
    const ix = {
      programAddress,
      accounts: [
        r(env.configPDA),
        w(env.mintPDA),
        w(userAta),
        ws(user),
        r(TOKEN_PROGRAM),
        r(ATA_PROGRAM),
        r(SYSTEM_PROGRAM),
      ],
      data: coder.instruction.encode("faucet", {}),
    };
    await send(env.svm, ix, user);
    return userAta;
  }

  async function ripAddresses(id: number) {
    const rip = await pda([enc.encode("rip"), u64le(id)]);
    const hit = await pda([enc.encode("market"), codec.encode(rip), new Uint8Array([0])]);
    const chase = await pda([enc.encode("market"), codec.encode(rip), new Uint8Array([1])]);
    const hitVault = await pda([enc.encode("vault"), codec.encode(hit)]);
    const chaseVault = await pda([enc.encode("vault"), codec.encode(chase)]);
    return { rip, hit, chase, hitVault, chaseVault };
  }

  function createRipIx(
    env: Env,
    a: Awaited<ReturnType<typeof ripAddresses>>,
    packName: string,
    packPrice: number,
    chaseThreshold: number
  ) {
    return {
      programAddress,
      accounts: [
        w(env.configPDA),
        r(env.mintPDA),
        w(a.rip),
        w(a.hit),
        w(a.chase),
        w(a.hitVault),
        w(a.chaseVault),
        ws(env.ripper),
        r(TOKEN_PROGRAM),
        r(SYSTEM_PROGRAM),
      ],
      data: coder.instruction.encode("create_rip", {
        pack_name: packName,
        pack_price: new BN(packPrice),
        chase_threshold: new BN(chaseThreshold),
      }),
    };
  }

  async function createRip(env: Env, id = 0, packName = "Pokemon Pack", price = 50, chase = 500) {
    const a = await ripAddresses(id);
    await send(env.svm, createRipIx(env, a, packName, price, chase), env.ripper);
    return a;
  }

  async function betIx(
    env: Env,
    a: Awaited<ReturnType<typeof ripAddresses>>,
    market: Address,
    vault: Address,
    kind: number,
    bettor: Signer,
    side: number,
    amount: number
  ) {
    const bet = await pda([
      enc.encode("bet"),
      codec.encode(market),
      codec.encode(bettor.address),
      new Uint8Array([side]),
    ]);
    const userStats = await pda([enc.encode("user"), codec.encode(bettor.address)]);
    const bettorAta = await ataOf(bettor.address, env.mintPDA);
    void kind;
    return {
      bet,
      ix: {
        programAddress,
        accounts: [
          w(env.configPDA),
          r(a.rip),
          w(market),
          w(bet),
          w(userStats),
          w(bettorAta),
          w(vault),
          ws(bettor),
          r(TOKEN_PROGRAM),
          r(SYSTEM_PROGRAM),
        ],
        data: coder.instruction.encode("place_bet", { side, amount: new BN(amount) }),
      },
    };
  }

  const lockIx = (a: { rip: Address }, ripper: Signer) => ({
    programAddress,
    accounts: [w(a.rip), rs(ripper)],
    data: coder.instruction.encode("lock_rip", {}),
  });

  const resolveIx = (
    a: { rip: Address; hit: Address; chase: Address },
    resolver: Signer,
    pulledValue: number
  ) => ({
    programAddress,
    accounts: [w(a.rip), w(a.hit), w(a.chase), rs(resolver)],
    data: coder.instruction.encode("resolve_rip", {
      pulled_value: new BN(pulledValue),
      rip_signature: Array.from({ length: 64 }, (_, i) => i),
    }),
  });

  async function claimIx(
    env: Env,
    a: { rip: Address },
    market: Address,
    vault: Address,
    user: Signer,
    side: number
  ) {
    const bet = await pda([
      enc.encode("bet"),
      codec.encode(market),
      codec.encode(user.address),
      new Uint8Array([side]),
    ]);
    const userAta = await ataOf(user.address, env.mintPDA);
    return {
      programAddress,
      accounts: [
        r(a.rip),
        r(market),
        w(bet),
        w(vault),
        r(env.mintPDA),
        w(userAta),
        ws(user),
        r(TOKEN_PROGRAM),
        r(ATA_PROGRAM),
        r(SYSTEM_PROGRAM),
      ],
      data: coder.instruction.encode("claim", {}),
    };
  }

  before(() => {
    if (!fs.existsSync(programSoPath)) {
      throw new Error(`Missing program binary at ${programSoPath}. Run \`anchor build\` first.`);
    }
  });

  describe("initialize_config", () => {
    it("creates config and the usdc mint", async () => {
      const env = await newEnv();
      await initConfig(env);

      const config = fetchAccount(env.svm, "Config", env.configPDA);
      expect(config.is_active).to.equal(true);
      expect(config.is_paused).to.equal(false);
      expect(Number(config.version)).to.equal(1);
      expect(new PublicKey(config.authority).toBase58()).to.equal(env.authority.address);
      expect(new PublicKey(config.resolver).toBase58()).to.equal(env.resolver.address);
      expect(new PublicKey(config.usdc_mint).toBase58()).to.equal(env.mintPDA);
      expect(new BN(config.rip_count).toNumber()).to.equal(0);
      expect(env.svm.getAccount(env.mintPDA)).to.not.equal(null);
    });

    it("cannot be initialized twice", async () => {
      const env = await newEnv();
      await initConfig(env);
      env.svm.expireBlockhash();
      const ix = {
        programAddress,
        accounts: [
          w(env.configPDA),
          w(env.mintPDA),
          ws(env.authority),
          r(TOKEN_PROGRAM),
          r(SYSTEM_PROGRAM),
        ],
        data: coder.instruction.encode("initialize_config", {
          resolver: new PublicKey(env.resolver.address),
        }),
      };
      await expectFailure(env.svm, ix, env.authority, "already in use");
    });
  });

  describe("set_resolver", () => {
    it("lets the authority rotate the resolver", async () => {
      const env = await newEnv();
      await initConfig(env);
      const ix = {
        programAddress,
        accounts: [w(env.configPDA), rs(env.authority)],
        data: coder.instruction.encode("set_resolver", {
          new_resolver: new PublicKey(env.alice.address),
        }),
      };
      await send(env.svm, ix, env.authority);
      const config = fetchAccount(env.svm, "Config", env.configPDA);
      expect(new PublicKey(config.resolver).toBase58()).to.equal(env.alice.address);
    });

    it("rejects a non-authority signer", async () => {
      const env = await newEnv();
      await initConfig(env);
      const ix = {
        programAddress,
        accounts: [w(env.configPDA), rs(env.alice)],
        data: coder.instruction.encode("set_resolver", {
          new_resolver: new PublicKey(env.alice.address),
        }),
      };
      await expectFailure(env.svm, ix, env.alice, "ConstraintSeeds");
    });
  });

  describe("faucet", () => {
    it("mints test USDC to the caller", async () => {
      const env = await newEnv();
      await initConfig(env);
      const ata = await faucet(env, env.alice);
      expect(tokenBalance(env.svm, ata)).to.equal(100_000_000n);
    });
  });

  describe("create_rip", () => {
    it("creates a rip with two markets", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await createRip(env);

      const rip = fetchAccount(env.svm, "Rip", a.rip);
      expect(rip.pack_name).to.equal("Pokemon Pack");
      expect(new BN(rip.pack_price).toNumber()).to.equal(50);
      expect(new PublicKey(rip.ripper).toBase58()).to.equal(env.ripper.address);
      expect(new PublicKey(rip.hit_brick_market).toBase58()).to.equal(a.hit);
      expect(new PublicKey(rip.chase_market).toBase58()).to.equal(a.chase);
      expect(new PublicKey(rip.resolver).toBase58()).to.equal(env.resolver.address);

      const config = fetchAccount(env.svm, "Config", env.configPDA);
      expect(new BN(config.rip_count).toNumber()).to.equal(1);

      const hit = fetchAccount(env.svm, "Market", a.hit);
      expect(new BN(hit.total_a).toNumber()).to.equal(0);
    });

    it("assigns sequential ids", async () => {
      const env = await newEnv();
      await initConfig(env);
      await createRip(env, 0);
      await createRip(env, 1, "Second Pack");
      const config = fetchAccount(env.svm, "Config", env.configPDA);
      expect(new BN(config.rip_count).toNumber()).to.equal(2);
    });

    it("rejects names that are too long", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await ripAddresses(0);
      await expectFailure(
        env.svm,
        createRipIx(env, a, "x".repeat(33), 50, 500),
        env.ripper,
        "NameTooLong"
      );
    });

    it("rejects a chase threshold below the pack price", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await ripAddresses(0);
      await expectFailure(
        env.svm,
        createRipIx(env, a, "Pack", 100, 50),
        env.ripper,
        "InvalidThreshold"
      );
    });
  });

  describe("place_bet", () => {
    it("moves funds into the vault and updates totals", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await createRip(env);
      const aliceAta = await faucet(env, env.alice);

      const { ix, bet } = await betIx(env, a, a.hit, a.hitVault, 0, env.alice, 0, 10_000_000);
      await send(env.svm, ix, env.alice);

      expect(tokenBalance(env.svm, aliceAta)).to.equal(90_000_000n);
      expect(tokenBalance(env.svm, a.hitVault)).to.equal(10_000_000n);
      const market = fetchAccount(env.svm, "Market", a.hit);
      expect(new BN(market.total_a).toNumber()).to.equal(10_000_000);
      const betAcc = fetchAccount(env.svm, "Bet", bet);
      expect(new BN(betAcc.amount).toNumber()).to.equal(10_000_000);
      expect(betAcc.claimed).to.equal(false);

      const config = fetchAccount(env.svm, "Config", env.configPDA);
      expect(new BN(config.bet_count).toNumber()).to.equal(1);
      expect(new BN(config.volume).toNumber()).to.equal(10_000_000);
      expect(new BN(config.unique_bettors).toNumber()).to.equal(1);
    });

    it("accumulates repeated bets on the same side", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await createRip(env);
      await faucet(env, env.alice);

      const first = await betIx(env, a, a.hit, a.hitVault, 0, env.alice, 1, 5_000_000);
      await send(env.svm, first.ix, env.alice);
      const second = await betIx(env, a, a.hit, a.hitVault, 0, env.alice, 1, 7_000_000);
      await send(env.svm, second.ix, env.alice);

      const betAcc = fetchAccount(env.svm, "Bet", first.bet);
      expect(new BN(betAcc.amount).toNumber()).to.equal(12_000_000);
      const config = fetchAccount(env.svm, "Config", env.configPDA);
      expect(new BN(config.unique_bettors).toNumber()).to.equal(1);
      expect(new BN(config.bet_count).toNumber()).to.equal(2);
    });

    it("rejects an invalid side", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await createRip(env);
      await faucet(env, env.alice);
      const { ix } = await betIx(env, a, a.hit, a.hitVault, 0, env.alice, 2, 1_000_000);
      await expectFailure(env.svm, ix, env.alice, "InvalidSide");
    });

    it("rejects a zero amount", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await createRip(env);
      await faucet(env, env.alice);
      const { ix } = await betIx(env, a, a.hit, a.hitVault, 0, env.alice, 0, 0);
      await expectFailure(env.svm, ix, env.alice, "InvalidAmount");
    });

    it("rejects bets after the rip is locked", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await createRip(env);
      await faucet(env, env.alice);
      await send(env.svm, lockIx(a, env.ripper), env.ripper);
      const { ix } = await betIx(env, a, a.hit, a.hitVault, 0, env.alice, 0, 1_000_000);
      await expectFailure(env.svm, ix, env.alice, "RipNotOpen");
    });
  });

  describe("lock_rip", () => {
    it("locks the rip for the ripper", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await createRip(env);
      await send(env.svm, lockIx(a, env.ripper), env.ripper);
      const rip = fetchAccount(env.svm, "Rip", a.rip);
      expect(rip.status).to.have.property("Locked");
    });

    it("rejects a signer that is not the ripper", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await createRip(env);
      await expectFailure(env.svm, lockIx(a, env.alice), env.alice, "NotRipper");
    });
  });

  describe("resolve_rip", () => {
    it("resolves outcomes from the pulled value", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await createRip(env, 0, "Pack", 50, 500);
      await send(env.svm, lockIx(a, env.ripper), env.ripper);
      await send(env.svm, resolveIx(a, env.resolver, 100), env.resolver);

      const rip = fetchAccount(env.svm, "Rip", a.rip);
      expect(rip.status).to.have.property("Resolved");
      expect(new BN(rip.pulled_value).toNumber()).to.equal(100);
      const hit = fetchAccount(env.svm, "Market", a.hit);
      const chase = fetchAccount(env.svm, "Market", a.chase);
      expect(hit.outcome).to.have.property("A");
      expect(chase.outcome).to.have.property("B");
    });

    it("rejects a signer that is not the resolver", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await createRip(env);
      await send(env.svm, lockIx(a, env.ripper), env.ripper);
      await expectFailure(env.svm, resolveIx(a, env.alice, 100), env.alice, "NotResolver");
    });

    it("rejects resolving an open rip", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await createRip(env);
      await expectFailure(env.svm, resolveIx(a, env.resolver, 100), env.resolver, "RipNotLocked");
    });
  });

  describe("claim", () => {
    it("pays winners the pro-rata pool and losers nothing", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await createRip(env, 0, "Pack", 50, 500);
      const aliceAta = await faucet(env, env.alice);
      const bobAta = await faucet(env, env.bob);

      const aliceBet = await betIx(env, a, a.hit, a.hitVault, 0, env.alice, 0, 10_000_000);
      await send(env.svm, aliceBet.ix, env.alice);
      const bobBet = await betIx(env, a, a.hit, a.hitVault, 0, env.bob, 1, 30_000_000);
      await send(env.svm, bobBet.ix, env.bob);

      await send(env.svm, lockIx(a, env.ripper), env.ripper);
      await send(env.svm, resolveIx(a, env.resolver, 100), env.resolver);

      await send(
        env.svm,
        await claimIx(env, a, a.hit, a.hitVault, env.alice, 0),
        env.alice
      );
      expect(tokenBalance(env.svm, aliceAta)).to.equal(130_000_000n);

      await send(env.svm, await claimIx(env, a, a.hit, a.hitVault, env.bob, 1), env.bob);
      expect(tokenBalance(env.svm, bobAta)).to.equal(70_000_000n);

      const betAcc = fetchAccount(env.svm, "Bet", aliceBet.bet);
      expect(betAcc.claimed).to.equal(true);
    });

    it("rejects a double claim", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await createRip(env);
      await faucet(env, env.alice);
      await faucet(env, env.bob);
      const aliceBet = await betIx(env, a, a.hit, a.hitVault, 0, env.alice, 0, 10_000_000);
      await send(env.svm, aliceBet.ix, env.alice);
      const bobBet = await betIx(env, a, a.hit, a.hitVault, 0, env.bob, 1, 10_000_000);
      await send(env.svm, bobBet.ix, env.bob);
      await send(env.svm, lockIx(a, env.ripper), env.ripper);
      await send(env.svm, resolveIx(a, env.resolver, 100), env.resolver);

      await send(env.svm, await claimIx(env, a, a.hit, a.hitVault, env.alice, 0), env.alice);
      await expectFailure(
        env.svm,
        await claimIx(env, a, a.hit, a.hitVault, env.alice, 0),
        env.alice,
        "AlreadyClaimed"
      );
    });

    it("rejects claims before resolution", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await createRip(env);
      await faucet(env, env.alice);
      const aliceBet = await betIx(env, a, a.hit, a.hitVault, 0, env.alice, 0, 10_000_000);
      await send(env.svm, aliceBet.ix, env.alice);
      await expectFailure(
        env.svm,
        await claimIx(env, a, a.hit, a.hitVault, env.alice, 0),
        env.alice,
        "NotResolved"
      );
    });
  });

  describe("trigger_refund", () => {
    const refundIx = (a: { rip: Address }, caller: Signer) => ({
      programAddress,
      accounts: [w(a.rip), rs(caller)],
      data: coder.instruction.encode("trigger_refund", {}),
    });

    it("rejects a refund before the timeout", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await createRip(env);
      await send(env.svm, lockIx(a, env.ripper), env.ripper);
      await expectFailure(env.svm, refundIx(a, env.alice), env.alice, "TimeoutNotReached");
    });

    it("refunds stakes after the timeout", async () => {
      const env = await newEnv();
      await initConfig(env);
      const a = await createRip(env);
      const aliceAta = await faucet(env, env.alice);
      const bobAta = await faucet(env, env.bob);

      const aliceBet = await betIx(env, a, a.hit, a.hitVault, 0, env.alice, 0, 10_000_000);
      await send(env.svm, aliceBet.ix, env.alice);
      const bobBet = await betIx(env, a, a.hit, a.hitVault, 0, env.bob, 1, 20_000_000);
      await send(env.svm, bobBet.ix, env.bob);

      await send(env.svm, lockIx(a, env.ripper), env.ripper);
      warp(env.svm, 901);
      await send(env.svm, refundIx(a, env.alice), env.alice);

      const rip = fetchAccount(env.svm, "Rip", a.rip);
      expect(rip.refund_mode).to.equal(true);

      await send(env.svm, await claimIx(env, a, a.hit, a.hitVault, env.alice, 0), env.alice);
      await send(env.svm, await claimIx(env, a, a.hit, a.hitVault, env.bob, 1), env.bob);
      expect(tokenBalance(env.svm, aliceAta)).to.equal(100_000_000n);
      expect(tokenBalance(env.svm, bobAta)).to.equal(100_000_000n);
    });
  });
});
