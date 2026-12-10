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
