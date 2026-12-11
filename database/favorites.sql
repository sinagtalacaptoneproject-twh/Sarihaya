-- ============================================================
-- Sarihaya: favorites (the heart on every artwork)
-- Run AFTER database/schema.sql and database/artworks.sql. Safe to run more than once.
-- Each user can see and change ONLY their own favorites.
-- ============================================================

-- 1. Favorites: one row per artwork a user has hearted
create table if not exists public.favorites (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  artwork_id uuid not null references public.artworks(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, artwork_id)
);

create index if not exists favorites_user_idx on public.favorites (user_id, created_at desc);

-- 2. Helper: may the logged-in user favorite this artwork?
--    Yes only if it is published and it is not their own artwork.
--    (security definer, so it can check artworks that other users are not allowed to read directly)
create or replace function public.can_favorite_artwork(p_artwork_id uuid)
returns boolean
language sql
security definer set search_path = ''
stable
as $$
  select exists (
    select 1 from public.artworks a
    where a.id = p_artwork_id
      and a.status = 'published'
      and a.artist_id <> (select auth.uid())
  );
$$;

revoke execute on function public.can_favorite_artwork(uuid) from public, anon;
grant  execute on function public.can_favorite_artwork(uuid) to authenticated;

-- 3. Row Level Security: everyone works only with their own favorites
alter table public.favorites enable row level security;

drop policy if exists "Users can read their own favorites" on public.favorites;
create policy "Users can read their own favorites"
  on public.favorites for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can add their own favorites" on public.favorites;
create policy "Users can add their own favorites"
  on public.favorites for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and public.can_favorite_artwork(artwork_id)
  );

drop policy if exists "Users can remove their own favorites" on public.favorites;
create policy "Users can remove their own favorites"
  on public.favorites for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 4. Table permissions (a second layer on top of RLS). Favorites are added and removed, never edited.
revoke all on public.favorites from anon, authenticated;
grant select, delete on public.favorites to authenticated;
grant insert (user_id, artwork_id) on public.favorites to authenticated;