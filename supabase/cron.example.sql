-- Runs the reminder sender every 5 minutes. Not a migration: paste into the
-- Supabase SQL Editor once, with YOUR app address and CRON_SECRET filled in.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

select cron.unschedule('tickbox-reminders')
 where exists (select 1 from cron.job where jobname = 'tickbox-reminders');

select cron.schedule(
  'tickbox-reminders',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://YOUR-APP.vercel.app/api/cron',
    headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET', 'Content-Type', 'application/json'),
    body := '{}'::jsonb
  );
  $$
);
