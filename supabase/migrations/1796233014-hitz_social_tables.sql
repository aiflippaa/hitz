/*
  # HITZ social data

  1. New Tables
    - `settled_rips`: one row per settled market (ripper, pack, pulled card, result, rip signature). Feeds the hit ticker and ripper stats.
    - `bet_results`: one row per settled bet position (wallet, side, stake, payout, profit). Feeds profiles, leaderboard, streaks, badges.
    - `follows`: follower wallet -> ripper wallet.
  2. Security
    - RLS enabled on all tables.
    - Public read (these are public leaderboard facts), shape-checked inserts.
    - No update/delete policies: rows are append-only from the client.
  3. Note
    - Wallet app, no Supabase auth: inserts cannot prove wallet ownership. Server-side verification against the onchain program is the planned hardening.
*/

CREATE TABLE IF NOT EXISTS settled_rips (
  session_id text PRIMARY KEY,
  ripper text NOT NULL,
  pack_label text NOT NULL,
  pack_price numeric NOT NULL,
  cert_id text NOT NULL DEFAULT '',
  card_name text NOT NULL,
  card_image text,
  card_value numeric NOT NULL,
  hit boolean NOT NULL,
  chase boolean NOT NULL,
  rip_sig text NOT NULL,
  settled_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bet_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet text NOT NULL,
  session_id text NOT NULL,
  side text NOT NULL,
  amount numeric NOT NULL,
  outcome text NOT NULL,
  payout numeric NOT NULL DEFAULT 0,
  profit numeric NOT NULL DEFAULT 0,
  ripper text NOT NULL,
  pack_label text NOT NULL,
  card_name text NOT NULL DEFAULT '',
  card_image text,
  card_value numeric NOT NULL DEFAULT 0,
  rip_sig text NOT NULL DEFAULT '',
  settled_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (wallet, session_id, side)
);

CREATE TABLE IF NOT EXISTS follows (
  follower text NOT NULL,
  ripper text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower, ripper)
);

ALTER TABLE settled_rips ENABLE ROW LEVEL SECURITY;
ALTER TABLE bet_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE follows ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='settled_rips' AND policyname='Public can read settled rips') THEN
    CREATE POLICY "Public can read settled rips" ON settled_rips FOR SELECT TO anon, authenticated USING (card_value >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='settled_rips' AND policyname='Clients can record settled rips') THEN
    CREATE POLICY "Clients can record settled rips" ON settled_rips FOR INSERT TO anon, authenticated
      WITH CHECK (char_length(ripper) BETWEEN 32 AND 44 AND char_length(rip_sig) BETWEEN 64 AND 100 AND card_value >= 0 AND pack_price > 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='bet_results' AND policyname='Public can read bet results') THEN
    CREATE POLICY "Public can read bet results" ON bet_results FOR SELECT TO anon, authenticated USING (amount > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='bet_results' AND policyname='Clients can record bet results') THEN
    CREATE POLICY "Clients can record bet results" ON bet_results FOR INSERT TO anon, authenticated
      WITH CHECK (char_length(wallet) BETWEEN 32 AND 44 AND amount > 0 AND outcome IN ('WON','LOST','REFUND') AND side IN ('HIT','BRICK','YES','NO') AND payout >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='follows' AND policyname='Public can read follows') THEN
    CREATE POLICY "Public can read follows" ON follows FOR SELECT TO anon, authenticated USING (char_length(follower) > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='follows' AND policyname='Clients can follow') THEN
    CREATE POLICY "Clients can follow" ON follows FOR INSERT TO anon, authenticated
      WITH CHECK (char_length(follower) BETWEEN 32 AND 44 AND char_length(ripper) BETWEEN 32 AND 44 AND follower <> ripper);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_bet_results_wallet ON bet_results (wallet, settled_at DESC);
CREATE INDEX IF NOT EXISTS idx_bet_results_settled ON bet_results (settled_at DESC);
CREATE INDEX IF NOT EXISTS idx_settled_rips_at ON settled_rips (settled_at DESC);
CREATE INDEX IF NOT EXISTS idx_follows_follower ON follows (follower);
