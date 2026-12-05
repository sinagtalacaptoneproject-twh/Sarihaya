-- ============================================================
-- Sarihaya: artworks table + Row Level Security
-- Run AFTER database/schema.sql. Safe to run more than once.
-- ============================================================

-- 1. Artworks table
create table if not exists public.artworks (
  id          uuid primary key default gen_random_uuid(),
  artist_id   uuid not null references public.profiles(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 150),
  description text,
  price       numeric(10,2) not null check (price >= 0),
  stock       integer not null default 1 check (stock >= 0),   -- how many are available
  category    text not null default 'other' check (category in (
                'painting','drawing','digital','woodwork','weaving',
                'jewelry','pottery','textile','sculpture','other')),
  tags        text[] not null default '{}',                        -- up to 8 short search words
  materials   text check (materials is null or char_length(materials) <= 200),
  dimensions  text check (dimensions is null or char_length(dimensions) <= 100),
  weight_grams integer check (weight_grams is null or weight_grams between 1 and 50000),
  thumb_path   text,                                   -- small preview of the cover (kept in sync from artwork_images)
  rating_avg   numeric(3,2) not null default 0,        -- kept up to date automatically by reviews.sql
  rating_count integer not null default 0,
  sold_count   integer not null default 0,             -- units delivered to customers
  search_text  text not null default '',               -- lowercase words used by the Shop search (kept up to date automatically)
  image_url   text,   -- legacy column, no longer used (images come from artwork_images, see items.sql)
  alt_text    text,   -- cover image description (kept in sync automatically from artwork_images)
  status      text not null default 'draft' check (status in ('draft', 'published', 'hidden')),
  created_at  timestamptz not null default now()
);

-- For databases created before stock existed: add the column (existing artworks get stock 1)
alter table public.artworks add column if not exists stock integer not null default 1 check (stock >= 0);

-- For databases created before categories existed (existing artworks become "other")
alter table public.artworks add column if not exists category text not null default 'other'
  check (category in ('painting','drawing','digital','woodwork','weaving',
                      'jewelry','pottery','textile','sculpture','other'));

-- Product details added later (existing artworks simply have them empty)
alter table public.artworks add column if not exists tags text[] not null default '{}';
alter table public.artworks add column if not exists materials text check (materials is null or char_length(materials) <= 200);
alter table public.artworks add column if not exists dimensions text check (dimensions is null or char_length(dimensions) <= 100);
alter table public.artworks add column if not exists weight_grams integer check (weight_grams is null or weight_grams between 1 and 50000);

-- Columns added for fast browsing, ratings and search. The browser can never write them.
alter table public.artworks add column if not exists thumb_path text;
alter table public.artworks add column if not exists rating_avg numeric(3,2) not null default 0;
alter table public.artworks add column if not exists rating_count integer not null default 0;
alter table public.artworks add column if not exists sold_count integer not null default 0;
alter table public.artworks add column if not exists search_text text not null default '';

-- Path of the COVER image inside the "artwork-images" bucket.
-- Kept in sync automatically from artwork_images (items.sql): the browser cannot set it.
alter table public.artworks add column if not exists image_path text;

create index if not exists artworks_artist_id_idx on public.artworks (artist_id);

-- 2. Row Level Security
alter table public.artworks enable row level security;

-- Artists can see ALL of their own artworks (including drafts)
drop policy if exists "Artists can read their own artworks" on public.artworks;
create policy "Artists can read their own artworks"
  on public.artworks for select to authenticated
  using ((select auth.uid()) = artist_id);

-- Admins can see everything
drop policy if exists "Admins can read all artworks" on public.artworks;
create policy "Admins can read all artworks"
  on public.artworks for select to authenticated
  using (public.is_admin());

-- Only users whose role is 'artist' can add artworks, and only under their own id
drop policy if exists "Artists can add their own artworks" on public.artworks;
create policy "Artists can add their own artworks"
  on public.artworks for insert to authenticated
  with check (
    (select auth.uid()) = artist_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'artist'
    )
  );

-- Artists can edit and delete only their own artworks
drop policy if exists "Artists can update their own artworks" on public.artworks;
create policy "Artists can update their own artworks"
  on public.artworks for update to authenticated
  using ((select auth.uid()) = artist_id)
  with check ((select auth.uid()) = artist_id);

drop policy if exists "Artists can delete their own artworks" on public.artworks;
create policy "Artists can delete their own artworks"
  on public.artworks for delete to authenticated
  using ((select auth.uid()) = artist_id);

-- Admins can remove any artwork (moderation)
drop policy if exists "Admins can delete any artwork" on public.artworks;
create policy "Admins can delete any artwork"
  on public.artworks for delete to authenticated
  using (public.is_admin());

-- 3. Table permissions (a second layer on top of RLS).
--    The browser may only write the listed columns. It can NOT set image_path, image_url, alt_text,
--    created_at or change who owns an artwork.
revoke all on public.artworks from anon, authenticated;
grant select, delete on public.artworks to authenticated;
grant insert (artist_id, title, description, price, stock, category, tags, materials, dimensions, weight_grams, status)
  on public.artworks to authenticated;
grant update (title, description, price, stock, category, tags, materials, dimensions, weight_grams, status)
  on public.artworks to authenticated;

-- 4. The public views (public_artworks and public_artist_profiles) are created in database/catalog.sql,
--    which runs last because they use data from several tables.
