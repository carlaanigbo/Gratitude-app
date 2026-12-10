-- Team prayers: lets the admin Sheet add prayers to a prayer request.
alter table public.posts add column if not exists extra_prayers int not null default 0 check (extra_prayers between 0 and 100000);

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

-- Lets members take back their own "prayed" (the delete needs to see their own reaction rows).
drop policy if exists "see own reactions" on public.reactions;
create policy "see own reactions" on public.reactions for select to authenticated using (user_id = auth.uid());
grant select (post_id, user_id) on public.reactions to authenticated;
