-- ============================================================
-- Sarihaya: image storage for artworks
-- Run AFTER database/artworks.sql. Safe to run more than once.
-- ============================================================

-- 1. Bucket for artwork images (public = images can be shown on the website by URL).
--    Limits: 5 MB per file, JPG/PNG/WebP only (also enforced here, not just in the browser).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'artwork-images',
  'artwork-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- 2. Who may change files. Each artist has their own folder named after their user id:
--    artwork-images/<user id>/<file>
--    Anyone can VIEW an image through its public URL; only the owning artist can add/change/delete.
drop policy if exists "Artists can upload to their own folder" on storage.objects;
create policy "Artists can upload to their own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'artwork-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'artist'
    )
  );

drop policy if exists "Artists can update their own images" on storage.objects;
create policy "Artists can update their own images"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'artwork-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Artists can delete their own images" on storage.objects;
create policy "Artists can delete their own images"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'artwork-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Artists can also list their own files (needed for some storage operations)
drop policy if exists "Artists can see their own images" on storage.objects;
create policy "Artists can see their own images"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'artwork-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
