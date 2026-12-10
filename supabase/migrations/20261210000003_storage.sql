-- =============================================================================
-- 0003 Storage buckets and policies
-- Deliberately NO bucket for photos: the source photo never leaves the device.
-- Every object path starts with the owner's user id: `{auth.uid()}/...`.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('outlines', 'outlines', false, 5242880, array['image/svg+xml', 'image/png', 'application/json']),
  ('artworks', 'artworks', false, 15728640, array['image/png', 'image/webp', 'image/jpeg', 'application/json']),
  ('voice-notes', 'voice-notes', false, 5242880, array['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/aac']),
  -- Public for link previews. Paths are `{uid}/{random uuid}.png`, and there is no
  -- select policy for anon, so the bucket cannot be listed: only known URLs resolve.
  ('og', 'og', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "storage: select own prefix" on storage.objects
  for select to authenticated
  using (
    bucket_id in ('outlines', 'artworks', 'voice-notes', 'og')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "storage: insert own prefix" on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('outlines', 'artworks', 'voice-notes', 'og')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "storage: update own prefix" on storage.objects
  for update to authenticated
  using (
    bucket_id in ('outlines', 'artworks', 'voice-notes', 'og')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id in ('outlines', 'artworks', 'voice-notes', 'og')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "storage: delete own prefix" on storage.objects
  for delete to authenticated
  using (
    bucket_id in ('outlines', 'artworks', 'voice-notes', 'og')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
