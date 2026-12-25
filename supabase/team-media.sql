-- "Our team" account: one special account that posts on both walls with an "Our team" badge,
-- and is the ONLY account allowed to add a short video or GIF.
-- Safe to run more than once. Nothing changes for members until you choose the account in the Sheet.

-- ---------- Which account is "Our team" (chosen from the admin Sheet) ----------
create table if not exists public.team_admin (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.team_admin enable row level security;
revoke all on public.team_admin from public, anon, authenticated;
grant all on public.team_admin to service_role;

create or replace function public.is_team_admin(p_user uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select p_user is not null and exists (select 1 from public.team_admin where user_id = p_user)
$$;
revoke execute on function public.is_team_admin(uuid) from public, anon;
grant execute on function public.is_team_admin(uuid) to authenticated, service_role;

-- The Sheet calls this with an email address. Only one "Our team" account at a time.
create or replace function public.admin_set_team(p_email text)
returns text language plpgsql security definer set search_path = public, auth as $$
declare uid uuid;
begin
  select id into uid from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if uid is null then raise exception 'No account uses %. Sign up in the app with that email first.', p_email; end if;
  delete from public.team_admin where user_id <> uid;
  insert into public.team_admin (user_id) values (uid) on conflict do nothing;
  update public.profiles set name = 'Our team' where id = uid;
  return 'ok';
end $$;
revoke execute on function public.admin_set_team(text) from public, anon, authenticated;
grant execute on function public.admin_set_team(text) to service_role;

create or replace function public.admin_team_email()
returns text language sql stable security definer set search_path = public, auth as $$
  select u.email::text from public.team_admin t join auth.users u on u.id = t.user_id limit 1
$$;
revoke execute on function public.admin_team_email() from public, anon, authenticated;
grant execute on function public.admin_team_email() to service_role;

-- ---------- Video / GIF on a post ----------
alter table public.posts add column if not exists media_path text;
alter table public.posts add column if not exists media_kind text;
do $$ begin
  alter table public.posts add constraint posts_media_ok check (
    (media_path is null and media_kind is null) or
    (media_kind in ('video','gif','image') and media_path ~ '^[a-z0-9-]{8,64}\.(mp4|webm|gif|jpg|png|webp)$'));
exception when duplicate_object then null; end $$;

-- Only the "Our team" account may add a clip; its posts are never anonymous.
create or replace function public.posts_media_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_team_admin(new.user_id) then
    new.anon := false;
  elsif new.media_path is not null then
    raise exception 'Only our team can add videos.';
  end if;
  return new;
end $$;
drop trigger if exists posts_media_guard on public.posts;
create trigger posts_media_guard before insert on public.posts for each row execute function public.posts_media_guard();

-- ---------- Storage: the "team-media" folder ----------
-- 5 MB per file at most, video or GIF only. Anyone with the link can watch (members see it in the app).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('team-media', 'team-media', true, 5242880, array['video/mp4','video/webm','image/gif','image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['video/mp4','video/webm','image/gif','image/jpeg','image/png','image/webp'];

-- Bytes used by videos and GIFs.
create or replace function public.team_media_bytes()
returns bigint language sql stable security definer set search_path = public, storage as $$
  select coalesce(sum((metadata->>'size')::bigint), 0)::bigint from storage.objects where bucket_id = 'team-media'
$$;
revoke execute on function public.team_media_bytes() from public, anon;
grant execute on function public.team_media_bytes() to authenticated, service_role;

-- Uploads stop at 950 MB, so the free 1 GB is never passed even if something goes wrong.
drop policy if exists "team uploads media" on storage.objects;
create policy "team uploads media" on storage.objects for insert to authenticated
  with check (bucket_id = 'team-media' and public.is_team_admin() and public.team_media_bytes() < 950 * 1024 * 1024);
drop policy if exists "team removes media" on storage.objects;
create policy "team removes media" on storage.objects for delete to authenticated
  using (bucket_id = 'team-media' and public.is_team_admin());

-- ---------- The feeds: now say which posts are "Our team" and carry the clip ----------
drop function if exists public.get_feed(text);
create function public.get_feed(p_kind text)
returns table (id bigint, text text, created_at timestamptz, anon boolean, author uuid,
               reactions integer, reacted boolean, mine boolean,
               team boolean, media_path text, media_kind text)
language sql stable security definer set search_path = public as $$
  select p.id, p.text, p.created_at, p.anon,
         case when p.anon then null else p.user_id end,
         (select count(*) from public.reactions r where r.post_id = p.id)::int + p.extra_prayers,
         exists (select 1 from public.reactions r where r.post_id = p.id and r.user_id = auth.uid()),
         p.user_id = auth.uid(),
         exists (select 1 from public.team_admin t where t.user_id = p.user_id),
         p.media_path, p.media_kind
  from public.posts p
  join public.profiles pr on pr.id = p.user_id
  where p.kind = p_kind
    and not pr.deactivated
    and not exists (select 1 from public.blocks b where b.blocker = auth.uid() and b.blocked = p.user_id)
    and not exists (select 1 from public.reports x where x.reporter = auth.uid() and x.post_id = p.id)
    and case p_kind
          when 'prayer' then p.created_at > now() - interval '90 days'
          else true  -- gratitude posts stay until the team deletes them in the Sheet
        end
  order by p.created_at desc
  limit 1000
$$;
revoke execute on function public.get_feed(text) from public, anon;
grant execute on function public.get_feed(text) to authenticated;

-- ---------- For the Sheet: storage meter and clean-up ----------
create or replace function public.admin_storage()
returns table (media_bytes bigint, media_files integer, db_bytes bigint)
language sql stable security definer set search_path = public, storage as $$
  select public.team_media_bytes(),
         (select count(*) from storage.objects where bucket_id = 'team-media')::int,
         pg_database_size(current_database())
$$;
revoke execute on function public.admin_storage() from public, anon, authenticated;
grant execute on function public.admin_storage() to service_role;

-- Clips older than 6 months come off their posts (the text stays). Returns the files no post uses any more
-- (old clips, deleted posts, expired prayers); the Sheet then deletes those files.
create or replace function public.admin_media_tidy()
returns table (name text) language plpgsql security definer set search_path = public, storage as $$
begin
  update public.posts set media_path = null, media_kind = null
  where media_path is not null and created_at < now() - interval '6 months';
  return query
    select o.name::text from storage.objects o
    where o.bucket_id = 'team-media'
      and o.created_at < now() - interval '1 hour'   -- leave a clip that is being posted right now
      and not exists (select 1 from public.posts p where p.media_path = o.name)
    limit 500;
end $$;
revoke execute on function public.admin_media_tidy() from public, anon, authenticated;
grant execute on function public.admin_media_tidy() to service_role;

select 'Our team posts with video are ready' as result;
