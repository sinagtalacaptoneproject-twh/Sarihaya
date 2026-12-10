-- ============================================================
-- Sarihaya: product gallery (several images per artwork) and upload safety rules
-- Run AFTER database/artworks.sql and database/storage.sql. Safe to run more than once.
--
-- What this adds:
--   * up to 6 images per artwork, each with its own description for screen readers
--   * the cover image is chosen automatically (first in the gallery), so the browser can
--     never point an artwork at an outside web address
--   * an image can only be saved if its file really exists in the artist's own storage folder
--   * an artwork cannot be published without at least one image
--   * limits on how fast artworks can be added, and on tags
-- ============================================================

-- 1. Gallery images
create table if not exists public.artwork_images (
  id         uuid primary key default gen_random_uuid(),
  artwork_id uuid not null references public.artworks(id) on delete cascade,
  -- <artist id>/<random id>.<webp|jpg|png> : the only shape our uploads have
  path       text not null unique check (
               path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|png)$'),
  alt_text   text not null check (char_length(alt_text) between 5 and 300),
  position   smallint not null default 0 check (position between 0 and 5),
  created_at timestamptz not null default now(),
  -- small preview (about 480 px) used on lists so pages load fast: <artist id>/<random id>-t.<webp|jpg>
  thumb_path text check (
               thumb_path is null or thumb_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-t\.(webp|jpg)$')
);

-- For databases created before previews existed
alter table public.artwork_images add column if not exists thumb_path text;

create index if not exists artwork_images_artwork_idx on public.artwork_images (artwork_id, position);

-- 2. Checks that run before an image row is saved (only for requests from the website)
create or replace function public.artwork_images_before_insert()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  owner_id uuid;
  image_count integer;
begin
  select artist_id into owner_id from public.artworks where id = new.artwork_id;
  if owner_id is null then
    raise exception 'SINAG: Artwork not found';
  end if;

  if auth.uid() is not null then
    -- the file must be in the artist's own folder...
    if new.path not like owner_id::text || '/%' then
      raise exception 'SINAG: Invalid image path';
    end if;
    -- ...and must really have been uploaded to our bucket
    if not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'artwork-images' and o.name = new.path
    ) then
      raise exception 'SINAG: The image file was not uploaded';
    end if;
    -- the preview, when given, must also be in the artist's folder and really uploaded
    if new.thumb_path is not null and (
      new.thumb_path not like owner_id::text || '/%'
      or not exists (
        select 1 from storage.objects o
        where o.bucket_id = 'artwork-images' and o.name = new.thumb_path
      )
    ) then
      raise exception 'SINAG: The image preview was not uploaded';
    end if;
  end if;

  select count(*) into image_count from public.artwork_images where artwork_id = new.artwork_id;
  if image_count >= 6 then
    raise exception 'SINAG: An artwork can have at most 6 images';
  end if;
  return new;
end;
$$;

revoke execute on function public.artwork_images_before_insert() from public, anon, authenticated;

drop trigger if exists artwork_images_before_insert on public.artwork_images;
create trigger artwork_images_before_insert
  before insert on public.artwork_images
  for each row execute function public.artwork_images_before_insert();

-- 3. A published artwork must keep at least one image
create or replace function public.artwork_images_before_delete()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.artworks a where a.id = old.artwork_id and a.status = 'published')
     and (select count(*) from public.artwork_images where artwork_id = old.artwork_id) <= 1 then
    raise exception 'SINAG: A published artwork needs at least one image. Unpublish it first.';
  end if;
  return old;
end;
$$;

revoke execute on function public.artwork_images_before_delete() from public, anon, authenticated;

drop trigger if exists artwork_images_before_delete on public.artwork_images;
create trigger artwork_images_before_delete
  before delete on public.artwork_images
  for each row execute function public.artwork_images_before_delete();

-- 4. Keep the artwork's cover (image_path + alt_text) in sync with its first gallery image
create or replace function public.sync_artwork_cover()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  target uuid;
  cover record;
begin
  target := coalesce(new.artwork_id, old.artwork_id);

  select path, thumb_path, alt_text into cover
  from public.artwork_images
  where artwork_id = target
  order by position, created_at
  limit 1;

  update public.artworks
  set image_path = cover.path, thumb_path = cover.thumb_path, alt_text = cover.alt_text
  where id = target;
  return null;
end;
$$;

revoke execute on function public.sync_artwork_cover() from public, anon, authenticated;

drop trigger if exists sync_artwork_cover on public.artwork_images;
create trigger sync_artwork_cover
  after insert or update or delete on public.artwork_images
  for each row execute function public.sync_artwork_cover();

-- 5. Rules for artworks themselves: tags, publishing, and a limit on how fast they can be added
create or replace function public.validate_artwork()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  tag text;
  recent_count integer;
begin
  -- Tags: at most 8, each 2 to 30 letters (any language, so "piña" works), numbers, spaces or dashes
  if new.tags is not null then
    if cardinality(new.tags) > 8 then
      raise exception 'SINAG: Use at most 8 tags';
    end if;
    foreach tag in array new.tags loop
      if char_length(tag) < 2 or char_length(tag) > 30 or tag !~ '^[[:alnum:]][[:alnum:] -]*$' then
        raise exception 'SINAG: Tags must be 2 to 30 letters, numbers, spaces or dashes';
      end if;
    end loop;
  end if;

  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      -- Slow down accidental or automated floods of new artworks
      select count(*) into recent_count
      from public.artworks
      where artist_id = new.artist_id and created_at > now() - interval '1 hour';
      if recent_count >= 20 then
        raise exception 'SINAG: You are adding artworks too quickly. Please try again later';
      end if;
      -- New artworks start as drafts: images are added first, then the artwork is published
      if new.status = 'published' then
        raise exception 'SINAG: Add images first, then publish';
      end if;
    elsif new.status = 'published' and old.status is distinct from 'published' then
      if not exists (select 1 from public.artwork_images where artwork_id = new.id) then
        raise exception 'SINAG: Add at least one image before publishing';
      end if;
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.validate_artwork() from public, anon, authenticated;

drop trigger if exists validate_artwork on public.artworks;
create trigger validate_artwork
  before insert or update on public.artworks
  for each row execute function public.validate_artwork();

-- 6. Row Level Security: an artist manages only the images of their own artworks
alter table public.artwork_images enable row level security;

drop policy if exists "Artists can read their own artwork images" on public.artwork_images;
create policy "Artists can read their own artwork images"
  on public.artwork_images for select to authenticated
  using (exists (
    select 1 from public.artworks a
    where a.id = artwork_id and a.artist_id = (select auth.uid())
  ));

drop policy if exists "Admins can read all artwork images" on public.artwork_images;
create policy "Admins can read all artwork images"
  on public.artwork_images for select to authenticated
  using (public.is_admin());

drop policy if exists "Artists can add images to their own artworks" on public.artwork_images;
create policy "Artists can add images to their own artworks"
  on public.artwork_images for insert to authenticated
  with check (
    exists (
      select 1 from public.artworks a
      where a.id = artwork_id and a.artist_id = (select auth.uid())
    )
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'artist'
    )
  );

drop policy if exists "Artists can edit their own artwork images" on public.artwork_images;
create policy "Artists can edit their own artwork images"
  on public.artwork_images for update to authenticated
  using (exists (
    select 1 from public.artworks a
    where a.id = artwork_id and a.artist_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.artworks a
    where a.id = artwork_id and a.artist_id = (select auth.uid())
  ));

drop policy if exists "Artists can delete their own artwork images" on public.artwork_images;
create policy "Artists can delete their own artwork images"
  on public.artwork_images for delete to authenticated
  using (exists (
    select 1 from public.artworks a
    where a.id = artwork_id and a.artist_id = (select auth.uid())
  ));

-- 7. Table permissions: the browser can set the file path once, and later change only the
--    description and order. It cannot move an image to a different artwork.
revoke all on public.artwork_images from anon, authenticated;
grant select, delete on public.artwork_images to authenticated;
grant insert (artwork_id, path, thumb_path, alt_text, position) on public.artwork_images to authenticated;
grant update (alt_text, position) on public.artwork_images to authenticated;

-- 8. Public gallery view: images of PUBLISHED artworks only (visitors can browse too)
create or replace view public.public_artwork_images as
select i.id, i.artwork_id, i.path, i.alt_text, i.position, i.thumb_path
from public.artwork_images i
join public.artworks a on a.id = i.artwork_id
where a.status = 'published';

revoke all on public.public_artwork_images from anon, authenticated;
grant select on public.public_artwork_images to anon, authenticated;

-- 9. Artworks uploaded before the gallery existed get their single image added to it
insert into public.artwork_images (artwork_id, path, alt_text, position)
select
  a.id,
  a.image_path,
  case when char_length(coalesce(a.alt_text, '')) >= 5 then a.alt_text else a.title || ' (artwork)' end,
  0
from public.artworks a
where a.image_path is not null
  and a.image_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|png)$'
  and not exists (select 1 from public.artwork_images i where i.artwork_id = a.id)
on conflict (path) do nothing;
