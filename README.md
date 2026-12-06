<p align="center"><img src="docs/logo.png" alt="HITZ" width="420"></p>

<h3 align="center">Did he hit? Bet it.</h3>
<p align="center">Live prediction markets on trading-card pack rips, on Solana.</p>
<p align="center"><a href="https://hitz.rip"><b>hitz.rip</b></a> · Solana devnet · test USDC only</p>

---

## What it is

Pack ripping is one of the most social things on Solana. Thousands of graded-card packs are opened onchain every week, often live on stream, and everyone watching can only watch.

HITZ turns every rip into a live prediction market. A ripper picks a real Collector Crypt pack and goes live. Viewers call **HIT** (the pulled card is worth more than the pack) or **BRICK** (it isn't), plus **CHASE** (the card is worth 10x the pack). Betting locks onchain before the pack is bought, the pack rips automatically inside HITZ, and the real pull settles the market.

Built for the Solana Foundation **Perps & Prediction Markets** hackathon, Dec 1–8, 2026.

| Watch | |
|---|---|
| Pitch video | [YouTube](https://youtu.be/buQ4r2Wj2Js) |
| Technical walkthrough | [YouTube](https://youtu.be/4vezz0zkWdQ) |
| Full product demo | [YouTube](https://youtu.be/WAX9aC9u1Cc) |

<p align="center">
<img src="docs/screen-live.png" width="200"> <img src="docs/screen-call.png" width="200"> <img src="docs/screen-settle.png" width="200"> <img src="docs/screen-win.png" width="200">
</p>

## How a market works

1. **Go live.** Pick a real Collector Crypt pack, a timer from 1 minute to 24 hours (presets or custom) and, optionally, a stream link. With auto-rip on, that's one free signed message.
2. **Call it.** Viewers bet test USDC on HIT vs BRICK and on CHASE. Pools are shared (parimutuel). Estimated payouts move live until lock.
3. **Lock.** At 0:00, betting locks onchain, before the pack is bought.
4. **Rip.** The pack is bought and opened inside HITZ through Collector Crypt's official Gacha API.
5. **Settle.** The resolver reads the pulled card and its buyback value and settles both markets onchain. Winners claim in one tap. One-sided or expired markets refund automatically.

## Fairness

- **Lock-time rule.** A rip only counts if its pack purchase lands *after* the onchain lock (by block time). Same second refunds.
- **Auto-rip.** A server-held devnet wallet is the ripper for auto-rip markets. It locks, rips and settles on schedule, even if nobody is online, so no one can back out of a market that looks bad.
- **Chain Proof.** Every market lists the lock tx, purchase tx, memo, card transfer and resolve tx with Solscan links, plus how long after the lock the rip landed.

<p align="center"><img src="docs/screen-proof.png" width="260"></p>

## Features

- Live markets: HIT vs BRICK and CHASE on every rip, with live estimated payouts
- In-app ripping and auto-rip, with timers from 1 minute to 24 hours
- Automatic settlement, win and loss screens, one-tap claim, automatic refunds
- Chain Proof on every market
- **Built for streams:** stream link on any market, a LIVE badge, Watch stream from the market page, and stream tools for the creator (an OBS overlay link with pool, odds, countdown and result in real time, a chat message and a QR code)
- **Social:** usernames by free signed message, profiles with records, stats and badges, followers and following, a leaderboard, and share cards with the real slab image
- **Reactions:** four reactions on every market with live counts, shown on results, share cards and the overlay
- **Pack stats:** each pack's history on HITZ (markets settled, HIT rate, average pull vs pack price, best pull, reactions)
- Sounds for every step, with a mute toggle
- Works on iPhone, Android and desktop with Solflare

<p align="center"><img src="docs/screen-stream.png" width="220"> <img src="docs/screen-share.png" width="220"></p>

## Architecture

<p align="center"><img src="docs/architecture.png" width="760"></p>

| Part | What it does |
|---|---|
| **Anchor program** (Solana devnet) | Markets, shared pools, bets, lock, settle, claim and refund. Program ID: [`Bg9ft6e39EqEZ8xz1fizuUZx8tFdm7UDtrTKc7YDUVGa`](https://solscan.io/account/Bg9ft6e39EqEZ8xz1fizuUZx8tFdm7UDtrTKc7YDUVGa?cluster=devnet) |
| **Web app** | React + Vite + Tailwind front end, Solana wallet adapter. Wallet connection through Solflare on desktop, Android and iPhone |
| **Resolver** (`hitz-resolver`) | Reads the pulled card and its buyback value from Collector Crypt and settles markets onchain |
| **Indexer** (`hitz-indexer`) | Turns program events into profiles, stats, leaderboard and pack stats |
| **Timer + auto-ripper** (`hitz-timer`, `hitz-autorip`) | Locks markets at 0:00 and buys and opens the pack through the Gacha API, for any timer from 1 minute to 24 hours |
| **Social + streams** (`hitz-profile`, `hitz-react`, `hitz-stream`, `hitz-packstats`) | Usernames, follows, reactions, stream links and pack stats |
| **Share previews** (`hitz-og`, `hitz-img`, Netlify functions) | Per-market link previews and share images |
| **Database** (Supabase) | Usernames, follows, reactions, stream links, cached stats |

**Collector Crypt Gacha API flow:** `generatePack` → sign → `submitTransaction` → `openPack`, then `pack/status` and `buyback/check` by memo. The memo ties the purchase, the card and its buyback value together.

## About this code

This repo is a cleaned public copy of the HITZ source: every key and wallet file was removed and replaced with environment variables. It matches what runs on [hitz.rip](https://hitz.rip) as of Dec 5, 2026.

## Run it locally

```bash
git clone https://github.com/aiflippaa/hitz.git
cd hitz
cp .env.example .env    # fill in your own values
npm install
npm run dev
```

You'll need a Solana devnet RPC URL, a Supabase project, and a Solflare wallet set to Devnet. See `.env.example` for every variable. Server-side secrets (the auto-ripper wallet, service keys) belong in your Supabase function secrets, never in the front end or in git.

## Built during the hackathon

Everything here was built Dec 1–8, 2026: the markets program, resolver, indexer, auto-ripper, in-app ripping and the full app. The rip-parsing approach is adapted from my earlier pack tracker, PullPal.

## Challenges

- **Devnet bets, mainnet rips.** Slots on different clusters can't be compared, so fairness uses the lock-time rule, and ripping moved in-app on Collector Crypt's dev environment.
- **SIMD-0500.** Mid-build, devnet stopped accepting upgrades to programs built with the older sBPF toolchain. The program is frozen; every feature since ships in the app and edge functions.

## Roadmap

Audit · sBPF v3 build for mainnet · Collector Crypt partner key · AMM pricing for multi-day markets · more pack platforms · revenue share for rippers · Solflare Blinks to bet from X.

## Stack

Anchor · Solana devnet · React · Supabase (Postgres + edge functions) · Collector Crypt Gacha API · Helius RPC · SNS · Solflare

---

Devnet test funds only, not real money. Pack and card data from Collector Crypt; HITZ is not affiliated with Collector Crypt. Built by [@AiFlippa](https://x.com/AiFlippa).
