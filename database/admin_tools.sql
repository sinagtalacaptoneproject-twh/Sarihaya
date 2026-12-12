-- ============================================================
-- Sarihaya: admin tools (Manage Users, Manage Artworks, Manage Reviews)
-- Run AFTER database/schema.sql, artworks.sql, storage.sql, items.sql and reviews.sql.
-- Safe to run more than once. Nothing here changes what customers or artists can do,
-- except that an artwork an admin has hidden stays hidden until an admin restores it.
-- ============================================================

-- 1. Suspending users -----------------------------------------------------------
-- Users can read their own row but can only edit full_name (see schema.sql), so they can never
-- change these two columns themselves.
alter table public.profiles add column if not exists suspended boolean not null default false;
alter table public.profiles add column if not exists suspended_at timestamptz;

-- Suspend or reactivate an account. Admins only. Nobody can suspend themselves or a super admin; only a super admin can suspend an admin.
create or replace function public.admin_set_user_suspended(target_id uuid, suspend boolean)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  target public.profiles;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;

  select * into target from public.profiles where id = target_id for update;
  if not found then
    raise exception 'SINAG: User not found';
  end if;
  if target.role::text = 'super_admin' then
    raise exception 'SINAG: Super admin accounts cannot be suspended here';
  end if;
  if target.role::text = 'admin' and not public.is_super_admin() then
    raise exception 'SINAG: Only a super admin can suspend an admin';
  end if;
  if target.id = (select auth.uid()) then
    raise exception 'SINAG: You cannot suspend your own account';
  end if;

  update public.profiles
  set suspended = suspend,
      suspended_at = case when suspend then now() else null end
  where id = target_id;
end;
$$;

revoke execute on function public.admin_set_user_suspended(uuid, boolean) from public, anon;
grant  execute on function public.admin_set_user_suspended(uuid, boolean) to authenticated;

-- 2. Hiding (unpublishing) artworks ---------------------------------------------
-- Every unpublish or removal is recorded with its reason. The record stays after the artwork is gone,
-- so artwork_id is deliberately not a foreign key. Rows are written only by the two functions below.
create table if not exists public.artwork_moderation (
  id            uuid primary key default gen_random_uuid(),
  artwork_id    uuid not null,
  artist_id     uuid not null references public.profiles (id) on delete cascade,
  artwork_title text not null,
  action        text not null check (action in ('unpublish', 'remove')),
  reason        text not null check (char_length(btrim(reason)) between 5 and 500),
  admin_id      uuid,
  created_at    timestamptz not null default now()
);
alter table public.artwork_moderation enable row level security;
revoke all on public.artwork_moderation from anon, authenticated;
grant select on public.artwork_moderation to authenticated;

drop policy if exists "Artists read their own moderation notes" on public.artwork_moderation;
create policy "Artists read their own moderation notes"
  on public.artwork_moderation for select to authenticated
  using (artist_id = auth.uid() or public.is_admin());

-- An admin hides an artwork with status 'hidden'. Artists only ever use 'draft' and 'published',
-- so 'hidden' is free to mean "hidden by an administrator". A reason is required.
drop function if exists public.admin_hide_artwork(uuid);
create or replace function public.admin_hide_artwork(artwork_id uuid, reason_text text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  target public.artworks;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  update public.artworks set status = 'hidden' where id = admin_hide_artwork.artwork_id returning * into target;
  if not found then
    raise exception 'SINAG: Artwork not found';
  end if;
  insert into public.artwork_moderation (artwork_id, artist_id, artwork_title, action, reason, admin_id)
  values (target.id, target.artist_id, target.title, 'unpublish', btrim(reason_text), auth.uid());
end;
$$;

-- Remove an artwork for good, keeping the reason. Both happen together or not at all.
create or replace function public.admin_remove_artwork(artwork_id uuid, reason_text text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  target public.artworks;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  delete from public.artworks where id = admin_remove_artwork.artwork_id returning * into target;
  if not found then
    raise exception 'SINAG: Artwork not found';
  end if;
  insert into public.artwork_moderation (artwork_id, artist_id, artwork_title, action, reason, admin_id)
  values (target.id, target.artist_id, target.title, 'remove', btrim(reason_text), auth.uid());
end;
$$;

-- Give a hidden artwork back to its artist as a draft (the artist can publish it again).
create or replace function public.admin_restore_artwork(artwork_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  update public.artworks set status = 'draft' where id = artwork_id and status = 'hidden';
  if not found then
    raise exception 'SINAG: Artwork not found or not hidden';
  end if;
end;
$$;

revoke execute on function public.admin_hide_artwork(uuid, text) from public, anon;
revoke execute on function public.admin_remove_artwork(uuid, text) from public, anon;
revoke execute on function public.admin_restore_artwork(uuid) from public, anon;
grant  execute on function public.admin_hide_artwork(uuid, text) to authenticated;
grant  execute on function public.admin_remove_artwork(uuid, text) to authenticated;
grant  execute on function public.admin_restore_artwork(uuid) to authenticated;

-- An artist cannot publish an artwork that an admin hid.
create or replace function public.lock_hidden_artwork()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if old.status = 'hidden' and new.status is distinct from 'hidden' and not public.is_admin() then
    raise exception 'SINAG: This artwork was hidden by an administrator and cannot be changed';
  end if;
  return new;
end;
$$;

revoke execute on function public.lock_hidden_artwork() from public, anon, authenticated;

drop trigger if exists lock_hidden_artwork on public.artworks;
create trigger lock_hidden_artwork
  before update on public.artworks
  for each row execute function public.lock_hidden_artwork();

-- 3. Admins can delete the picture files of an artwork they remove ---------------
drop policy if exists "Admins can delete artwork images" on storage.objects;
create policy "Admins can delete artwork images"
  on storage.objects for delete to authenticated
  using (bucket_id = 'artwork-images' and public.is_admin());

-- 4. Reviews: admins can read every review (they could already delete any review) ---
drop policy if exists "Admins can read all reviews" on public.reviews;
create policy "Admins can read all reviews"
  on public.reviews for select to authenticated
  using (public.is_admin());