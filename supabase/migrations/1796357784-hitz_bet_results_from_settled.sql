-- Per-wallet results derived from indexed bets + the settled rip. Parimutuel, no fee (mirrors the program's claim):
-- payout = stake * (both pools) / (winning pool); a market with an empty side refunds every stake.
-- One row per wallet, market and side (stakes summed). Idempotent: rebuilds one rip, or all of them with null.
create or replace function public.hitz_rebuild_bet_results(p_rip text default null)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.bet_results where source = 'onchain' and (p_rip is null or session_id = p_rip);

  with agg as (
    select b.rip, b.kind, b.side, b.wallet, sum(b.amount) amt, bool_or(coalesce(b.creator_bet, false)) cb
    from public.bets b
    where p_rip is null or b.rip = p_rip
    group by b.rip, b.kind, b.side, b.wallet
  ), mk as (
    select rip, kind,
      sum(amt) total,
      coalesce(sum(amt) filter (where side in ('HIT','YES')), 0) pos,
      coalesce(sum(amt) filter (where side in ('BRICK','NO')), 0) neg
    from agg group by rip, kind
  ), calc as (
    select a.*, m.total, m.pos, m.neg, s.hit, s.chase, s.ripper s_ripper, s.pack_label, s.card_name, s.card_image,
      s.card_value, s.rip_sig, s.settled_at, s.rip_id, s.card_grade,
      case when a.kind = 'HIT_BRICK' then r.hit_market else r.chase_market end market,
      case when a.kind = 'HIT_BRICK' then (case when s.hit then 'HIT' else 'BRICK' end)
           else (case when s.chase then 'YES' else 'NO' end) end win_side
    from agg a
    join mk m on m.rip = a.rip and m.kind = a.kind
    join public.settled_rips s on s.session_id = a.rip and s.source = 'onchain'
    left join public.rips r on r.rip = a.rip
  ), res as (
    select c.*,
      case when c.pos <= 0 or c.neg <= 0 then 'REFUND' when c.side = c.win_side then 'WON' else 'LOST' end outcome
    from calc c
  )
  insert into public.bet_results (wallet, session_id, side, amount, outcome, payout, profit, ripper, pack_label, card_name,
    card_image, card_value, rip_sig, settled_at, source, rip_id, market, claimed, card_grade, excluded)
  select wallet, rip, side, amt, outcome,
    case outcome when 'REFUND' then amt
      when 'WON' then round(amt * total / nullif(case when side in ('HIT','YES') then pos else neg end, 0), 6)
      else 0 end,
    case outcome when 'REFUND' then 0
      when 'WON' then round(amt * total / nullif(case when side in ('HIT','YES') then pos else neg end, 0), 6) - amt
      else -amt end,
    s_ripper, pack_label, coalesce(card_name, ''), card_image, coalesce(card_value, 0), coalesce(rip_sig, ''), settled_at,
    'onchain', rip_id, market, false, card_grade, cb
  from res;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.hitz_rebuild_bet_results(text) from public, anon, authenticated;

create or replace function public.hitz_settled_to_results() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'onchain' then perform public.hitz_rebuild_bet_results(new.session_id); end if;
  return new;
end $$;
revoke all on function public.hitz_settled_to_results() from public, anon, authenticated;
drop trigger if exists hitz_settled_to_results on public.settled_rips;
create trigger hitz_settled_to_results after insert or update of hit, chase, card_value, card_name, card_image, ripper, settled_at on public.settled_rips
  for each row execute function public.hitz_settled_to_results();

-- Backfill every settled market.
select public.hitz_rebuild_bet_results(null);
notify pgrst, 'reload schema';