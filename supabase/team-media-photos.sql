-- "Our team" posts can now carry a photo too (as well as a video or GIF). Still only the Our team account.
-- Safe to run more than once. Run supabase/team-media.sql first if you have not already.

alter table public.posts drop constraint if exists posts_media_ok;
alter table public.posts add constraint posts_media_ok check (
  (media_path is null and media_kind is null) or
  (media_kind in ('video','gif','image') and media_path ~ '^[a-z0-9-]{8,64}\.(mp4|webm|gif|jpg|png|webp)$'));

update storage.buckets
set allowed_mime_types = array['video/mp4','video/webm','image/gif','image/jpeg','image/png','image/webp']
where id = 'team-media';

select 'Our team posts can now have photos' as result;
