-- Team profiles: up to 10 helper profiles that the admin Sheet manages and posts for.
-- They look exactly like ordinary members in the app. Nobody can sign in with them.
-- Safe to run more than once. Changes nothing for existing members.

-- Which profiles belong to the team. Only the admin Sheet (secret key) can see this list,
-- so members have no way to tell a team profile from anyone else.
create table if not exists public.team_profiles (
  id uuid primary key references public.profiles(id) on delete cascade,
  slot smallint not null unique check (slot between 1 and 10),
  created_at timestamptz not null default now()
);
alter table public.team_profiles enable row level security;
revoke all on public.team_profiles from public, anon, authenticated;
grant all on public.team_profiles to service_role;

-- Members tab in the Sheet: real members only (team profiles are left out).
create or replace function public.admin_members()
returns table (name text, email text, joined timestamptz, last_sign_in timestamptz, deactivated boolean)
language sql stable security definer set search_path = public as $$
  select p.name, u.email::text, u.created_at, u.last_sign_in_at, p.deactivated
  from public.profiles p join auth.users u on u.id = p.id
  where not exists (select 1 from public.team_profiles t where t.id = p.id)
  order by u.created_at desc
$$;
revoke execute on function public.admin_members() from public, anon, authenticated;
grant execute on function public.admin_members() to service_role;

select 'Team profiles are ready' as result;
