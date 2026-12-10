-- ---------- Members can edit or delete their own posts (tap a post in the app) ----------
create or replace function public.edit_my_post(p_id bigint, p_text text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if char_length(trim(p_text)) not between 1 and 280 then raise exception 'Posts can be up to 280 characters'; end if;
  update public.posts set text = trim(p_text) where id = p_id and user_id = auth.uid();
  if not found then raise exception 'You can only change your own posts'; end if;
end $$;
create or replace function public.delete_my_post(p_id bigint) returns void
language sql security definer set search_path = public as $$
  delete from public.posts where id = p_id and user_id = auth.uid();
$$;
revoke execute on function public.edit_my_post(bigint, text) from public, anon;
revoke execute on function public.delete_my_post(bigint) from public, anon;
grant execute on function public.edit_my_post(bigint, text) to authenticated;
grant execute on function public.delete_my_post(bigint) to authenticated;
