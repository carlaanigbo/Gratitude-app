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
-- Each member's app language (en, es or fr). See languages.sql for the Spanish and French verses.
alter table public.profiles add column if not exists lang text not null default 'en';
revoke update on public.profiles from authenticated;
grant update (name, photo, fig, theme, onboarded, deactivated, lang) on public.profiles to authenticated;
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
grant update (name, photo, fig, theme, onboarded, deactivated, lang) on public.profiles to authenticated;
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

-- Daily verses: World English Bible (public domain). Generated from the brief's Daily verses list.
-- The Google Sheet can overwrite these later with 'Upload verses to the app'.
insert into public.verses (month, day, theme, reference, text, reflection) values
(1, 1, 'Purpose', 'Jeremiah 29:11', 'For I know the thoughts that I think toward you,” says Yahweh, “thoughts of peace, and not of evil, to give you hope and a future.', 'God''s plans for you are full of hope and a future.'),
(1, 2, 'Purpose', 'Ephesians 2:10', 'For we are his workmanship, created in Christ Jesus for good works, which God prepared before that we would walk in them.', 'You were made by God, on purpose, for good work.'),
(1, 3, 'Purpose', 'Proverbs 19:21', 'There are many plans in a man’s heart, but Yahweh’s counsel will prevail.', 'We make many plans, but God''s purpose stands.'),
(1, 4, 'Purpose', 'Romans 8:28', 'We know that all things work together for good for those who love God, for those who are called according to his purpose.', 'God weaves every part of your story for good.'),
(1, 5, 'Purpose', 'Psalm 138:8', 'Yahweh will fulfill that which concerns me. Your loving kindness, Yahweh, endures forever. Don’t forsake the works of your own hands.', 'The Lord will finish what he started in you.'),
(1, 6, 'Purpose', 'Proverbs 16:3', 'Commit your deeds to Yahweh, and your plans shall succeed.', 'Hand your plans to God and let him steady them.'),
(1, 7, 'Purpose', 'Philippians 1:6', 'being confident of this very thing, that he who began a good work in you will complete it until the day of Jesus Christ.', 'The good work begun in you will be completed.'),
(1, 8, 'Purpose', 'Isaiah 43:19', 'Behold, I will do a new thing. It springs out now. Don’t you know it? I will even make a way in the wilderness, and rivers in the desert.', 'God is doing something new. Look for it today.'),
(1, 9, 'Purpose', '2 Corinthians 5:17', 'Therefore if anyone is in Christ, he is a new creation. The old things have passed away. Behold, all things have become new.', 'In Christ, you are a new creation.'),
(1, 10, 'Purpose', 'Colossians 3:23', 'And whatever you do, work heartily, as for the Lord, and not for men,', 'Do today''s work as if for the Lord.'),
(1, 11, 'Purpose', 'Micah 6:8', 'He has shown you, O man, what is good. What does Yahweh require of you, but to act justly, to love mercy, and to walk humbly with your God?', 'Act justly, love mercy, walk humbly with God.'),
(1, 12, 'Purpose', 'Matthew 5:14-16', 'You are the light of the world. A city located on a hill can’t be hidden. Neither do you light a lamp, and put it under a measuring basket, but on a stand; and it shines to all who are in the house. Even so, let your light shine before men; that they may see your good works, and glorify your Father who is in heaven.', 'You are a light; let it shine where you are.'),
(1, 13, 'Purpose', '1 Peter 4:10', 'As each has received a gift, employ it in serving one another, as good managers of the grace of God in its various forms.', 'Your gifts were given to serve others.'),
(1, 14, 'Purpose', 'Psalm 32:8', 'I will instruct you and teach you in the way which you shall go. I will counsel you with my eye on you.', 'God promises to guide you on the way to go.'),
(1, 15, 'Purpose', 'Isaiah 30:21', 'and when you turn to the right hand, and when you turn to the left, your ears will hear a voice behind you, saying, “This is the way. Walk in it.”', 'Listen for the quiet word: this is the way.'),
(1, 16, 'Purpose', 'Ecclesiastes 3:1', 'For everything there is a season, and a time for every purpose under heaven:', 'There is a right time for everything.'),
(1, 17, 'Purpose', 'Esther 4:14', 'For if you remain silent now, then relief and deliverance will come to the Jews from another place, but you and your father’s house will perish. Who knows if you haven’t come to the kingdom for such a time as this?”', 'You may be here for such a time as this.'),
(1, 18, 'Purpose', 'Philippians 3:13-14', 'Brothers, I don’t regard myself as yet having taken hold, but one thing I do: forgetting the things which are behind, and stretching forward to the things which are before, I press on toward the goal for the prize of the high calling of God in Christ Jesus.', 'Let go of what is behind and press on.'),
(1, 19, 'Purpose', 'Psalm 37:4-5', 'Also delight yourself in Yahweh, and he will give you the desires of your heart. Commit your way to Yahweh. Trust also in him, and he will do this:', 'Delight in God and commit your way to him.'),
(1, 20, 'Purpose', 'Matthew 6:33', 'But seek first God’s Kingdom, and his righteousness; and all these things will be given to you as well.', 'Seek God first; the rest will follow.'),
(1, 21, 'Purpose', 'Romans 12:2', 'Don’t be conformed to this world, but be transformed by the renewing of your mind, so that you may prove what is the good, well-pleasing, and perfect will of God.', 'A renewed mind helps you see God''s will.'),
(1, 22, 'Purpose', '2 Timothy 1:9', 'who saved us and called us with a holy calling, not according to our works, but according to his own purpose and grace, which was given to us in Christ Jesus before times eternal,', 'You are called by grace to a holy purpose.'),
(1, 23, 'Purpose', 'Psalm 139:13-14', 'For you formed my inmost being. You knit me together in my mother’s womb. I will give thanks to you, for I am fearfully and wonderfully made. Your works are wonderful. My soul knows that very well.', 'You are fearfully and wonderfully made.'),
(1, 24, 'Purpose', 'Psalm 139:16', 'Your eyes saw my body. In your book they were all written, the days that were ordained for me, when as yet there were none of them.', 'Every one of your days is known to God.'),
(1, 25, 'Purpose', 'Ephesians 1:11', 'We were also assigned an inheritance in him, having been foreordained according to the purpose of him who does all things after the counsel of his will,', 'Your life is part of God''s bigger plan.'),
(1, 26, 'Purpose', 'Matthew 28:19-20', 'Go and make disciples of all nations, baptizing them in the name of the Father and of the Son and of the Holy Spirit, teaching them to observe all things that I commanded you. Behold, I am with you always, even to the end of the age.” Amen.', 'We are sent to share good news, and he is with us.'),
(1, 27, 'Purpose', 'Galatians 6:9', 'Let’s not be weary in doing good, for we will reap in due season, if we don’t give up.', 'Don''t give up on doing good.'),
(1, 28, 'Purpose', '1 Corinthians 10:31', 'Whether therefore you eat, or drink, or whatever you do, do all to the glory of God.', 'Even the ordinary can be done for God''s glory.'),
(1, 29, 'Purpose', 'Hebrews 12:1-2', 'Therefore let’s also, seeing we are surrounded by so great a cloud of witnesses, lay aside every weight and the sin which so easily entangles us, and let’s run with perseverance the race that is set before us, looking to Jesus, the author and perfecter of faith, who for the joy that was set before him endured the cross, despising its shame, and has sat down at the right hand of the throne of God.', 'Run your race with your eyes on Jesus.'),
(1, 30, 'Purpose', 'Proverbs 16:9', 'A man’s heart plans his course, but Yahweh directs his steps.', 'You plan the road; God directs the steps.'),
(1, 31, 'Purpose', 'Psalm 90:17', 'Let the favor of the Lord our God be on us. Establish the work of our hands for us. Yes, establish the work of our hands.', 'May God establish the work of your hands.'),
(2, 1, 'Love', '1 Corinthians 13:4-7', 'Love is patient and is kind. Love doesn’t envy. Love doesn’t brag, is not proud, doesn’t behave itself inappropriately, doesn’t seek its own way, is not provoked, takes no account of evil; doesn’t rejoice in unrighteousness, but rejoices with the truth; bears all things, believes all things, hopes all things, and endures all things.', 'Love is patient, kind and never gives up.'),
(2, 2, 'Love', '1 John 4:19', 'We love him, because he first loved us.', 'We can love because God loved us first.'),
(2, 3, 'Love', 'John 3:16', 'For God so loved the world, that he gave his one and only Son, that whoever believes in him should not perish, but have eternal life.', 'God loved the world enough to give his Son.'),
(2, 4, 'Love', 'Romans 5:8', 'But God commends his own love toward us, in that while we were yet sinners, Christ died for us.', 'Christ loved us before we got anything right.'),
(2, 5, 'Love', '1 John 4:7-8', 'Beloved, let’s love one another, for love is of God; and everyone who loves has been born of God, and knows God. He who doesn’t love doesn’t know God, for God is love.', 'Love comes from God; to love is to know him.'),
(2, 6, 'Love', 'John 15:12-13', '“This is my commandment, that you love one another, even as I have loved you. Greater love has no one than this, that someone lay down his life for his friends.', 'The greatest love lays down its life.'),
(2, 7, 'Love', 'Romans 8:38-39', 'For I am persuaded that neither death, nor life, nor angels, nor principalities, nor things present, nor things to come, nor powers, nor height, nor depth, nor any other created thing will be able to separate us from God’s love which is in Christ Jesus our Lord.', 'Nothing can separate you from God''s love.'),
(2, 8, 'Love', 'Zephaniah 3:17', 'Yahweh, your God, is among you, a mighty one who will save. He will rejoice over you with joy. He will calm you in his love. He will rejoice over you with singing.', 'God delights in you and sings over you.'),
(2, 9, 'Love', 'Jeremiah 31:3', 'Yahweh appeared of old to me, saying, “Yes, I have loved you with an everlasting love. Therefore I have drawn you with loving kindness.', 'You are loved with an everlasting love.'),
(2, 10, 'Love', 'Lamentations 3:22-23', 'It is because of Yahweh’s loving kindnesses that we are not consumed, because his compassion doesn’t fail. They are new every morning. Great is your faithfulness.', 'His love is new every morning.'),
(2, 11, 'Love', '1 Corinthians 13:13', 'But now faith, hope, and love remain—these three. The greatest of these is love.', 'Faith, hope and love remain; love is greatest.'),
(2, 12, 'Love', 'Colossians 3:14', 'Above all these things, walk in love, which is the bond of perfection.', 'Love holds everything else together.'),
(2, 13, 'Love', '1 Peter 4:8', 'And above all things be earnest in your love among yourselves, for love covers a multitude of sins.', 'Love covers a multitude of wrongs.'),
(2, 14, 'Love', 'John 13:34-35', 'A new commandment I give to you, that you love one another. Just as I have loved you, you also love one another. By this everyone will know that you are my disciples, if you have love for one another.”', 'Love one another as Jesus loved you.'),
(2, 15, 'Love', 'Mark 12:30-31', 'you shall love the Lord your God with all your heart, and with all your soul, and with all your mind, and with all your strength.’ This is the first commandment. The second is like this, ‘You shall love your neighbor as yourself.’ There is no other commandment greater than these.”', 'Love God fully, and your neighbour as yourself.'),
(2, 16, 'Love', 'Romans 12:9-10', 'Let love be without hypocrisy. Abhor that which is evil. Cling to that which is good. In love of the brothers be tenderly affectionate to one another; in honor preferring one another;', 'Let love be real, and honour one another.'),
(2, 17, 'Love', 'Psalm 136:1', 'Give thanks to Yahweh, for he is good; for his loving kindness endures forever.', 'His steadfast love endures forever.'),
(2, 18, 'Love', 'Ephesians 3:17-19', 'that Christ may dwell in your hearts through faith, to the end that you, being rooted and grounded in love, may be strengthened to comprehend with all the saints what is the width and length and height and depth, and to know Christ’s love which surpasses knowledge, that you may be filled with all the fullness of God.', 'God''s love is wider and deeper than we know.'),
(2, 19, 'Love', '1 John 3:18', 'My little children, let’s not love in word only, or with the tongue only, but in deed and truth.', 'Love shows up in actions, not only words.'),
(2, 20, 'Love', 'Galatians 5:22-23', 'But the fruit of the Spirit is love, joy, peace, patience, kindness, goodness, faith, gentleness, and self-control. Against such things there is no law.', 'Love is the first fruit of the Spirit.'),
(2, 21, 'Love', 'Song of Songs 8:7', 'Many waters can’t quench love, neither can floods drown it. If a man would give all the wealth of his house for love, he would be utterly scorned.', 'Many waters cannot quench love.'),
(2, 22, 'Love', '1 John 4:16', 'We know and have believed the love which God has for us. God is love, and he who remains in love remains in God, and God remains in him.', 'God is love; live in his love.'),
(2, 23, 'Love', 'Romans 13:10', 'Love doesn’t harm a neighbor. Love therefore is the fulfillment of the law.', 'Love does no harm to a neighbour.'),
(2, 24, 'Love', 'Psalm 86:15', 'But you, Lord, are a merciful and gracious God, slow to anger, and abundant in loving kindness and truth.', 'God is slow to anger and rich in love.'),
(2, 25, 'Love', 'Ephesians 5:2', 'Walk in love, even as Christ also loved us and gave himself up for us, an offering and a sacrifice to God for a sweet-smelling fragrance.', 'Walk in love, as Christ loved you.'),
(2, 26, 'Love', '1 John 4:12', 'No one has seen God at any time. If we love one another, God remains in us, and his love has been perfected in us.', 'When we love each other, God lives in us.'),
(2, 27, 'Love', 'Luke 6:35', 'But love your enemies, and do good, and lend, expecting nothing back; and your reward will be great, and you will be children of the Most High; for he is kind toward the unthankful and evil.', 'Love even those who are hard to love.'),
(2, 28, 'Love', 'Psalm 103:11', 'For as the heavens are high above the earth, so great is his loving kindness toward those who fear him.', 'His love is as high as the heavens.'),
(2, 29, 'Love', '1 Corinthians 16:14', 'Let all that you do be done in love.', 'Let everything you do be done in love.'),
(3, 1, 'Forgiveness', 'Ephesians 4:32', 'And be kind to one another, tender hearted, forgiving each other, just as God also in Christ forgave you.', 'Forgive as God in Christ forgave you.'),
(3, 2, 'Forgiveness', 'Colossians 3:13', 'bearing with one another, and forgiving each other, if any man has a complaint against any; even as Christ forgave you, so you also do.', 'Bear with one another and forgive.'),
(3, 3, 'Forgiveness', '1 John 1:9', 'If we confess our sins, he is faithful and righteous to forgive us the sins, and to cleanse us from all unrighteousness.', 'Confess, and he is faithful to forgive.'),
(3, 4, 'Forgiveness', 'Psalm 103:12', 'As far as the east is from the west, so far has he removed our transgressions from us.', 'Your sins are as far as east is from west.'),
(3, 5, 'Forgiveness', 'Isaiah 1:18', '“Come now, and let’s reason together,” says Yahweh: “Though your sins are as scarlet, they shall be as white as snow. Though they are red like crimson, they shall be as wool.', 'Though stained like scarlet, you are made white as snow.'),
(3, 6, 'Forgiveness', 'Matthew 6:14-15', '“For if you forgive men their trespasses, your heavenly Father will also forgive you. But if you don’t forgive men their trespasses, neither will your Father forgive your trespasses.', 'Forgiving others opens our hearts to God''s forgiveness.'),
(3, 7, 'Forgiveness', 'Micah 7:18-19', 'Who is a God like you, who pardons iniquity, and passes over the disobedience of the remnant of his heritage? He doesn’t retain his anger forever, because he delights in loving kindness. He will again have compassion on us. He will tread our iniquities under foot; and you will cast all their sins into the depths of the sea.', 'God throws our sins into the depths of the sea.'),
(3, 8, 'Forgiveness', 'Psalm 32:1', 'Blessed is he whose disobedience is forgiven, whose sin is covered.', 'Blessed is the one whose sin is forgiven.'),
(3, 9, 'Forgiveness', 'Luke 23:34', 'Jesus said, “Father, forgive them, for they don’t know what they are doing.” Dividing his garments among them, they cast lots.', 'Even on the cross, Jesus prayed "Father, forgive them."'),
(3, 10, 'Forgiveness', 'Matthew 18:21-22', 'Then Peter came and said to him, “Lord, how often shall my brother sin against me, and I forgive him? Until seven times?” Jesus said to him, “I don’t tell you until seven times, but, until seventy times seven.', 'Forgive not seven times, but seventy-seven.'),
(3, 11, 'Forgiveness', 'Psalm 51:10', 'Create in me a clean heart, O God. Renew a right spirit within me.', 'Create in me a clean heart, O God.'),
(3, 12, 'Forgiveness', 'Acts 3:19', '“Repent therefore, and turn again, that your sins may be blotted out, so that there may come times of refreshing from the presence of the Lord,', 'Turn back to God and be refreshed.'),
(3, 13, 'Forgiveness', 'Isaiah 43:25', 'I, even I, am he who blots out your transgressions for my own sake; and I will not remember your sins.', 'God chooses to remember your sins no more.'),
(3, 14, 'Forgiveness', 'Mark 11:25', 'Whenever you stand praying, forgive, if you have anything against anyone; so that your Father, who is in heaven, may also forgive you your transgressions.', 'When you pray, let go of what you hold against others.'),
(3, 15, 'Forgiveness', 'Romans 8:1', 'There is therefore now no condemnation to those who are in Christ Jesus, who don’t walk according to the flesh, but according to the Spirit.', 'There is no condemnation in Christ Jesus.'),
(3, 16, 'Forgiveness', 'Hebrews 8:12', 'For I will be merciful to their unrighteousness. I will remember their sins and lawless deeds no more.”', 'God shows mercy and forgets our wrongs.'),
(3, 17, 'Forgiveness', 'Luke 15:20', '“He arose, and came to his father. But while he was still far off, his father saw him, and was moved with compassion, and ran, and fell on his neck, and kissed him.', 'The Father runs to meet those who come home.'),
(3, 18, 'Forgiveness', 'Psalm 86:5', 'For you, Lord, are good, and ready to forgive, abundant in loving kindness to all those who call on you.', 'The Lord is good and ready to forgive.'),
(3, 19, 'Forgiveness', 'Luke 6:37', 'Don’t judge, and you won’t be judged. Don’t condemn, and you won’t be condemned. Set free, and you will be set free.', 'Forgive, and you will be forgiven.'),
(3, 20, 'Forgiveness', '2 Chronicles 7:14', 'if my people, who are called by my name, will humble themselves, pray, seek my face, and turn from their wicked ways; then I will hear from heaven, will forgive their sin, and will heal their land.', 'Humble hearts and prayer bring healing.'),
(3, 21, 'Forgiveness', 'Ephesians 1:7', 'in whom we have our redemption through his blood, the forgiveness of our trespasses, according to the riches of his grace,', 'In Christ we have forgiveness through his grace.'),
(3, 22, 'Forgiveness', 'Proverbs 17:9', 'He who covers an offense promotes love; but he who repeats a matter separates best friends.', 'Love lets an offence go.'),
(3, 23, 'Forgiveness', 'Romans 12:19-21', 'Don’t seek revenge yourselves, beloved, but give place to God’s wrath. For it is written, “Vengeance belongs to me; I will repay, says the Lord.” Therefore “If your enemy is hungry, feed him. If he is thirsty, give him a drink; for in doing so, you will heap coals of fire on his head.” Don’t be overcome by evil, but overcome evil with good.', 'Overcome evil with good.'),
(3, 24, 'Forgiveness', 'Psalm 130:3-4', 'If you, Yah, kept a record of sins, Lord, who could stand? But there is forgiveness with you, therefore you are feared.', 'With God there is forgiveness.'),
(3, 25, 'Forgiveness', 'Daniel 9:9', 'To the Lord our God belong mercies and forgiveness; for we have rebelled against him.', 'Mercy and forgiveness belong to the Lord.'),
(3, 26, 'Forgiveness', 'Matthew 5:23-24', '“If therefore you are offering your gift at the altar, and there remember that your brother has anything against you, leave your gift there before the altar, and go your way. First be reconciled to your brother, and then come and offer your gift.', 'Make peace with others before you bring your gift.'),
(3, 27, 'Forgiveness', 'Luke 17:3-4', 'Be careful. If your brother sins against you, rebuke him. If he repents, forgive him. If he sins against you seven times in the day, and seven times returns, saying, ‘I repent,’ you shall forgive him.”', 'Keep forgiving those who turn back.'),
(3, 28, 'Forgiveness', 'Colossians 1:13-14', 'who delivered us out of the power of darkness, and translated us into the Kingdom of the Son of his love, in whom we have our redemption, the forgiveness of our sins.', 'You have been rescued and forgiven.'),
(3, 29, 'Forgiveness', 'Isaiah 55:7', 'Let the wicked forsake his way, and the unrighteous man his thoughts. Let him return to Yahweh, and he will have mercy on him, to our God, for he will freely pardon.', 'Return to God; he will freely pardon.'),
(3, 30, 'Forgiveness', 'Psalm 51:1-2', 'Have mercy on me, God, according to your loving kindness. According to the multitude of your tender mercies, blot out my transgressions. Wash me thoroughly from my iniquity. Cleanse me from my sin.', 'Have mercy on me, O God, and wash me clean.'),
(3, 31, 'Forgiveness', '2 Corinthians 5:18-19', 'But all things are of God, who reconciled us to himself through Jesus Christ, and gave to us the ministry of reconciliation; namely, that God was in Christ reconciling the world to himself, not reckoning to them their trespasses, and having committed to us the word of reconciliation.', 'God reconciles us and sends us to reconcile.'),
(4, 1, 'Hope', 'Romans 15:13', 'Now may the God of hope fill you with all joy and peace in believing, that you may abound in hope, in the power of the Holy Spirit.', 'May the God of hope fill you with joy and peace.'),
(4, 2, 'Hope', '1 Peter 1:3', 'Blessed be the God and Father of our Lord Jesus Christ, who according to his great mercy caused us to be born again to a living hope through the resurrection of Jesus Christ from the dead,', 'We have a living hope through the resurrection.'),
(4, 3, 'Hope', 'Hebrews 6:19', 'This hope we have as an anchor of the soul, a hope both sure and steadfast and entering into that which is within the veil;', 'Hope is an anchor for the soul.'),
(4, 4, 'Hope', 'Psalm 42:11', 'Why are you in despair, my soul? Why are you disturbed within me? Hope in God! For I shall still praise him, the saving help of my countenance, and my God.', 'When your soul is downcast, put your hope in God.'),
(4, 5, 'Hope', 'Lamentations 3:24-25', '“Yahweh is my portion,” says my soul. “Therefore I will hope in him.” Yahweh is good to those who wait for him, to the soul who seeks him.', 'The Lord is my portion; I will hope in him.'),
(4, 6, 'Hope', 'Romans 5:3-5', 'Not only this, but we also rejoice in our sufferings, knowing that suffering produces perseverance; and perseverance, proven character; and proven character, hope: and hope doesn’t disappoint us, because God’s love has been poured into our hearts through the Holy Spirit who was given to us.', 'Hard times grow a hope that does not disappoint.'),
(4, 7, 'Hope', 'Isaiah 40:31', 'but those who wait for Yahweh will renew their strength. They will mount up with wings like eagles. They will run, and not be weary. They will walk, and not faint.', 'Those who hope in the Lord renew their strength.'),
(4, 8, 'Hope', 'Psalm 39:7', 'Now, Lord, what do I wait for? My hope is in you.', 'My hope is in you, Lord.'),
(4, 9, 'Hope', 'John 11:25', 'Jesus said to her, “I am the resurrection and the life. He who believes in me will still live, even if he dies.', 'Jesus is the resurrection and the life.'),
(4, 10, 'Hope', 'Matthew 28:6', 'He is not here, for he has risen, just like he said. Come, see the place where the Lord was lying.', 'He is not here; he has risen.'),
(4, 11, 'Hope', '1 Corinthians 15:55-57', '“Death, where is your sting? Hades, where is your victory?” The sting of death is sin, and the power of sin is the law. But thanks be to God, who gives us the victory through our Lord Jesus Christ.', 'Death has lost its sting.'),
(4, 12, 'Hope', 'Romans 8:24-25', 'For we were saved in hope, but hope that is seen is not hope. For who hopes for that which he sees? But if we hope for that which we don’t see, we wait for it with patience.', 'We wait with patience for what we do not yet see.'),
(4, 13, 'Hope', 'Psalm 31:24', 'Be strong, and let your heart take courage, all you who hope in Yahweh.', 'Be strong and take heart, all who hope in the Lord.'),
(4, 14, 'Hope', 'Psalm 33:20-22', 'Our soul has waited for Yahweh. He is our help and our shield. For our heart rejoices in him, because we have trusted in his holy name. Let your loving kindness be on us, Yahweh, since we have hoped in you.', 'We wait for the Lord; he is our help.'),
(4, 15, 'Hope', 'Proverbs 23:18', 'Indeed surely there is a future hope, and your hope will not be cut off.', 'There is a future, and your hope will not be cut off.'),
(4, 16, 'Hope', 'Hebrews 10:23', 'let’s hold fast the confession of our hope without wavering; for he who promised is faithful.', 'Hold on to hope; God keeps his promises.'),
(4, 17, 'Hope', 'Psalm 62:5', 'My soul, wait in silence for God alone, for my expectation is from him.', 'Find rest, my soul; my hope comes from him.'),
(4, 18, 'Hope', 'Titus 2:13', 'looking for the blessed hope and appearing of the glory of our great God and Savior, Jesus Christ,', 'We wait for the blessed hope of Christ''s return.'),
(4, 19, 'Hope', 'Revelation 21:4', 'He will wipe away every tear from their eyes. Death will be no more; neither will there be mourning, nor crying, nor pain, any more. The first things have passed away.”', 'One day God will wipe away every tear.'),
(4, 20, 'Hope', '1 Peter 1:21', 'who through him are believers in God, who raised him from the dead, and gave him glory, so that your faith and hope might be in God.', 'Your faith and hope are in God.'),
(4, 21, 'Hope', 'Psalm 130:5', 'I wait for Yahweh. My soul waits. I hope in his word.', 'I wait for the Lord; I hope in his word.'),
(4, 22, 'Hope', 'Micah 7:7', 'But as for me, I will look to Yahweh. I will wait for the God of my salvation. My God will hear me.', 'I will watch in hope for the Lord.'),
(4, 23, 'Hope', 'Isaiah 61:3', 'to provide for those who mourn in Zion, to give to them a garland for ashes, the oil of joy for mourning, the garment of praise for the spirit of heaviness, that they may be called trees of righteousness, the planting of Yahweh, that he may be glorified.', 'God gives beauty for ashes.'),
(4, 24, 'Hope', '2 Corinthians 4:16-18', 'Therefore we don’t faint, but though our outward man is decaying, yet our inward man is renewed day by day. For our light affliction, which is for the moment, works for us more and more exceedingly an eternal weight of glory, while we don’t look at the things which are seen, but at the things which are not seen. For the things which are seen are temporal, but the things which are not seen are eternal.', 'Do not lose heart; what is unseen is eternal.'),
(4, 25, 'Hope', 'Romans 8:18', 'For I consider that the sufferings of this present time are not worthy to be compared with the glory which will be revealed toward us.', 'Today''s troubles are small next to the glory to come.'),
(4, 26, 'Hope', 'Psalm 146:5', 'Happy is he who has the God of Jacob for his help, whose hope is in Yahweh, his God:', 'Blessed is the one whose hope is in the Lord.'),
(4, 27, 'Hope', 'Colossians 1:27', 'to whom God was pleased to make known what are the riches of the glory of this mystery among the Gentiles, which is Christ in you, the hope of glory.', 'Christ in you is the hope of glory.'),
(4, 28, 'Hope', 'Joel 2:25', 'I will restore to you the years that the swarming locust has eaten, the great locust, the grasshopper, and the caterpillar, my great army, which I sent among you.', 'God can restore the years that were lost.'),
(4, 29, 'Hope', 'Psalm 71:14', 'But I will always hope, and will add to all of your praise.', 'I will always have hope and keep praising.'),
(4, 30, 'Hope', '1 Thessalonians 4:13-14', 'But we don’t want you to be ignorant, brothers, concerning those who have fallen asleep, so that you don’t grieve like the rest, who have no hope. For if we believe that Jesus died and rose again, even so God will bring with him those who have fallen asleep in Jesus.', 'We grieve, but not without hope.'),
(5, 1, 'Faith', 'Hebrews 11:1', 'Now faith is assurance of things hoped for, proof of things not seen.', 'Faith is being sure of what we hope for.'),
(5, 2, 'Faith', 'Proverbs 3:5-6', 'Trust in Yahweh with all your heart, and don’t lean on your own understanding. In all your ways acknowledge him, and he will make your paths straight.', 'Trust God with all your heart; he will make your path straight.'),
(5, 3, 'Faith', 'Hebrews 11:6', 'Without faith it is impossible to be well pleasing to him, for he who comes to God must believe that he exists, and that he is a rewarder of those who seek him.', 'God rewards those who seek him.'),
(5, 4, 'Faith', 'Romans 10:17', 'So faith comes by hearing, and hearing by the word of God.', 'Faith grows by hearing God''s word.'),
(5, 5, 'Faith', 'Mark 11:22-24', 'Jesus answered them, “Have faith in God. For most certainly I tell you, whoever may tell this mountain, ‘Be taken up and cast into the sea,’ and doesn’t doubt in his heart, but believes that what he says is happening; he shall have whatever he says. Therefore I tell you, all things whatever you pray and ask for, believe that you have received them, and you shall have them.', 'Have faith in God and pray believing.'),
(5, 6, 'Faith', '2 Corinthians 5:7', 'for we walk by faith, not by sight.', 'We walk by faith, not by sight.'),
(5, 7, 'Faith', 'Matthew 17:20', 'He said to them, “Because of your unbelief. For most certainly I tell you, if you have faith as a grain of mustard seed, you will tell this mountain, ‘Move from here to there,’ and it will move; and nothing will be impossible for you.', 'Faith as small as a mustard seed can move mountains.'),
(5, 8, 'Faith', 'Galatians 2:20', 'I have been crucified with Christ, and it is no longer I who live, but Christ lives in me. That life which I now live in the flesh, I live by faith in the Son of God, who loved me, and gave himself up for me.', 'I live by faith in the Son of God who loves me.'),
(5, 9, 'Faith', 'James 1:2-3', 'Count it all joy, my brothers, when you fall into various temptations, knowing that the testing of your faith produces endurance.', 'Testing grows a faith that endures.'),
(5, 10, 'Faith', 'Mark 9:24', 'Immediately the father of the child cried out with tears, “I believe. Help my unbelief!”', '"I believe; help my unbelief" is a prayer God hears.'),
(5, 11, 'Faith', 'Romans 1:17', 'For in it is revealed God’s righteousness from faith to faith. As it is written, “But the righteous shall live by faith.”', 'The righteous will live by faith.'),
(5, 12, 'Faith', '1 Peter 1:8-9', 'whom, not having known, you love. In him, though now you don’t see him, yet believing, you rejoice greatly with joy that is unspeakable and full of glory, receiving the result of your faith, the salvation of your souls.', 'We love him though we have not seen him.'),
(5, 13, 'Faith', 'John 20:29', 'Jesus said to him, “Because you have seen me, you have believed. Blessed are those who have not seen, and have believed.”', 'Blessed are those who believe without seeing.'),
(5, 14, 'Faith', 'Psalm 56:3-4', 'When I am afraid, I will put my trust in you. In God, I praise his word. In God, I put my trust. I will not be afraid. What can flesh do to me?', 'When I am afraid, I will trust in you.'),
(5, 15, 'Faith', 'Psalm 9:10', 'Those who know your name will put their trust in you, for you, Yahweh, have not forsaken those who seek you.', 'God never forsakes those who seek him.'),
(5, 16, 'Faith', 'Deuteronomy 7:9', 'Know therefore that Yahweh your God himself is God, the faithful God, who keeps covenant and loving kindness with them who love him and keep his commandments to a thousand generations,', 'Our God is faithful to a thousand generations.'),
(5, 17, 'Faith', 'Hebrews 11:8', 'By faith, Abraham, when he was called, obeyed to go out to the place which he was to receive for an inheritance. He went out, not knowing where he went.', 'Abraham stepped out without knowing where he was going.'),
(5, 18, 'Faith', 'Romans 4:20-21', 'Yet, looking to the promise of God, he didn’t waver through unbelief, but grew strong through faith, giving glory to God, and being fully assured that what he had promised, he was also able to perform.', 'God is able to do what he has promised.'),
(5, 19, 'Faith', '1 John 5:4', 'For whatever is born of God overcomes the world. This is the victory that has overcome the world: your faith.', 'Our faith is the victory that overcomes the world.'),
(5, 20, 'Faith', 'Matthew 21:22', 'All things, whatever you ask in prayer, believing, you will receive.”', 'Bring your requests to God in faith.'),
(5, 21, 'Faith', 'Psalm 20:7', 'Some trust in chariots, and some in horses, but we trust in the name of Yahweh our God.', 'Some trust in chariots; we trust in the Lord.'),
(5, 22, 'Faith', 'Jeremiah 17:7-8', '“Blessed is the man who trusts in Yahweh, and whose confidence is in Yahweh. For he will be as a tree planted by the waters, who spreads out its roots by the river, and will not fear when heat comes, but its leaf will be green, and will not be concerned in the year of drought. It won’t cease from yielding fruit.', 'Those who trust God are like trees by water.'),
(5, 23, 'Faith', 'Ephesians 6:16', 'above all, taking up the shield of faith, with which you will be able to quench all the fiery darts of the evil one.', 'Faith is a shield against every fiery dart.'),
(5, 24, 'Faith', '2 Timothy 4:7', 'I have fought the good fight. I have finished the course. I have kept the faith.', 'Finish the race and keep the faith.'),
(5, 25, 'Faith', 'Luke 1:45', 'Blessed is she who believed, for there will be a fulfillment of the things which have been spoken to her from the Lord!”', 'Blessed is she who believed God''s word.'),
(5, 26, 'Faith', 'James 2:17', 'Even so faith, if it has no works, is dead in itself.', 'Living faith shows itself in action.'),
(5, 27, 'Faith', 'Habakkuk 3:17-18', 'For though the fig tree doesn’t flourish, nor fruit be in the vines; the labor of the olive fails, the fields yield no food; the flocks are cut off from the fold, and there is no herd in the stalls: yet I will rejoice in Yahweh. I will be joyful in the God of my salvation!', 'Even when nothing grows, I will rejoice in God.'),
(5, 28, 'Faith', 'Mark 5:34', 'He said to her, “Daughter, your faith has made you well. Go in peace, and be cured of your disease.”', 'Your faith has made you well; go in peace.'),
(5, 29, 'Faith', '1 Corinthians 16:13', 'Watch! Stand firm in the faith! Be courageous! Be strong!', 'Stay alert and stand firm in the faith.'),
(5, 30, 'Faith', 'Psalm 28:7', 'Yahweh is my strength and my shield. My heart has trusted in him, and I am helped. Therefore my heart greatly rejoices. With my song I will thank him.', 'My heart trusts in him, and I am helped.'),
(5, 31, 'Faith', '2 Thessalonians 3:3', 'But the Lord is faithful, who will establish you and guard you from the evil one.', 'The Lord is faithful; he will strengthen you.'),
(6, 1, 'Peace', 'John 14:27', 'Peace I leave with you. My peace I give to you; not as the world gives, I give to you. Don’t let your heart be troubled, neither let it be fearful.', 'Jesus gives a peace the world cannot give.'),
(6, 2, 'Peace', 'Philippians 4:6-7', 'In nothing be anxious, but in everything, by prayer and petition with thanksgiving, let your requests be made known to God. And the peace of God, which surpasses all understanding, will guard your hearts and your thoughts in Christ Jesus.', 'Pray instead of worry, and his peace will guard you.'),
(6, 3, 'Peace', 'Isaiah 26:3', 'You will keep whoever’s mind is steadfast in perfect peace, because he trusts in you.', 'Perfect peace for the mind fixed on God.'),
(6, 4, 'Peace', 'Numbers 6:24-26', '‘Yahweh bless you, and keep you. Yahweh make his face to shine on you, and be gracious to you. Yahweh lift up his face toward you, and give you peace.’', 'The Lord bless you and give you peace.'),
(6, 5, 'Peace', 'John 16:33', 'I have told you these things, that in me you may have peace. In the world you have trouble; but cheer up! I have overcome the world.”', 'In this world there is trouble, but in Jesus there is peace.'),
(6, 6, 'Peace', 'Romans 5:1', 'Being therefore justified by faith, we have peace with God through our Lord Jesus Christ;', 'We have peace with God through Jesus.'),
(6, 7, 'Peace', 'Colossians 3:15', 'And let the peace of God rule in your hearts, to which also you were called in one body, and be thankful.', 'Let the peace of Christ rule your heart.'),
(6, 8, 'Peace', 'Psalm 4:8', 'In peace I will both lay myself down and sleep, for you, Yahweh alone, make me live in safety.', 'Lie down and sleep in peace.'),
(6, 9, 'Peace', 'Matthew 5:9', 'Blessed are the peacemakers, for they shall be called children of God.', 'Blessed are the peacemakers.'),
(6, 10, 'Peace', '2 Thessalonians 3:16', 'Now may the Lord of peace himself give you peace at all times in all ways. The Lord be with you all.', 'The Lord of peace gives peace at all times.'),
(6, 11, 'Peace', 'Isaiah 9:6', 'For a child is born to us. A son is given to us; and the government will be on his shoulders. His name will be called Wonderful Counselor, Mighty God, Everlasting Father, Prince of Peace.', 'Jesus is the Prince of Peace.'),
(6, 12, 'Peace', 'Psalm 29:11', 'Yahweh will give strength to his people. Yahweh will bless his people with peace.', 'The Lord blesses his people with peace.'),
(6, 13, 'Peace', 'Romans 8:6', 'For the mind of the flesh is death, but the mind of the Spirit is life and peace;', 'A mind led by the Spirit is life and peace.'),
(6, 14, 'Peace', 'Psalm 46:10', '“Be still, and know that I am God. I will be exalted among the nations. I will be exalted in the earth.”', 'Be still, and know that he is God.'),
(6, 15, 'Peace', 'Isaiah 32:17', 'The work of righteousness will be peace, and the effect of righteousness, quietness and confidence forever.', 'Right living brings quietness and trust.'),
(6, 16, 'Peace', 'Psalm 34:14', 'Depart from evil, and do good. Seek peace, and pursue it.', 'Seek peace and pursue it.'),
(6, 17, 'Peace', 'Proverbs 14:30', 'The life of the body is a heart at peace, but envy rots the bones.', 'A peaceful heart gives life to the body.'),
(6, 18, 'Peace', 'Ephesians 2:14', 'For he is our peace, who made both one, and broke down the middle wall of separation,', 'Christ himself is our peace.'),
(6, 19, 'Peace', 'Isaiah 54:10', 'For the mountains may depart, and the hills be removed; but my loving kindness will not depart from you, and my covenant of peace will not be removed,” says Yahweh who has mercy on you.', 'God''s covenant of peace will not be shaken.'),
(6, 20, 'Peace', 'Psalm 119:165', 'Those who love your law have great peace. Nothing causes them to stumble.', 'Great peace comes to those who love God''s word.'),
(6, 21, 'Peace', 'Romans 12:18', 'If it is possible, as much as it is up to you, be at peace with all men.', 'As far as it depends on you, live at peace.'),
(6, 22, 'Peace', '1 Peter 5:7', 'casting all your worries on him, because he cares for you.', 'Cast your worries on him; he cares for you.'),
(6, 23, 'Peace', 'Matthew 6:34', 'Therefore don’t be anxious for tomorrow, for tomorrow will be anxious for itself. Each day’s own evil is sufficient.', 'Don''t carry tomorrow''s worries today.'),
(6, 24, 'Peace', 'Psalm 85:8', 'I will hear what God, Yahweh, will speak, for he will speak peace to his people, his saints; but let them not turn again to folly.', 'Listen; God speaks peace to his people.'),
(6, 25, 'Peace', 'Hebrews 12:14', 'Follow after peace with all men, and the sanctification without which no man will see the Lord,', 'Make every effort to live in peace.'),
(6, 26, 'Peace', 'Mark 4:39', 'He awoke, and rebuked the wind, and said to the sea, “Peace! Be still!” The wind ceased, and there was a great calm.', 'Jesus can say to any storm, "Peace, be still."'),
(6, 27, 'Peace', 'Isaiah 55:12', 'For you shall go out with joy, and be led out with peace. The mountains and the hills will break out before you into singing; and all the trees of the fields will clap their hands.', 'Go out in joy and be led in peace.'),
(6, 28, 'Peace', 'James 3:18', 'Now the fruit of righteousness is sown in peace by those who make peace.', 'Peacemakers sow a harvest of goodness.'),
(6, 29, 'Peace', 'Psalm 37:11', 'But the humble shall inherit the land, and shall delight themselves in the abundance of peace.', 'The humble will enjoy great peace.'),
(6, 30, 'Peace', 'Philippians 4:8-9', 'Finally, brothers, whatever things are true, whatever things are honorable, whatever things are just, whatever things are pure, whatever things are lovely, whatever things are of good report: if there is any virtue and if there is any praise, think about these things. The things which you learned, received, heard, and saw in me: do these things, and the God of peace will be with you.', 'Think on what is good; the God of peace is with you.'),
(7, 1, 'Courage', 'Joshua 1:9', 'Haven’t I commanded you? Be strong and courageous. Don’t be afraid. Don’t be dismayed, for Yahweh your God is with you wherever you go.”', 'Be strong and courageous; God is with you.'),
(7, 2, 'Courage', 'Isaiah 41:10', 'Don’t you be afraid, for I am with you. Don’t be dismayed, for I am your God. I will strengthen you. Yes, I will help you. Yes, I will uphold you with the right hand of my righteousness.', 'Do not fear; God will strengthen and hold you.'),
(7, 3, 'Courage', 'Deuteronomy 31:6', 'Be strong and courageous. Don’t be afraid or scared of them; for Yahweh your God himself is who goes with you. He will not fail you nor forsake you.”', 'He will never leave you or forsake you.'),
(7, 4, 'Courage', 'Psalm 27:1', 'Yahweh is my light and my salvation. Whom shall I fear? Yahweh is the strength of my life. Of whom shall I be afraid?', 'The Lord is my light; whom shall I fear?'),
(7, 5, 'Courage', '2 Timothy 1:7', 'For God didn’t give us a spirit of fear, but of power, love, and self-control.', 'God gives a spirit of power, love and self-control.'),
(7, 6, 'Courage', 'Psalm 23:4', 'Even though I walk through the valley of the shadow of death, I will fear no evil, for you are with me. Your rod and your staff, they comfort me.', 'Even in the darkest valley, you are with me.'),
(7, 7, 'Courage', 'Isaiah 40:29', 'He gives power to the weak. He increases the strength of him who has no might.', 'He gives strength to the weary.'),
(7, 8, 'Courage', 'Philippians 4:13', 'I can do all things through Christ, who strengthens me.', 'I can do all things through Christ who strengthens me.'),
(7, 9, 'Courage', '1 Chronicles 28:20', 'David said to Solomon his son, “Be strong and courageous, and do it. Don’t be afraid, nor be dismayed; for Yahweh God, even my God, is with you. He will not fail you, nor forsake you, until all the work for the service of Yahweh’s house is finished.', 'Be strong, take courage, and do the work.'),
(7, 10, 'Courage', 'Psalm 118:6', 'Yahweh is on my side. I will not be afraid. What can man do to me?', 'The Lord is with me; I will not fear.'),
(7, 11, 'Courage', 'Isaiah 43:2', 'When you pass through the waters, I will be with you, and through the rivers, they will not overflow you. When you walk through the fire, you will not be burned, and flame will not scorch you.', 'Through deep waters, God goes with you.'),
(7, 12, 'Courage', 'Psalm 46:1-2', 'God is our refuge and strength, a very present help in trouble. Therefore we won’t be afraid, though the earth changes, though the mountains are shaken into the heart of the seas;', 'God is our refuge and strength, an ever-present help.'),
(7, 13, 'Courage', 'Ephesians 6:10', 'Finally, be strong in the Lord, and in the strength of his might.', 'Be strong in the Lord and his mighty power.'),
(7, 14, 'Courage', 'Romans 8:31', 'What then shall we say about these things? If God is for us, who can be against us?', 'If God is for us, who can be against us?'),
(7, 15, 'Courage', 'Hebrews 13:6', 'So that with good courage we say, “The Lord is my helper. I will not fear. What can man do to me?”', 'The Lord is my helper; I will not be afraid.'),
(7, 16, 'Courage', 'Daniel 3:17-18', 'If it happens, our God whom we serve is able to deliver us from the burning fiery furnace; and he will deliver us out of your hand, O king. But if not, let it be known to you, O king, that we will not serve your gods or worship the golden image which you have set up.”', 'Courage trusts God even if the answer is "not yet".'),
(7, 17, 'Courage', '1 Samuel 17:45', 'Then David said to the Philistine, “You come to me with a sword, with a spear, and with a javelin; but I come to you in the name of Yahweh of Armies, the God of the armies of Israel, whom you have defied.', 'Face your giants in the name of the Lord.'),
(7, 18, 'Courage', 'Psalm 138:3', 'In the day that I called, you answered me. You encouraged me with strength in my soul.', 'When I called, you made me bold.'),
(7, 19, 'Courage', 'Acts 4:29', 'Now, Lord, look at their threats, and grant to your servants to speak your word with all boldness,', 'Lord, give us boldness to speak your word.'),
(7, 20, 'Courage', 'Exodus 14:14', 'Yahweh will fight for you, and you shall be still.”', 'The Lord will fight for you; be still.'),
(7, 21, 'Courage', 'Isaiah 12:2', 'Behold, God is my salvation. I will trust, and will not be afraid; for Yah, Yahweh, is my strength and song; and he has become my salvation.”', 'I will trust and not be afraid.'),
(7, 22, 'Courage', 'Matthew 14:27', 'But immediately Jesus spoke to them, saying, “Cheer up! It is I! Don’t be afraid.”', 'Take heart; it is Jesus. Do not be afraid.'),
(7, 23, 'Courage', 'Proverbs 28:1', 'The wicked flee when no one pursues; but the righteous are as bold as a lion.', 'The righteous are as bold as a lion.'),
(7, 24, 'Courage', 'Psalm 18:32-33', 'the God who arms me with strength, and makes my way perfect? He makes my feet like deer’s feet, and sets me on my high places.', 'God arms me with strength and sets me on high places.'),
(7, 25, 'Courage', 'Habakkuk 3:19', 'Yahweh, the Lord, is my strength. He makes my feet like deer’s feet, and enables me to go in high places. For the music director, on my stringed instruments.', 'God makes my feet sure like a deer''s.'),
(7, 26, 'Courage', '2 Chronicles 20:15', 'and he said, “Listen, all Judah, and you inhabitants of Jerusalem, and you, king Jehoshaphat. Yahweh says to you, ‘Don’t be afraid, and don’t be dismayed because of this great multitude; for the battle is not yours, but God’s.', 'The battle is not yours but God''s.'),
(7, 27, 'Courage', 'Psalm 73:26', 'My flesh and my heart fails, but God is the strength of my heart and my portion forever.', 'When I fail, God is the strength of my heart.'),
(7, 28, 'Courage', 'Haggai 2:4', 'Yet now be strong, Zerubbabel,’ says Yahweh. ‘Be strong, Joshua, son of Jehozadak, the high priest. Be strong, all you people of the land,’ says Yahweh, ‘and work, for I am with you,’ says Yahweh of Armies.', 'Be strong and work, for I am with you.'),
(7, 29, 'Courage', 'Psalm 112:7', 'He will not be afraid of evil news. His heart is steadfast, trusting in Yahweh.', 'A heart that trusts God does not fear bad news.'),
(7, 30, 'Courage', 'Isaiah 35:4', 'Tell those who have a fearful heart, “Be strong! Don’t be afraid! Behold, your God will come with vengeance, God’s retribution. He will come and save you.', 'Say to anxious hearts: be strong, do not fear.'),
(7, 31, 'Courage', 'Matthew 19:26', 'Looking at them, Jesus said, “With men this is impossible, but with God all things are possible.”', 'With God all things are possible.'),
(8, 1, 'Rest', 'Matthew 11:28-30', '“Come to me, all you who labor and are heavily burdened, and I will give you rest. Take my yoke upon you, and learn from me, for I am gentle and humble in heart; and you will find rest for your souls. For my yoke is easy, and my burden is light.”', 'Come to Jesus, all who are weary; he gives rest.'),
(8, 2, 'Rest', 'Psalm 23:1-3', 'Yahweh is my shepherd: I shall lack nothing. He makes me lie down in green pastures. He leads me beside still waters. He restores my soul. He guides me in the paths of righteousness for his name’s sake.', 'He leads me beside still waters and restores my soul.'),
(8, 3, 'Rest', 'Exodus 33:14', 'He said, “My presence will go with you, and I will give you rest.”', 'God''s presence goes with you, and he gives you rest.'),
(8, 4, 'Rest', 'Psalm 62:1-2', 'My soul rests in God alone. My salvation is from him. He alone is my rock, my salvation, and my fortress. I will never be greatly shaken.', 'My soul finds rest in God alone.'),
(8, 5, 'Rest', 'Genesis 2:2-3', 'On the seventh day God finished his work which he had done; and he rested on the seventh day from all his work which he had done. God blessed the seventh day, and made it holy, because he rested in it from all his work of creation which he had done.', 'Even God rested and called the day holy.'),
(8, 6, 'Rest', 'Mark 6:31', 'He said to them, “You come apart into a deserted place, and rest awhile.” For there were many coming and going, and they had no leisure so much as to eat.', 'Come away to a quiet place and rest a while.'),
(8, 7, 'Rest', 'Psalm 127:2', 'It is vain for you to rise up early, to stay up late, eating the bread of toil, for he gives sleep to his loved ones.', 'God gives sleep to those he loves.'),
(8, 8, 'Rest', 'Isaiah 30:15', 'For thus said the Lord Yahweh, the Holy One of Israel, “You will be saved in returning and rest. Your strength will be in quietness and in confidence.” You refused,', 'In quietness and trust is your strength.'),
(8, 9, 'Rest', 'Hebrews 4:9-10', 'There remains therefore a Sabbath rest for the people of God. For he who has entered into his rest has himself also rested from his works, as God did from his.', 'A Sabbath rest remains for God''s people.'),
(8, 10, 'Rest', 'Psalm 116:7', 'Return to your rest, my soul, for Yahweh has dealt bountifully with you.', 'Return to your rest, my soul; God has been good.'),
(8, 11, 'Rest', 'Jeremiah 6:16', 'Yahweh says, “Stand in the ways and see, and ask for the old paths, ‘Where is the good way?’ and walk in it, and you will find rest for your souls. But they said, ‘We will not walk in it.’', 'Walk in the good way and find rest for your soul.'),
(8, 12, 'Rest', 'Psalm 91:1', 'He who dwells in the secret place of the Most High will rest in the shadow of the Almighty.', 'Rest in the shadow of the Almighty.'),
(8, 13, 'Rest', 'Exodus 20:8-10', '“Remember the Sabbath day, to keep it holy. You shall labor six days, and do all your work, but the seventh day is a Sabbath to Yahweh your God. You shall not do any work in it, you, nor your son, nor your daughter, your male servant, nor your female servant, nor your livestock, nor your stranger who is within your gates;', 'Remember the Sabbath and keep it holy.'),
(8, 14, 'Rest', 'Isaiah 40:28', 'Haven’t you known? Haven’t you heard? The everlasting God, Yahweh, the Creator of the ends of the earth, doesn’t faint. He isn’t weary. His understanding is unsearchable.', 'God never grows tired or weary.'),
(8, 15, 'Rest', 'Psalm 3:5', 'I laid myself down and slept. I awakened; for Yahweh sustains me.', 'I lie down and sleep; I wake, because God sustains me.'),
(8, 16, 'Rest', 'Proverbs 3:24', 'When you lie down, you will not be afraid. Yes, you will lie down, and your sleep will be sweet.', 'When you lie down, your sleep will be sweet.'),
(8, 17, 'Rest', 'Matthew 6:26', 'See the birds of the sky, that they don’t sow, neither do they reap, nor gather into barns. Your heavenly Father feeds them. Aren’t you of much more value than they?', 'Look at the birds; your Father feeds them.'),
(8, 18, 'Rest', 'Psalm 131:2', 'Surely I have stilled and quieted my soul, like a weaned child with his mother, like a weaned child is my soul within me.', 'I have calmed and quieted my soul.'),
(8, 19, 'Rest', 'Psalm 37:7', 'Rest in Yahweh, and wait patiently for him. Don’t fret because of him who prospers in his way, because of the man who makes wicked plots happen.', 'Be still before the Lord and wait patiently.'),
(8, 20, 'Rest', 'Isaiah 58:11', 'and Yahweh will guide you continually, satisfy your soul in dry places, and make your bones strong. You will be like a watered garden, and like a spring of water whose waters don’t fail.', 'God makes you like a well-watered garden.'),
(8, 21, 'Rest', 'Psalm 55:22', 'Cast your burden on Yahweh and he will sustain you. He will never allow the righteous to be moved.', 'Cast your burden on the Lord; he will sustain you.'),
(8, 22, 'Rest', 'Mark 2:27', 'He said to them, “The Sabbath was made for man, not man for the Sabbath.', 'The Sabbath was made for our good.'),
(8, 23, 'Rest', 'Jeremiah 31:25', 'For I have satiated the weary soul, and I have replenished every sorrowful soul.”', 'God refreshes the weary soul.'),
(8, 24, 'Rest', 'Psalm 121:3-4', 'He will not allow your foot to be moved. He who keeps you will not slumber. Behold, he who keeps Israel will neither slumber nor sleep.', 'The One who watches over you never sleeps.'),
(8, 25, 'Rest', 'Luke 10:41-42', 'Jesus answered her, “Martha, Martha, you are anxious and troubled about many things, but one thing is needed. Mary has chosen the good part, which will not be taken away from her.”', 'Like Mary, choose to sit at Jesus'' feet.'),
(8, 26, 'Rest', 'Ecclesiastes 4:6', 'Better is a handful, with quietness, than two handfuls with labor and chasing after wind.', 'Better one handful with quietness than two with striving.'),
(8, 27, 'Rest', 'Isaiah 32:18', 'My people will live in a peaceful habitation, in safe dwellings, and in quiet resting places,', 'God gives peaceful homes and quiet resting places.'),
(8, 28, 'Rest', 'Deuteronomy 33:12', 'About Benjamin he said, “The beloved of Yahweh will dwell in safety by him. He covers him all day long. He dwells between his shoulders.”', 'The one God loves rests secure in him.'),
(8, 29, 'Rest', 'Song of Songs 2:11-12', 'For behold, the winter is past. The rain is over and gone. The flowers appear on the earth. The time of the singing has come, and the voice of the turtledove is heard in our land.', 'The winter is past; a season of singing has come.'),
(8, 30, 'Rest', 'Matthew 8:24-26', 'Behold, a violent storm came up on the sea, so much that the boat was covered with the waves, but he was asleep. They came to him, and woke him up, saying, “Save us, Lord! We are dying!” He said to them, “Why are you fearful, O you of little faith?” Then he got up, rebuked the wind and the sea, and there was a great calm.', 'Jesus slept in the storm, and he calms the sea.'),
(8, 31, 'Rest', 'Psalm 95:6-7', 'Oh come, let’s worship and bow down. Let’s kneel before Yahweh, our Maker, for he is our God. We are the people of his pasture, and the sheep in his care. Today, oh that you would hear his voice!', 'We are the sheep of his pasture, cared for by him.'),
(9, 1, 'Wisdom', 'James 1:5', 'But if any of you lacks wisdom, let him ask of God, who gives to all liberally and without reproach, and it will be given to him.', 'If you lack wisdom, ask God; he gives generously.'),
(9, 2, 'Wisdom', 'Proverbs 2:6', 'For Yahweh gives wisdom. Out of his mouth comes knowledge and understanding.', 'Wisdom and understanding come from the Lord.'),
(9, 3, 'Wisdom', 'Proverbs 9:10', 'The fear of Yahweh is the beginning of wisdom. The knowledge of the Holy One is understanding.', 'Wisdom begins with honouring God.'),
(9, 4, 'Wisdom', 'Psalm 90:12', 'So teach us to count our days, that we may gain a heart of wisdom.', 'Teach us to count our days and gain a wise heart.'),
(9, 5, 'Wisdom', 'James 3:17', 'But the wisdom that is from above is first pure, then peaceful, gentle, reasonable, full of mercy and good fruits, without partiality, and without hypocrisy.', 'Wisdom from above is pure, peaceful and kind.'),
(9, 6, 'Wisdom', 'Proverbs 4:7', 'Wisdom is supreme. Get wisdom. Yes, though it costs all your possessions, get understanding.', 'Whatever else you get, get understanding.'),
(9, 7, 'Wisdom', 'Colossians 3:16', 'Let the word of Christ dwell in you richly; in all wisdom teaching and admonishing one another with psalms, hymns, and spiritual songs, singing with grace in your heart to the Lord.', 'Let Christ''s word live richly in you.'),
(9, 8, 'Wisdom', 'Proverbs 1:5', 'that the wise man may hear, and increase in learning; that the man of understanding may attain to sound counsel:', 'The wise keep listening and learning.'),
(9, 9, 'Wisdom', 'Psalm 119:105', 'Your word is a lamp to my feet, and a light for my path.', 'God''s word is a lamp for your feet.'),
(9, 10, 'Wisdom', 'Proverbs 12:15', 'The way of a fool is right in his own eyes, but he who is wise listens to counsel.', 'The wise listen to good advice.'),
(9, 11, 'Wisdom', 'Proverbs 15:1', 'A gentle answer turns away wrath, but a harsh word stirs up anger.', 'A gentle answer turns away anger.'),
(9, 12, 'Wisdom', 'Ecclesiastes 7:12', 'For wisdom is a defense, even as money is a defense; but the excellency of knowledge is that wisdom preserves the life of him who has it.', 'Wisdom protects and preserves life.'),
(9, 13, 'Wisdom', '1 Corinthians 1:25', 'because the foolishness of God is wiser than men, and the weakness of God is stronger than men.', 'God''s "foolishness" is wiser than human wisdom.'),
(9, 14, 'Wisdom', 'Proverbs 11:2', 'When pride comes, then comes shame, but with humility comes wisdom.', 'Wisdom walks with humility.'),
(9, 15, 'Wisdom', 'Proverbs 13:20', 'One who walks with wise men grows wise, but a companion of fools suffers harm.', 'Walk with the wise and grow wise.'),
(9, 16, 'Wisdom', 'Colossians 2:2-3', 'that their hearts may be comforted, they being knit together in love, and gaining all riches of the full assurance of understanding, that they may know the mystery of God, both of the Father and of Christ, in whom all the treasures of wisdom and knowledge are hidden.', 'All the treasures of wisdom are found in Christ.'),
(9, 17, 'Wisdom', 'Psalm 19:7', 'Yahweh’s law is perfect, restoring the soul. Yahweh’s covenant is sure, making wise the simple.', 'God''s word makes the simple wise.'),
(9, 18, 'Wisdom', 'Proverbs 16:16', 'How much better it is to get wisdom than gold! Yes, to get understanding is to be chosen rather than silver.', 'Wisdom is worth more than gold.'),
(9, 19, 'Wisdom', 'James 1:19', 'So, then, my beloved brothers, let every man be swift to hear, slow to speak, and slow to anger;', 'Be quick to listen and slow to speak.'),
(9, 20, 'Wisdom', 'Proverbs 18:15', 'The heart of the discerning gets knowledge. The ear of the wise seeks knowledge.', 'A wise heart keeps seeking knowledge.'),
(9, 21, 'Wisdom', 'Ephesians 5:15-16', 'Therefore watch carefully how you walk, not as unwise, but as wise, redeeming the time, because the days are evil.', 'Live wisely and make the most of your time.'),
(9, 22, 'Wisdom', 'Proverbs 27:17', 'Iron sharpens iron; so a man sharpens his friend’s countenance.', 'Iron sharpens iron; friends sharpen each other.'),
(9, 23, 'Wisdom', 'Daniel 2:20-21', 'Daniel answered, “Blessed be the name of God forever and ever; for wisdom and might are his. He changes the times and the seasons. He removes kings, and sets up kings. He gives wisdom to the wise, and knowledge to those who have understanding.', 'God gives wisdom to the wise.'),
(9, 24, 'Wisdom', '1 Kings 3:9', 'Give your servant therefore an understanding heart to judge your people, that I may discern between good and evil; for who is able to judge this great people of yours?”', 'Like Solomon, ask for an understanding heart.'),
(9, 25, 'Wisdom', 'Proverbs 4:23', 'Keep your heart with all diligence, for out of it is the wellspring of life.', 'Guard your heart; it shapes your life.'),
(9, 26, 'Wisdom', '2 Timothy 3:16-17', 'Every Scripture is God-breathed and profitable for teaching, for reproof, for correction, and for instruction in righteousness, that each person who belongs to God may be complete, thoroughly equipped for every good work.', 'Scripture equips us for every good work.'),
(9, 27, 'Wisdom', 'Proverbs 19:20', 'Listen to counsel and receive instruction, that you may be wise in your latter end.', 'Accept instruction and you will grow wise.'),
(9, 28, 'Wisdom', 'Matthew 7:24', '“Everyone therefore who hears these words of mine, and does them, I will liken him to a wise man, who built his house on a rock.', 'Build your life on the rock of Jesus'' words.'),
(9, 29, 'Wisdom', 'Psalm 25:4-5', 'Show me your ways, Yahweh. Teach me your paths. Guide me in your truth, and teach me, For you are the God of my salvation, I wait for you all day long.', 'Show me your ways, Lord, and teach me.'),
(9, 30, 'Wisdom', 'Proverbs 8:11', 'For wisdom is better than rubies. All the things that may be desired can’t be compared to it.', 'Wisdom is better than jewels.'),
(10, 1, 'Grace', 'Ephesians 2:8-9', 'for by grace you have been saved through faith, and that not of yourselves; it is the gift of God, not of works, that no one would boast.', 'You are saved by grace, a gift, not earned.'),
(10, 2, 'Grace', '2 Corinthians 12:9', 'He has said to me, “My grace is sufficient for you, for my power is made perfect in weakness.” Most gladly therefore I will rather glory in my weaknesses, that the power of Christ may rest on me.', 'God''s grace is enough; his power shows in weakness.'),
(10, 3, 'Grace', 'John 1:16', 'From his fullness we all received grace upon grace.', 'From his fullness we receive grace upon grace.'),
(10, 4, 'Grace', 'Titus 2:11', 'For the grace of God has appeared, bringing salvation to all men,', 'God''s grace has appeared for everyone.'),
(10, 5, 'Grace', 'Hebrews 4:16', 'Let’s therefore draw near with boldness to the throne of grace, that we may receive mercy and may find grace for help in time of need.', 'Come boldly to the throne of grace.'),
(10, 6, 'Grace', 'Romans 3:23-24', 'for all have sinned, and fall short of the glory of God; being justified freely by his grace through the redemption that is in Christ Jesus;', 'All fall short, and all can be made right by grace.'),
(10, 7, 'Grace', '2 Corinthians 9:8', 'And God is able to make all grace abound to you, that you, always having all sufficiency in everything, may abound to every good work.', 'God makes all grace overflow to you.'),
(10, 8, 'Grace', 'James 4:6', 'But he gives more grace. Therefore it says, “God resists the proud, but gives grace to the humble.”', 'God gives grace to the humble.'),
(10, 9, 'Grace', 'Romans 5:20', 'The law came in that the trespass might abound; but where sin abounded, grace abounded more exceedingly;', 'Where sin grew, grace grew even more.'),
(10, 10, 'Grace', '2 Peter 3:18', 'But grow in the grace and knowledge of our Lord and Savior Jesus Christ. To him be the glory both now and forever. Amen.', 'Keep growing in grace.'),
(10, 11, 'Grace', '1 Corinthians 15:10', 'But by the grace of God I am what I am. His grace which was given to me was not futile, but I worked more than all of them; yet not I, but the grace of God which was with me.', 'By God''s grace I am what I am.'),
(10, 12, 'Grace', 'Psalm 84:11', 'For Yahweh God is a sun and a shield. Yahweh will give grace and glory. He withholds no good thing from those who walk blamelessly.', 'The Lord gives grace and good things.'),
(10, 13, 'Grace', 'Romans 6:14', 'For sin will not have dominion over you. For you are not under law, but under grace.', 'You live under grace, not under law.'),
(10, 14, 'Grace', 'Titus 3:5', 'not by works of righteousness which we did ourselves, but according to his mercy, he saved us through the washing of regeneration and renewing by the Holy Spirit,', 'God saved us because of his mercy, not our deeds.'),
(10, 15, 'Grace', '2 Corinthians 8:9', 'For you know the grace of our Lord Jesus Christ, that though he was rich, yet for your sakes he became poor, that you through his poverty might become rich.', 'Jesus became poor so we could become rich.'),
(10, 16, 'Grace', 'Romans 11:6', 'And if by grace, then it is no longer of works; otherwise grace is no longer grace. But if it is of works, it is no longer grace; otherwise work is no longer work.', 'Grace is a gift, never a wage.'),
(10, 17, 'Grace', '1 Peter 5:10', 'But may the God of all grace, who called you to his eternal glory by Christ Jesus, after you have suffered a little while, perfect, establish, strengthen, and settle you.', 'The God of all grace will restore you.'),
(10, 18, 'Grace', 'Psalm 145:8-9', 'Yahweh is gracious, merciful, slow to anger, and of great loving kindness. Yahweh is good to all. His tender mercies are over all his works.', 'The Lord is gracious and good to all.'),
(10, 19, 'Grace', 'Hebrews 13:9', 'Don’t be carried away by various and strange teachings, for it is good that the heart be established by grace, not by food, through which those who were so occupied were not benefited.', 'Let your heart be strengthened by grace.'),
(10, 20, 'Grace', 'Acts 20:32', 'Now, brothers, I entrust you to God and to the word of his grace, which is able to build up, and to give you the inheritance among all those who are sanctified.', 'The word of his grace builds you up.'),
(10, 21, 'Grace', 'Colossians 4:6', 'Let your speech always be with grace, seasoned with salt, that you may know how you ought to answer each one.', 'Let your words be full of grace.'),
(10, 22, 'Grace', 'Romans 8:32', 'He who didn’t spare his own Son, but delivered him up for us all, how would he not also with him freely give us all things?', 'God, who gave his Son, will graciously give us all we need.'),
(10, 23, 'Grace', 'Exodus 34:6', 'Yahweh passed by before him, and proclaimed, “Yahweh! Yahweh, a merciful and gracious God, slow to anger, and abundant in loving kindness and truth,', 'The Lord is gracious, slow to anger, rich in love.'),
(10, 24, 'Grace', 'Isaiah 30:18', 'Therefore Yahweh will wait, that he may be gracious to you; and therefore he will be exalted, that he may have mercy on you, for Yahweh is a God of justice. Blessed are all those who wait for him.', 'The Lord waits to be gracious to you.'),
(10, 25, 'Grace', 'John 1:14', 'The Word became flesh, and lived among us. We saw his glory, such glory as of the one and only Son of the Father, full of grace and truth.', 'Jesus came full of grace and truth.'),
(10, 26, 'Grace', 'James 1:17', 'Every good gift and every perfect gift is from above, coming down from the Father of lights, with whom can be no variation, nor turning shadow.', 'Every good gift comes from the Father above.'),
(10, 27, 'Grace', 'Psalm 65:11', 'You crown the year with your bounty. Your carts overflow with abundance.', 'God crowns the year with his goodness.'),
(10, 28, 'Grace', 'Ruth 2:10', 'Then she fell on her face and bowed herself to the ground, and said to him, “Why have I found favor in your sight, that you should take knowledge of me, since I am a foreigner?”', 'Like Ruth, we find favour we did not earn.'),
(10, 29, 'Grace', 'Psalm 103:2-5', 'Praise Yahweh, my soul, and don’t forget all his benefits, who forgives all your sins, who heals all your diseases, who redeems your life from destruction, who crowns you with loving kindness and tender mercies, who satisfies your desire with good things, so that your youth is renewed like the eagle’s.', 'Do not forget all his benefits.'),
(10, 30, 'Grace', 'Matthew 10:8', 'Heal the sick, cleanse the lepers, and cast out demons. Freely you received, so freely give.', 'Freely you have received; freely give.'),
(10, 31, 'Grace', '2 Corinthians 13:14', 'The grace of the Lord Jesus Christ, God’s love, and the fellowship of the Holy Spirit be with you all. Amen.', 'The grace of the Lord Jesus be with you.'),
(11, 1, 'Thankfulness', '1 Thessalonians 5:16-18', 'Always rejoice. Pray without ceasing. In everything give thanks, for this is the will of God in Christ Jesus toward you.', 'Rejoice, pray and give thanks in all circumstances.'),
(11, 2, 'Thankfulness', 'Psalm 100:4-5', 'Enter into his gates with thanksgiving, and into his courts with praise. Give thanks to him, and bless his name. For Yahweh is good. His loving kindness endures forever, his faithfulness to all generations.', 'Enter his gates with thanksgiving.'),
(11, 3, 'Thankfulness', 'Psalm 107:1', 'Give thanks to Yahweh, for he is good, for his loving kindness endures forever.', 'Give thanks; the Lord is good.'),
(11, 4, 'Thankfulness', 'Colossians 3:17', 'Whatever you do, in word or in deed, do all in the name of the Lord Jesus, giving thanks to God the Father, through him.', 'Whatever you do, do it with thanks.'),
(11, 5, 'Thankfulness', 'Psalm 118:24', 'This is the day that Yahweh has made. We will rejoice and be glad in it!', 'This is the day the Lord has made; rejoice in it.'),
(11, 6, 'Thankfulness', 'Ephesians 5:20', 'giving thanks always concerning all things in the name of our Lord Jesus Christ, to God, even the Father;', 'Give thanks always, for everything.'),
(11, 7, 'Thankfulness', 'Psalm 9:1', 'I will give thanks to Yahweh with my whole heart. I will tell of all your marvelous works.', 'Give thanks with your whole heart.'),
(11, 8, 'Thankfulness', 'Colossians 2:6-7', 'As therefore you received Christ Jesus, the Lord, walk in him, rooted and built up in him, and established in the faith, even as you were taught, abounding in it in thanksgiving.', 'Rooted in Christ, overflow with thankfulness.'),
(11, 9, 'Thankfulness', 'Psalm 95:2', 'Let’s come before his presence with thanksgiving. Let’s extol him with songs!', 'Come into his presence with thanksgiving.'),
(11, 10, 'Thankfulness', '2 Corinthians 9:15', 'Now thanks be to God for his unspeakable gift!', 'Thank God for his gift beyond words.'),
(11, 11, 'Thankfulness', 'Psalm 30:11-12', 'You have turned my mourning into dancing for me. You have removed my sackcloth, and clothed me with gladness, to the end that my heart may sing praise to you, and not be silent. Yahweh my God, I will give thanks to you forever!', 'God turns mourning into dancing; give thanks forever.'),
(11, 12, 'Thankfulness', '1 Chronicles 16:34', 'Oh give thanks to Yahweh, for he is good, for his loving kindness endures forever.', 'Give thanks; his love endures forever.'),
(11, 13, 'Thankfulness', 'Hebrews 12:28', 'Therefore, receiving a Kingdom that can’t be shaken, let’s have grace, through which we serve God acceptably, with reverence and awe,', 'Be grateful for a kingdom that cannot be shaken.'),
(11, 14, 'Thankfulness', 'Luke 17:15-16', 'One of them, when he saw that he was healed, turned back, glorifying God with a loud voice. He fell on his face at Jesus’ feet, giving him thanks; and he was a Samaritan.', 'Be the one who comes back to say thank you.'),
(11, 15, 'Thankfulness', 'Psalm 69:30', 'I will praise the name of God with a song, and will magnify him with thanksgiving.', 'Honour God with songs of thanks.'),
(11, 16, 'Thankfulness', 'Colossians 4:2', 'Continue steadfastly in prayer, watching in it with thanksgiving,', 'Keep praying, watchful and thankful.'),
(11, 17, 'Thankfulness', 'Psalm 103:1', 'Praise Yahweh, my soul! All that is within me, praise his holy name!', 'Bless the Lord, O my soul.'),
(11, 18, 'Thankfulness', 'Psalm 34:1', 'I will bless Yahweh at all times. His praise will always be in my mouth.', 'Praise God at all times.'),
(11, 19, 'Thankfulness', 'Daniel 2:23', 'I thank you, and praise you, you God of my fathers, who have given me wisdom and might, and have now made known to me what we desired of you; for you have made known to us the king’s matter.”', 'Thank God for the wisdom and strength he gives.'),
(11, 20, 'Thankfulness', 'Psalm 92:1-2', 'It is a good thing to give thanks to Yahweh, to sing praises to your name, Most High, to proclaim your loving kindness in the morning, and your faithfulness every night,', 'It is good to give thanks morning and night.'),
(11, 21, 'Thankfulness', 'John 6:11', 'Jesus took the loaves; and having given thanks, he distributed to the disciples, and the disciples to those who were sitting down; likewise also of the fish as much as they desired.', 'Jesus gave thanks, and there was more than enough.'),
(11, 22, 'Thankfulness', 'Psalm 7:17', 'I will give thanks to Yahweh according to his righteousness, and will sing praise to the name of Yahweh Most High.', 'Thank God for his goodness and justice.'),
(11, 23, 'Thankfulness', '2 Corinthians 4:15', 'For all things are for your sakes, that the grace, being multiplied through the many, may cause the thanksgiving to abound to the glory of God.', 'Grace spreads and thanksgiving grows.'),
(11, 24, 'Thankfulness', 'Psalm 50:23', 'Whoever offers the sacrifice of thanksgiving glorifies me, and prepares his way so that I will show God’s salvation to him.”', 'A thankful heart honours God.'),
(11, 25, 'Thankfulness', 'Philippians 1:3', 'I thank my God whenever I remember you,', 'Thank God for the people in your life.'),
(11, 26, 'Thankfulness', 'Psalm 126:3', 'Yahweh has done great things for us, and we are glad.', 'The Lord has done great things for us.'),
(11, 27, 'Thankfulness', 'Jonah 2:9', 'But I will sacrifice to you with the voice of thanksgiving. I will pay that which I have vowed. Salvation belongs to Yahweh.”', 'Even in hard places, offer thanks.'),
(11, 28, 'Thankfulness', 'Revelation 7:12', 'saying, “Amen! Blessing, glory, wisdom, thanksgiving, honor, power, and might, be to our God forever and ever! Amen.”', 'Blessing, glory and thanks belong to God.'),
(11, 29, 'Thankfulness', 'Psalm 147:7', 'Sing to Yahweh with thanksgiving. Sing praises on the harp to our God,', 'Sing to the Lord with thanks.'),
(11, 30, 'Thankfulness', 'Psalm 150:6', 'Let everything that has breath praise Yah! Praise Yah!', 'Let everything that has breath praise the Lord.'),
(12, 1, 'Joy', 'Luke 2:10-11', 'The angel said to them, “Don’t be afraid, for behold, I bring you good news of great joy which will be to all the people. For there is born to you today, in David’s city, a Savior, who is Christ the Lord.', 'Good news of great joy for all people.'),
(12, 2, 'Joy', 'Psalm 16:11', 'You will show me the path of life. In your presence is fullness of joy. In your right hand there are pleasures forever more.', 'In God''s presence there is fullness of joy.'),
(12, 3, 'Joy', 'Nehemiah 8:10', 'Then he said to them, “Go your way. Eat the fat, drink the sweet, and send portions to him for whom nothing is prepared, for today is holy to our Lord. Don’t be grieved, for the joy of Yahweh is your strength.”', 'The joy of the Lord is your strength.'),
(12, 4, 'Joy', 'John 15:11', 'I have spoken these things to you, that my joy may remain in you, and that your joy may be made full.', 'Jesus wants his joy to be complete in you.'),
(12, 5, 'Joy', 'Psalm 30:5', 'For his anger is but for a moment. His favor is for a lifetime. Weeping may stay for the night, but joy comes in the morning.', 'Weeping may last the night, but joy comes in the morning.'),
(12, 6, 'Joy', 'Isaiah 9:2', 'The people who walked in darkness have seen a great light. The light has shined on those who lived in the land of the shadow of death.', 'People in darkness have seen a great light.'),
(12, 7, 'Joy', 'Philippians 4:4', 'Rejoice in the Lord always! Again I will say, “Rejoice!”', 'Rejoice in the Lord always.'),
(12, 8, 'Joy', 'Psalm 126:5', 'Those who sow in tears will reap in joy.', 'Those who sow in tears will reap with joy.'),
(12, 9, 'Joy', 'Luke 1:46-47', 'Mary said, “My soul magnifies the Lord. My spirit has rejoiced in God my Savior,', 'My soul magnifies the Lord.'),
(12, 10, 'Joy', 'Isaiah 7:14', 'Therefore the Lord himself will give you a sign. Behold, the virgin will conceive, and bear a son, and shall call his name Immanuel.', 'God with us: Immanuel.'),
(12, 11, 'Joy', 'Psalm 98:4', 'Make a joyful noise to Yahweh, all the earth! Burst out and sing for joy, yes, sing praises!', 'Make a joyful noise to the Lord.'),
(12, 12, 'Joy', 'John 16:22', 'Therefore you now have sorrow, but I will see you again, and your heart will rejoice, and no one will take your joy away from you.', 'No one can take away the joy Jesus gives.'),
(12, 13, 'Joy', 'Psalm 4:7', 'You have put gladness in my heart, more than when their grain and their new wine are increased.', 'God puts joy in your heart.'),
(12, 14, 'Joy', 'Luke 1:44', 'For behold, when the voice of your greeting came into my ears, the baby leaped in my womb for joy!', 'Even the unborn John leapt for joy.'),
(12, 15, 'Joy', 'Micah 5:2', 'But you, Bethlehem Ephrathah, being small among the clans of Judah, out of you one will come out to me that is to be ruler in Israel; whose goings out are from of old, from ancient times.', 'From little Bethlehem came the King.'),
(12, 16, 'Joy', 'Matthew 2:10', 'When they saw the star, they rejoiced with exceedingly great joy.', 'The wise men saw the star and were overjoyed.'),
(12, 17, 'Joy', 'Romans 14:17', 'for God’s Kingdom is not eating and drinking, but righteousness, peace, and joy in the Holy Spirit.', 'God''s kingdom is righteousness, peace and joy.'),
(12, 18, 'Joy', 'Isaiah 61:10', 'I will greatly rejoice in Yahweh! My soul will be joyful in my God, for he has clothed me with the garments of salvation. He has covered me with the robe of righteousness, as a bridegroom decks himself with a garland and as a bride adorns herself with her jewels.', 'I delight greatly in the Lord.'),
(12, 19, 'Joy', 'Psalm 5:11', 'But let all those who take refuge in you rejoice. Let them always shout for joy, because you defend them. Let them also who love your name be joyful in you.', 'Let all who take refuge in God be glad.'),
(12, 20, 'Joy', 'Luke 2:13-14', 'Suddenly, there was with the angel a multitude of the heavenly army praising God, and saying, “Glory to God in the highest, on earth peace, good will toward men.”', 'Glory to God in the highest, and peace on earth.'),
(12, 21, 'Joy', 'John 1:5', 'The light shines in the darkness, and the darkness hasn’t overcome it.', 'The light shines in the darkness.'),
(12, 22, 'Joy', 'Isaiah 35:10', 'Then Yahweh’s ransomed ones will return, and come with singing to Zion; and everlasting joy will be on their heads. They will obtain gladness and joy, and sorrow and sighing will flee away.”', 'Everlasting joy will crown God''s people.'),
(12, 23, 'Joy', 'Luke 1:68', '“Blessed be the Lord, the God of Israel, for he has visited and redeemed his people;', 'God has come to help his people.'),
(12, 24, 'Joy', 'Matthew 1:21', 'She shall give birth to a son. You shall name him Jesus, for it is he who shall save his people from their sins.”', 'His name is Jesus, for he will save.'),
(12, 25, 'Joy', 'Luke 2:7', 'She gave birth to her firstborn son. She wrapped him in bands of cloth, and laid him in a feeding trough, because there was no room for them in the inn.', 'The Saviour was born and laid in a manger.'),
(12, 26, 'Joy', 'Luke 2:20', 'The shepherds returned, glorifying and praising God for all the things that they had heard and seen, just as it was told them.', 'The shepherds went home praising God.'),
(12, 27, 'Joy', 'Psalm 96:11-12', 'Let the heavens be glad, and let the earth rejoice. Let the sea roar, and its fullness! Let the field and all that is in it exult! Then all the trees of the woods shall sing for joy', 'Let heaven and earth rejoice.'),
(12, 28, 'Joy', 'Galatians 4:4-5', 'But when the fullness of the time came, God sent out his Son, born to a woman, born under the law, that he might redeem those who were under the law, that we might receive the adoption of children.', 'At just the right time, God sent his Son.'),
(12, 29, 'Joy', 'Psalm 63:7', 'For you have been my help. I will rejoice in the shadow of your wings.', 'I sing for joy in the shadow of your wings.'),
(12, 30, 'Joy', 'Jude 1:24-25', 'Now to him who is able to keep them from stumbling, and to present you faultless before the presence of his glory in great joy, to God our Savior, who alone is wise, be glory and majesty, dominion and power, both now and forever. Amen.', 'God keeps you and presents you with great joy.'),
(12, 31, 'Joy', 'Revelation 21:5', 'He who sits on the throne said, “Behold, I am making all things new.” He said, “Write, for these words of God are faithful and true.”', 'He is making all things new.')
on conflict (month, day) do update set theme = excluded.theme, reference = excluded.reference, text = excluded.text, reflection = excluded.reflection;
