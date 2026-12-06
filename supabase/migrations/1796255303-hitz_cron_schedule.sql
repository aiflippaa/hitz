create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
declare
  hdr jsonb := jsonb_build_object(
    'Content-Type', 'application/json',
    'Authorization', 'Bearer <SUPABASE_ANON_KEY>'
  );
begin
  perform cron.schedule('hitz-resolver', '* * * * *',
    format($c$select net.http_post(url := 'https://tjegtfszilpdmyyvcmgz.supabase.co/functions/v1/hitz-resolver', headers := %L::jsonb, body := '{}'::jsonb)$c$, hdr));
  perform cron.schedule('hitz-indexer', '* * * * *',
    format($c$select net.http_post(url := 'https://tjegtfszilpdmyyvcmgz.supabase.co/functions/v1/hitz-indexer', headers := %L::jsonb, body := '{}'::jsonb)$c$, hdr));
end $$;
