-- ============================================================
-- Sarihaya: artist public profiles (portfolio details)
-- Run AFTER database/artworks.sql and database/storage.sql. Safe to run more than once.
-- ============================================================

-- 1. Extra details an artist chooses to share publicly. Everything is optional.
create table if not exists public.artist_profiles (
  artist_id   uuid primary key references public.profiles(id) on delete cascade,
  bio         text check (bio is null or char_length(bio) <= 1500),
  location    text check (location is null or char_length(location) <= 100),
  specialty   text check (specialty is null or char_length(specialty) <= 100),
  website_url text check (website_url is null or (char_length(website_url) <= 200 and website_url ~* '^https?://')),
  avatar_url  text check (avatar_url is null or avatar_url ~* '^https?://'),
  avatar_path text,   -- path of the photo inside the "artwork-images" bucket
  open_for_commission boolean not null default false,   -- accepting custom commissions?
  shipping_fee numeric(8,2) not null default 0 check (shipping_fee >= 0 and shipping_fee <= 5000),  -- charged once per order
  tagline      text check (tagline is null or char_length(tagline) <= 120),          -- one-line introduction
  journey      text check (journey is null or char_length(journey) <= 3000),         -- creative journey
  inspirations text check (inspirations is null or char_length(inspirations) <= 600),
  achievements text check (achievements is null or char_length(achievements) <= 1000), -- exhibits, awards, features
  years_active smallint check (years_active is null or years_active between 0 and 80),
  facebook_url  text check (facebook_url is null or (char_length(facebook_url) <= 200 and facebook_url ~* '^https?://')),
  instagram_url text check (instagram_url is null or (char_length(instagram_url) <= 200 and instagram_url ~* '^https?://')),
  commission_note text check (commission_note is null or char_length(commission_note) <= 500),   -- what kind of commissions
  commission_starting_price numeric(10,2) check (commission_starting_price is null or (commission_starting_price >= 0 and commission_starting_price <= 1000000)),
  commission_turnaround_days smallint check (commission_turnaround_days is null or commission_turnaround_days between 1 and 365),
  updated_at  timestamptz not null default now()
);

-- For databases created before this column existed
alter table public.artist_profiles add column if not exists open_for_commission boolean not null default false;

alter table public.artist_profiles add column if not exists shipping_fee numeric(8,2) not null default 0
  check (shipping_fee >= 0 and shipping_fee <= 5000);

alter table public.artist_profiles add column if not exists tagline text check (tagline is null or char_length(tagline) <= 120);
alter table public.artist_profiles add column if not exists journey text check (journey is null or char_length(journey) <= 3000);
alter table public.artist_profiles add column if not exists inspirations text check (inspirations is null or char_length(inspirations) <= 600);
alter table public.artist_profiles add column if not exists achievements text check (achievements is null or char_length(achievements) <= 1000);
alter table public.artist_profiles add column if not exists years_active smallint check (years_active is null or years_active between 0 and 80);
alter table public.artist_profiles add column if not exists facebook_url text check (facebook_url is null or (char_length(facebook_url) <= 200 and facebook_url ~* '^https?://'));
alter table public.artist_profiles add column if not exists instagram_url text check (instagram_url is null or (char_length(instagram_url) <= 200 and instagram_url ~* '^https?://'));
alter table public.artist_profiles add column if not exists commission_note text check (commission_note is null or char_length(commission_note) <= 500);
alter table public.artist_profiles add column if not exists commission_starting_price numeric(10,2)
  check (commission_starting_price is null or (commission_starting_price >= 0 and commission_starting_price <= 1000000));
alter table public.artist_profiles add column if not exists commission_turnaround_days smallint
  check (commission_turnaround_days is null or commission_turnaround_days between 1 and 365);

-- 2. Row Level Security: artists manage ONLY their own row
alter table public.artist_profiles enable row level security;

drop policy if exists "Artists can read their own artist profile" on public.artist_profiles;
create policy "Artists can read their own artist profile"
  on public.artist_profiles for select to authenticated
  using ((select auth.uid()) = artist_id);

drop policy if exists "Admins can read all artist profiles" on public.artist_profiles;
create policy "Admins can read all artist profiles"
  on public.artist_profiles for select to authenticated
  using (public.is_admin());

drop policy if exists "Artists can create their own artist profile" on public.artist_profiles;
create policy "Artists can create their own artist profile"
  on public.artist_profiles for insert to authenticated
  with check (
    (select auth.uid()) = artist_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'artist'
    )
  );

drop policy if exists "Artists can update their own artist profile" on public.artist_profiles;
create policy "Artists can update their own artist profile"
  on public.artist_profiles for update to authenticated
  using ((select auth.uid()) = artist_id)
  with check ((select auth.uid()) = artist_id);

-- 3. Table permissions (a second layer on top of RLS). No delete: removed with the account.
revoke all on public.artist_profiles from anon, authenticated;
grant select, insert, update on public.artist_profiles to authenticated;

-- 4. The public portfolio view (public_artist_profiles) is created in database/catalog.sql,
--    which runs last because it also uses artworks, reviews and orders.
