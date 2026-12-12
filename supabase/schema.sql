-- Gratitude app: database setup for Supabase.
-- Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- It is safe to run again: it only creates what is missing and replaces functions.

-- App settings that the admin Google Sheet can change (Settings tab).
create table if not exists public.app_settings (
  key text primary key,
  value text not null
);
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
-- Time zone used for "the gratitude feed starts fresh on the 1st of each month".
insert into public.app_settings (key, value) values ('timezone', 'America/Mexico_City') on conflict (key) do nothing;
create or replace function public.app_tz() returns text language sql stable security definer set search_path = public as $$
  select coalesce((select value from public.app_settings where key = 'timezone' and value in (select name from pg_timezone_names)), 'America/Mexico_City')
$$;

-- ---------- Profiles (what other members can see) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default 'Friend' check (char_length(name) between 1 and 30),
  photo text check (photo is null or char_length(photo) < 40000),   -- small JPEG as a data URL
  fig smallint not null default 0 check (fig between 0 and 11),      -- biblical avatar
  theme text not null default 'forest' check (theme in ('forest','waters','rain','shore','garden','hearth','night')),
  onboarded boolean not null default false,
  deactivated boolean not null default false,
  created_at timestamptz not null default now()
);
-- Private details (only the member and the admin sheet can see these)
create table if not exists public.profiles_private (
  id uuid primary key references auth.users(id) on delete cascade,
  phone text check (phone is null or char_length(phone) <= 30)
);

-- Create both rows automatically when someone signs up.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(nullif(left(trim(new.raw_user_meta_data->>'name'), 30), ''), 'Friend'))
  on conflict (id) do nothing;
  insert into public.profiles_private (id, phone)
  values (new.id, nullif(left(trim(new.raw_user_meta_data->>'phone'), 30), ''))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Posts: gratitude feed and prayer wall ----------
create table if not exists public.posts (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('gratitude','prayer')),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  anon boolean not null default false,
  text text not null check (char_length(trim(text)) between 1 and 280),
  created_at timestamptz not null default now()
);
-- Extra prayers added by the team from the admin Sheet (Prayer wall tab, "Team prayers" column).
alter table public.posts add column if not exists extra_prayers int not null default 0 check (extra_prayers between 0 and 100000);
create index if not exists posts_kind_created on public.posts (kind, created_at desc);

create table if not exists public.reactions (
  post_id bigint not null references public.posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- Gentle limit against spam: 20 posts a day per member.
create or replace function public.posts_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.posts where user_id = new.user_id and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'You have shared a lot today. Please try again tomorrow.';
  end if;
  return new;
end $$;
drop trigger if exists posts_limit on public.posts;
create trigger posts_limit before insert on public.posts for each row execute function public.posts_limit();

-- ---------- Journal: private, kept forever ----------
create table if not exists public.journal_entries (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  text text not null default '' check (char_length(text) <= 20000),
  stickers jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- ---------- Personal prayer requests (answered on WhatsApp) ----------
create table if not exists public.personal_prayers (
  id bigint generated always as identity primary key,
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  name text not null check (char_length(name) between 1 and 60),
  whatsapp text not null check (char_length(whatsapp) between 8 and 30),
  message text not null check (char_length(trim(message)) between 1 and 280),
  best_time text not null default 'Any time' check (char_length(best_time) <= 20),
  created_at timestamptz not null default now()
);

-- ---------- Daily verses (one per day, same every year) ----------
create table if not exists public.verses (
  month smallint not null check (month between 1 and 12),
  day smallint not null check (day between 1 and 31),
  theme text not null,
  reference text not null,
  text text not null,
  reflection text not null default '',
  primary key (month, day)
);

-- ---------- Security rules (Row Level Security) ----------
alter table public.profiles enable row level security;
alter table public.profiles_private enable row level security;
alter table public.posts enable row level security;
alter table public.reactions enable row level security;
alter table public.journal_entries enable row level security;
alter table public.personal_prayers enable row level security;
alter table public.verses enable row level security;

drop policy if exists "members see profiles" on public.profiles;
create policy "members see profiles" on public.profiles for select to authenticated using (true);
drop policy if exists "edit own profile" on public.profiles;
create policy "edit own profile" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "own private details" on public.profiles_private;
create policy "own private details" on public.profiles_private for all to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Posts are read only through get_feed() so anonymous authors stay hidden.
drop policy if exists "write own posts" on public.posts;
create policy "write own posts" on public.posts for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "remove own posts" on public.posts;
create policy "remove own posts" on public.posts for delete to authenticated using (user_id = auth.uid());

drop policy if exists "react" on public.reactions;
create policy "react" on public.reactions for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "unreact" on public.reactions;
create policy "unreact" on public.reactions for delete to authenticated using (user_id = auth.uid());

drop policy if exists "own journal" on public.journal_entries;
create policy "own journal" on public.journal_entries for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "send personal prayer" on public.personal_prayers;
create policy "send personal prayer" on public.personal_prayers for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "anyone reads verses" on public.verses;
create policy "anyone reads verses" on public.verses for select to anon, authenticated using (true);

-- Column-level protection: members cannot change these flags or ids themselves.
revoke update on public.profiles from authenticated;
grant update (name, photo, fig, theme, onboarded, deactivated) on public.profiles to authenticated;
revoke select on public.posts from anon, authenticated;
revoke update on public.posts, public.reactions, public.personal_prayers from anon, authenticated;
revoke select on public.personal_prayers, public.reactions from anon, authenticated;
revoke all on public.journal_entries, public.profiles_private, public.profiles, public.posts, public.reactions, public.personal_prayers from anon;

grant usage on schema public to anon, authenticated, service_role;
-- The admin Google Sheet uses the secret key (service_role) and needs full access.
grant all on all tables in schema public to service_role;
grant usage on all sequences in schema public to service_role;
grant select, insert, update, delete on public.profiles, public.profiles_private, public.journal_entries to authenticated;
grant insert, delete on public.posts, public.reactions to authenticated;
grant insert on public.personal_prayers to authenticated;
grant select on public.verses to anon, authenticated;
revoke update on public.profiles from authenticated;
grant update (name, photo, fig, theme, onboarded, deactivated) on public.profiles to authenticated;
grant usage on all sequences in schema public to authenticated;

-- ---------- The feeds ----------
create or replace function public.get_feed(p_kind text)
returns table (id bigint, text text, created_at timestamptz, anon boolean, author uuid,
               reactions integer, reacted boolean, mine boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.text, p.created_at, p.anon,
         case when p.anon then null else p.user_id end,
         (select count(*) from public.reactions r where r.post_id = p.id)::int + p.extra_prayers,
         exists (select 1 from public.reactions r where r.post_id = p.id and r.user_id = auth.uid()),
         p.user_id = auth.uid()
  from public.posts p
  join public.profiles pr on pr.id = p.user_id
  where p.kind = p_kind
    and not pr.deactivated
    and case p_kind
          when 'prayer' then p.created_at > now() - interval '90 days'
          else p.created_at >= (date_trunc('month', now() at time zone public.app_tz()) at time zone public.app_tz())
        end
  order by p.created_at desc
  limit 1000
$$;
revoke execute on function public.get_feed(text) from public, anon;
grant execute on function public.get_feed(text) to authenticated;

-- ---------- Members list for the admin Google Sheet (secret key only) ----------
create or replace function public.admin_members()
returns table (name text, email text, joined timestamptz, last_sign_in timestamptz, deactivated boolean)
language sql stable security definer set search_path = public as $$
  select p.name, u.email::text, u.created_at, u.last_sign_in_at, p.deactivated
  from public.profiles p join auth.users u on u.id = p.id
  order by u.created_at desc
$$;
revoke execute on function public.admin_members() from public, anon, authenticated;
grant execute on function public.admin_members() to service_role;

-- ---------- Announcement banners (managed from the admin Sheet) ----------
create table if not exists public.announcements (
  id bigint primary key,
  active boolean not null default true,
  icon text not null default '✨' check (char_length(icon) <= 16),
  title text not null check (char_length(title) between 1 and 80),
  summary text not null default '' check (char_length(summary) <= 300),
  body text not null default '' check (char_length(body) <= 5000),
  frequency text not null default 'once' check (frequency in ('once','daily','always')),
  starts date,
  ends date,
  updated_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
drop policy if exists "members see live announcements" on public.announcements;
create policy "members see live announcements" on public.announcements for select to authenticated
  using (active and (starts is null or starts <= (now() at time zone public.app_tz())::date)
                and (ends is null or ends >= (now() at time zone public.app_tz())::date));
revoke all on public.announcements from anon, authenticated;
grant select on public.announcements to authenticated;
grant all on public.announcements to service_role;

-- ---------- Tidy-up: remove expired posts every night ----------
create or replace function public.cleanup_expired() returns void
language sql security definer set search_path = public as $$
  delete from public.posts where kind = 'prayer' and created_at < now() - interval '90 days';
  delete from public.posts where kind = 'gratitude'
    and created_at < (date_trunc('month', now() at time zone public.app_tz()) at time zone public.app_tz());
$$;
revoke execute on function public.cleanup_expired() from public, anon, authenticated;

do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'gratitude-cleanup';
  perform cron.schedule('gratitude-cleanup', '17 * * * *', 'select public.cleanup_expired()');
exception when others then
  raise notice 'pg_cron is not available, expired posts are still hidden by the app: %', sqlerrm;
end $$;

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


-- ---------- Hearts for the verse of the day ----------
-- One heart per member per day (it can't be taken back), plus extra hearts the team adds from the admin Sheet.
create table if not exists public.verse_hearts (
  day date not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (day, user_id)
);
create table if not exists public.verse_hearts_extra (
  day date primary key,
  extra int not null default 0 check (extra between 0 and 100000)
);
alter table public.verse_hearts enable row level security;
alter table public.verse_hearts_extra enable row level security;
revoke all on public.verse_hearts, public.verse_hearts_extra from anon, authenticated;
grant all on public.verse_hearts, public.verse_hearts_extra to service_role;

create or replace function public.verse_hearts_for(p_day date) returns table (hearts int, mine boolean)
language sql stable security definer set search_path = public as $$
  select ((select count(*) from public.verse_hearts h where h.day = p_day)
          + coalesce((select extra from public.verse_hearts_extra x where x.day = p_day), 0))::int,
         exists (select 1 from public.verse_hearts h where h.day = p_day and h.user_id = auth.uid())
$$;
create or replace function public.heart_verse(p_day date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_day not between (now() at time zone public.app_tz())::date - 1 and (now() at time zone public.app_tz())::date + 1 then
    raise exception 'You can only love today''s verse';
  end if;
  insert into public.verse_hearts (day, user_id) values (p_day, auth.uid()) on conflict do nothing;
end $$;
-- For the admin Sheet: hearts for each of the last 60 days.
create or replace function public.admin_verse_hearts() returns table (day date, members int, extra int)
language sql stable security definer set search_path = public as $$
  select d::date, (select count(*) from public.verse_hearts h where h.day = d::date)::int,
         coalesce((select x.extra from public.verse_hearts_extra x where x.day = d::date), 0)
  from generate_series((now() at time zone public.app_tz())::date - 59, (now() at time zone public.app_tz())::date, interval '1 day') d
  order by 1 desc
$$;
revoke execute on function public.verse_hearts_for(date) from public, anon;
revoke execute on function public.heart_verse(date) from public, anon;
revoke execute on function public.admin_verse_hearts() from public, anon, authenticated;
grant execute on function public.verse_hearts_for(date) to authenticated;
grant execute on function public.heart_verse(date) to authenticated;
grant execute on function public.admin_verse_hearts() to service_role;

-- ---------- Google Play readiness (also in play-store.sql) ----------
-- ---------- Reports: a member flags a post for our team ----------
create table if not exists public.reports (
  id bigint generated always as identity primary key,
  post_id bigint not null,
  reporter uuid not null default auth.uid(),
  reason text not null check (reason in ('unkind','spam','offtopic','danger','other')),
  note text not null default '' check (char_length(note) <= 200),
  dismissed boolean not null default false,
  created_at timestamptz not null default now(),
  constraint reports_post_fk foreign key (post_id) references public.posts(id) on delete cascade,
  constraint reports_reporter_fk foreign key (reporter) references public.profiles(id) on delete cascade,
  unique (post_id, reporter)
);
alter table public.reports enable row level security;
revoke all on public.reports from public, anon, authenticated;
grant all on public.reports to service_role;
grant usage on all sequences in schema public to service_role;

create or replace function public.report_post(p_post bigint, p_reason text, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  if not exists (select 1 from public.posts where id = p_post and user_id <> auth.uid()) then return; end if;
  if (select count(*) from public.reports where reporter = auth.uid() and created_at > now() - interval '24 hours') >= 30 then
    raise exception 'You have sent a lot of reports today. Please try again tomorrow.';
  end if;
  insert into public.reports (post_id, reporter, reason, note)
  values (p_post, auth.uid(), p_reason, left(trim(coalesce(p_note, '')), 200))
  on conflict (post_id, reporter) do nothing;
end $$;
revoke execute on function public.report_post(bigint, text, text) from public, anon;
grant execute on function public.report_post(bigint, text, text) to authenticated;

-- ---------- Hidden members: a member stops seeing someone's posts ----------
-- The member never learns who wrote an anonymous post: the app only sends the post number.
create table if not exists public.blocks (
  id bigint generated always as identity primary key,
  blocker uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  blocked uuid not null references public.profiles(id) on delete cascade,
  named boolean not null default false, -- true once hidden from a post that showed their name
  created_at timestamptz not null default now(),
  unique (blocker, blocked)
);
alter table public.blocks enable row level security;
revoke all on public.blocks from public, anon, authenticated;
grant all on public.blocks to service_role;

create or replace function public.block_author(p_post bigint)
returns void language plpgsql security definer set search_path = public as $$
declare a uuid; nm boolean;
begin
  if auth.uid() is null then raise exception 'Please sign in again.'; end if;
  select user_id, not anon into a, nm from public.posts where id = p_post;
  if a is null or a = auth.uid() then return; end if;
  insert into public.blocks (blocker, blocked, named) values (auth.uid(), a, nm)
  on conflict (blocker, blocked) do update set named = public.blocks.named or excluded.named;
end $$;
revoke execute on function public.block_author(bigint) from public, anon;
grant execute on function public.block_author(bigint) to authenticated;

create or replace function public.my_blocks()
returns table (id bigint, name text, photo text, fig smallint)
language sql stable security definer set search_path = public as $$
  select b.id, case when b.named then p.name end, case when b.named then p.photo end, case when b.named then p.fig end
  from public.blocks b join public.profiles p on p.id = b.blocked
  where b.blocker = auth.uid()
  order by b.created_at desc
$$;
revoke execute on function public.my_blocks() from public, anon;
grant execute on function public.my_blocks() to authenticated;

create or replace function public.unblock(p_id bigint)
returns void language sql security definer set search_path = public as $$
  delete from public.blocks where id = p_id and blocker = auth.uid();
$$;
revoke execute on function public.unblock(bigint) from public, anon;
grant execute on function public.unblock(bigint) to authenticated;

-- ---------- The feeds (same as before, minus posts you reported or members you hid) ----------
create or replace function public.get_feed(p_kind text)
returns table (id bigint, text text, created_at timestamptz, anon boolean, author uuid,
               reactions integer, reacted boolean, mine boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.text, p.created_at, p.anon,
         case when p.anon then null else p.user_id end,
         (select count(*) from public.reactions r where r.post_id = p.id)::int + p.extra_prayers,
         exists (select 1 from public.reactions r where r.post_id = p.id and r.user_id = auth.uid()),
         p.user_id = auth.uid()
  from public.posts p
  join public.profiles pr on pr.id = p.user_id
  where p.kind = p_kind
    and not pr.deactivated
    and not exists (select 1 from public.blocks b where b.blocker = auth.uid() and b.blocked = p.user_id)
    and not exists (select 1 from public.reports x where x.reporter = auth.uid() and x.post_id = p.id)
    and case p_kind
          when 'prayer' then p.created_at > now() - interval '90 days'
          else p.created_at >= (date_trunc('month', now() at time zone public.app_tz()) at time zone public.app_tz())
        end
  order by p.created_at desc
  limit 1000
$$;
revoke execute on function public.get_feed(text) from public, anon;
grant execute on function public.get_feed(text) to authenticated;

-- ---------- Delete my account (Settings, or the web page delete-account.html) ----------
-- Removes the sign-in and, through the database links, the profile, posts, prayers, hearts,
-- journal, reminders, phones, reports and hidden members. Personal prayer requests are removed too.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public, auth as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Please sign in again.'; end if;
  delete from public.personal_prayers where user_id = uid;
  delete from auth.users where id = uid;
end $$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
