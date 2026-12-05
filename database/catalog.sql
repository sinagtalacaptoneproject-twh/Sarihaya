-- ============================================================
-- Sarihaya: fast browsing (search, indexes) and the public views
-- Run LAST (after reviews.sql). Safe to run more than once.
--
-- Why this file exists:
--   * Shop pages load a page of results at a time, filtered and sorted by the database. These indexes
--     keep that fast even with thousands of artworks.
--   * Search uses a prepared lowercase text column with a trigram index, so partial words work
--     ("water" finds "watercolor") without scanning every row.
--   * The two public views are created here because they combine artworks, artist profiles,
--     reviews and sales counters.
-- ============================================================

-- Trigram search support (Supabase keeps extensions in the "extensions" schema)
create extension if not exists pg_trgm with schema extensions;

-- 1. Search text: title, tags, materials and the artist's name, in lowercase
create or replace function public.build_search_text(p_title text, p_tags text[], p_materials text, p_artist_id uuid)
returns text
language sql
stable
security definer set search_path = ''
as $$
  select lower(
    coalesce(p_title, '') || ' ' ||
    coalesce(array_to_string(p_tags, ' '), '') || ' ' ||
    coalesce(p_materials, '') || ' ' ||
    coalesce((select full_name from public.profiles where id = p_artist_id), '')
  );
$$;

revoke execute on function public.build_search_text(text, text[], text, uuid) from public, anon, authenticated;

create or replace function public.artworks_set_search_text()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  new.search_text := public.build_search_text(new.title, new.tags, new.materials, new.artist_id);
  return new;
end;
$$;

revoke execute on function public.artworks_set_search_text() from public, anon, authenticated;

drop trigger if exists artworks_set_search_text on public.artworks;
create trigger artworks_set_search_text
  before insert or update of title, tags, materials, artist_id on public.artworks
  for each row execute function public.artworks_set_search_text();

-- When an artist changes their name, their artworks become searchable by the new name
create or replace function public.profiles_refresh_artwork_search()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  update public.artworks a
  set search_text = public.build_search_text(a.title, a.tags, a.materials, a.artist_id)
  where a.artist_id = new.id;
  return null;
end;
$$;

revoke execute on function public.profiles_refresh_artwork_search() from public, anon, authenticated;

drop trigger if exists profiles_refresh_artwork_search on public.profiles;
create trigger profiles_refresh_artwork_search
  after update of full_name on public.profiles
  for each row
  when (old.full_name is distinct from new.full_name)
  execute function public.profiles_refresh_artwork_search();

-- Fill the search text for artworks that existed before this file
update public.artworks
set search_text = public.build_search_text(title, tags, materials, artist_id)
where search_text = '';

-- 2. Indexes for the Shop (only published artworks are listed, so the indexes cover only those)
set search_path = public, extensions;

create index if not exists artworks_published_created_idx
  on public.artworks (created_at desc) where status = 'published';
create index if not exists artworks_published_category_idx
  on public.artworks (category, created_at desc) where status = 'published';
create index if not exists artworks_published_price_idx
  on public.artworks (price) where status = 'published';
create index if not exists artworks_published_rating_idx
  on public.artworks (rating_avg desc, rating_count desc) where status = 'published';
create index if not exists artworks_published_sold_idx
  on public.artworks (sold_count desc) where status = 'published';
create index if not exists artworks_artist_status_idx
  on public.artworks (artist_id, status, created_at desc);
create index if not exists artworks_search_trgm_idx
  on public.artworks using gin (search_text gin_trgm_ops);

reset search_path;

-- 3. Public shop view: published artworks only, with the artist's name, ratings and sales.
--    Buyers and visitors cannot read the artworks table directly (so they never see drafts).
drop view if exists public.public_artworks;
create view public.public_artworks as
select
  a.id,
  a.title,
  a.description,
  a.price,
  a.stock,
  a.category,
  a.image_path,
  a.thumb_path,
  a.alt_text,
  a.tags,
  a.materials,
  a.dimensions,
  a.weight_grams,
  a.created_at,
  a.artist_id,
  p.full_name as artist_name,
  a.rating_avg,
  a.rating_count,
  a.sold_count,
  a.search_text,
  coalesce(ap.open_for_commission, false) as artist_open_for_commission
from public.artworks a
join public.profiles p on p.id = a.artist_id
left join public.artist_profiles ap on ap.artist_id = a.artist_id
where a.status = 'published';

revoke all on public.public_artworks from anon, authenticated;
grant select on public.public_artworks to anon, authenticated;

-- 4. Public portfolio view: what buyers and visitors may see about an artist.
--    Name, the details the artist chose to share, and totals. Never the email or private data.
drop view if exists public.public_artist_profiles;
create view public.public_artist_profiles as
select
  p.id,
  p.full_name,
  ap.tagline,
  ap.bio,
  ap.journey,
  ap.inspirations,
  ap.achievements,
  ap.years_active,
  ap.location,
  ap.specialty,
  ap.website_url,
  ap.facebook_url,
  ap.instagram_url,
  ap.avatar_url,
  coalesce(ap.open_for_commission, false) as open_for_commission,
  ap.commission_note,
  ap.commission_starting_price,
  ap.commission_turnaround_days,
  coalesce(ap.shipping_fee, 0) as shipping_fee,
  p.created_at as member_since,
  stats.artwork_count,
  stats.available_count,
  stats.sold_count,
  stats.review_count,
  stats.rating_avg
from public.profiles p
left join public.artist_profiles ap on ap.artist_id = p.id
cross join lateral (
  select
    count(*)::int as artwork_count,
    (count(*) filter (where a.stock > 0))::int as available_count,
    coalesce(sum(a.sold_count), 0)::int as sold_count,
    coalesce(sum(a.rating_count), 0)::int as review_count,
    case when coalesce(sum(a.rating_count), 0) > 0
         then round(sum(a.rating_avg * a.rating_count) / sum(a.rating_count), 2)
         else 0 end as rating_avg
  from public.artworks a
  where a.artist_id = p.id and a.status = 'published'
) stats
where p.role = 'artist';

revoke all on public.public_artist_profiles from anon, authenticated;
grant select on public.public_artist_profiles to anon, authenticated;

-- The older, simpler artists view is no longer used
drop view if exists public.public_artists;
