-- Runs the reminders function every 15 minutes. Needs the "reminders" Edge Function to be deployed.
create extension if not exists pg_net;
do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'gratitude-reminders';
  perform cron.schedule('gratitude-reminders', '*/15 * * * *', $job$
    select net.http_post(
      url := 'https://frfpvtgdhivofocgxpib.supabase.co/functions/v1/bright-endpoint',
      body := '{"action":"send"}'::jsonb,
      headers := '{"Content-Type":"application/json"}'::jsonb)
  $job$);
end $$;
