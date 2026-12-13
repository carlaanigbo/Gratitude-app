-- Keep gratitude posts on the wall for good (only the team deletes them, from the Sheet).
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
          else true
        end
  order by p.created_at desc
  limit 1000
$$;

create or replace function public.cleanup_expired() returns void
language sql security definer set search_path = public as $$
  delete from public.posts where kind = 'prayer' and created_at < now() - interval '90 days';
$$;

select 'Gratitude posts will now stay' as done;
