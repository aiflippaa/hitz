/*
  # HITZ market reactions, follow deletes, pack stats helpers

  1. New tables
    - `market_reactions`: one row per (market, reaction kind, wallet). Tapping again deletes the row.
    - `hitz_reaction_log`: per-wallet toggle log used by the edge function for rate limiting.
  2. Security
    - RLS on both. market_reactions is publicly readable; all writes go through the hitz-react edge function (service role).
    - hitz_reaction_log has no policies: edge function only.
    - follows: adds a DELETE policy only if the table has none yet, so unfollow actually persists.
  3. Functions
    - hitz_reaction_counts(ids): counts per market and kind.
    - hitz_pack_reaction_counts(): reaction totals per pack across its settled markets.
  4. Realtime: market_reactions is added to the supabase_realtime publication.
*/

CREATE TABLE IF NOT EXISTS market_reactions (
  session_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('flame','brick','skull','crown')),
  wallet text NOT NULL CHECK (char_length(wallet) BETWEEN 32 AND 44),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, kind, wallet)
);

CREATE INDEX IF NOT EXISTS idx_market_reactions_session ON market_reactions (session_id);

CREATE TABLE IF NOT EXISTS hitz_reaction_log (
  wallet text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hitz_reaction_log_wallet ON hitz_reaction_log (wallet, at DESC);

ALTER TABLE market_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE hitz_reaction_log ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='market_reactions' AND policyname='Public can read market reactions') THEN
    CREATE POLICY "Public can read market reactions" ON market_reactions FOR SELECT TO anon, authenticated USING (char_length(wallet) > 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='follows' AND cmd='DELETE') THEN
    CREATE POLICY "Clients can unfollow" ON follows FOR DELETE TO anon, authenticated USING (char_length(follower) BETWEEN 32 AND 44);
  END IF;

  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='market_reactions') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE market_reactions;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION hitz_reaction_counts(ids text[])
RETURNS TABLE(session_id text, kind text, n bigint)
LANGUAGE sql STABLE
AS $$
  SELECT r.session_id, r.kind, count(*) FROM market_reactions r WHERE r.session_id = ANY(ids) GROUP BY r.session_id, r.kind
$$;

CREATE OR REPLACE FUNCTION hitz_pack_reaction_counts()
RETURNS TABLE(pack_id text, kind text, n bigint)
LANGUAGE sql STABLE
AS $$
  SELECT s.pack_id, r.kind, count(*)
  FROM market_reactions r
  JOIN settled_rips s ON s.session_id = r.session_id
  WHERE s.source = 'onchain' AND s.pack_id IS NOT NULL
  GROUP BY s.pack_id, r.kind
$$;

REVOKE EXECUTE ON FUNCTION hitz_reaction_counts(text[]) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION hitz_pack_reaction_counts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION hitz_reaction_counts(text[]) TO service_role;
GRANT EXECUTE ON FUNCTION hitz_pack_reaction_counts() TO service_role;
