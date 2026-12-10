-- Gratitude app: daily reminder notifications. Run once in Supabase > SQL Editor.

-- ---------- Daily gratitude reminders (push notifications) ----------
-- Each member's choice: on/off, moment of day and time, in their own time zone.
create table if not exists public.reminders (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  moment text not null default 'evening' check (moment in ('morning','afternoon','evening')),
  at time not null default '20:00',
  tz text not null default 'America/Mexico_City' check (char_length(tz) <= 64),
  last_sent date,
  updated_at timestamptz not null default now()
);
create or replace function public.reminders_tidy() returns trigger
language plpgsql set search_path = public as $$
begin
  begin perform now() at time zone new.tz; exception when others then new.tz := public.app_tz(); end;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists reminders_tidy on public.reminders;
create trigger reminders_tidy before insert or update on public.reminders for each row execute function public.reminders_tidy();
alter table public.reminders enable row level security;
drop policy if exists "own reminder" on public.reminders;
create policy "own reminder" on public.reminders for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.reminders from anon, authenticated;
grant select, insert, update, delete on public.reminders to authenticated;
grant all on public.reminders to service_role;

-- The phones that should receive the reminder (one row per phone or browser).
create table if not exists public.push_subs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
alter table public.push_subs enable row level security;
revoke all on public.push_subs from anon, authenticated;
grant all on public.push_subs to service_role;

create or replace function public.save_push_sub(p_endpoint text, p_p256dh text, p_auth text) returns void
language sql security definer set search_path = public as $$
  delete from public.push_subs where endpoint = p_endpoint and user_id is distinct from auth.uid();
  insert into public.push_subs (user_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth;
$$;
create or replace function public.remove_push_sub(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from public.push_subs where endpoint = p_endpoint and user_id = auth.uid();
$$;
revoke execute on function public.save_push_sub(text,text,text) from public, anon;
revoke execute on function public.remove_push_sub(text) from public, anon;
grant execute on function public.save_push_sub(text,text,text) to authenticated;
grant execute on function public.remove_push_sub(text) to authenticated;

-- The app's own notification keys. The reminders function creates them on its first run.
create table if not exists public.push_keys (
  id int primary key default 1 check (id = 1),
  public_key text not null,
  private_jwk jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.push_keys enable row level security;
revoke all on public.push_keys from anon, authenticated;
grant all on public.push_keys to service_role;
create or replace function public.vapid_public_key() returns text
language sql stable security definer set search_path = public as $$ select public_key from public.push_keys where id = 1 $$;
revoke execute on function public.vapid_public_key() from public;
grant execute on function public.vapid_public_key() to anon, authenticated;

-- Picks the reminders that are due now and marks them as sent for today (so nobody gets two).
create or replace function public.claim_due_reminders()
returns table (user_id uuid, name text, moment text, sub_id bigint, endpoint text, p256dh text, auth text)
language sql security definer set search_path = public as $$
  with due as (
    update public.reminders r set last_sent = (now() at time zone r.tz)::date
    where r.enabled
      and (r.last_sent is null or r.last_sent < (now() at time zone r.tz)::date)
      and (now() at time zone r.tz)::time >= r.at
      and (now() at time zone r.tz)::time < r.at + interval '1 hour'
      and r.at <= '22:30'
      and exists (select 1 from public.push_subs s where s.user_id = r.user_id)
    returning r.user_id, r.moment
  )
  select d.user_id, p.name, d.moment, s.id, s.endpoint, s.p256dh, s.auth
  from due d
  join public.profiles p on p.id = d.user_id and not p.deactivated
  join public.push_subs s on s.user_id = d.user_id
$$;
revoke execute on function public.claim_due_reminders() from public, anon, authenticated;
grant execute on function public.claim_due_reminders() to service_role;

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
