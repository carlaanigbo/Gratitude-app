-- Google Play readiness: report posts, hide a member's posts, delete my account.
-- Safe to run more than once. Nothing changes for members until they use these options.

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

select 'Report, hide and delete account are ready' as result;
