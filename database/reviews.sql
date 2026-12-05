-- ============================================================
-- Sarihaya: reviews and ratings
-- Run AFTER database/orders.sql. Safe to run more than once.
--
-- Rules:
--   * Only the customer who bought an item can review it, and only after the order is DELIVERED
--     ("verified purchase"). One review per purchased item.
--   * Reviews are created and edited through functions that check this. The browser never
--     chooses which artwork or artist a review belongs to.
--   * The artist can write one public reply to each review.
--   * Average rating and review count are kept up to date automatically on each artwork, so lists
--     stay fast even with many reviews.
--   * Reviewers appear as first name + last initial (for example "Maria S.") to protect privacy.
-- ============================================================

create table if not exists public.reviews (
  id                uuid primary key default gen_random_uuid(),
  order_item_id     uuid not null unique references public.order_items(id) on delete cascade,
  artwork_id        uuid not null references public.artworks(id) on delete cascade,
  artist_id         uuid not null references public.profiles(id) on delete cascade,
  buyer_id          uuid not null references public.profiles(id) on delete cascade,
  rating            smallint not null check (rating between 1 and 5),
  title             text check (title is null or char_length(title) <= 100),
  body              text check (body is null or char_length(body) <= 1000),
  artist_reply      text check (artist_reply is null or char_length(artist_reply) <= 500),
  artist_replied_at timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists reviews_artwork_idx on public.reviews (artwork_id, created_at desc);
create index if not exists reviews_artist_idx on public.reviews (artist_id, created_at desc);
create index if not exists reviews_buyer_idx on public.reviews (buyer_id);

-- Row Level Security: the buyer and the artist of a review can read it directly.
-- Everyone else reads reviews through the public_reviews view below.
alter table public.reviews enable row level security;

drop policy if exists "Participants can read their reviews" on public.reviews;
create policy "Participants can read their reviews"
  on public.reviews for select to authenticated
  using ((select auth.uid()) in (buyer_id, artist_id));

drop policy if exists "Buyers can delete their own reviews" on public.reviews;
create policy "Buyers can delete their own reviews"
  on public.reviews for delete to authenticated
  using ((select auth.uid()) = buyer_id);

drop policy if exists "Admins can delete any review" on public.reviews;
create policy "Admins can delete any review"
  on public.reviews for delete to authenticated
  using (public.is_admin());

-- No insert or update policies: reviews are written only by the functions below.
revoke all on public.reviews from anon, authenticated;
grant select, delete on public.reviews to authenticated;

-- Keep each artwork's average rating and review count up to date
create or replace function public.refresh_artwork_rating()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  target uuid;
begin
  target := coalesce(new.artwork_id, old.artwork_id);

  update public.artworks a
  set rating_count = (select count(*) from public.reviews r where r.artwork_id = target),
      rating_avg = coalesce((select round(avg(r.rating)::numeric, 2) from public.reviews r where r.artwork_id = target), 0)
  where a.id = target;

  return null;
end;
$$;

revoke execute on function public.refresh_artwork_rating() from public, anon, authenticated;

drop trigger if exists refresh_artwork_rating on public.reviews;
create trigger refresh_artwork_rating
  after insert or update of rating or delete on public.reviews
  for each row execute function public.refresh_artwork_rating();

-- Write a review for an item the customer received. Returns the new review id.
create or replace function public.create_review(
  p_order_item_id uuid,
  p_rating integer,
  p_title text,
  p_body text
)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  buyer uuid := (select auth.uid());
  item record;
  clean_title text := nullif(btrim(coalesce(p_title, '')), '');
  clean_body text := nullif(btrim(coalesce(p_body, '')), '');
  new_id uuid;
begin
  if buyer is null then
    raise exception 'SINAG: Please log in to write a review';
  end if;

  select oi.id, oi.artwork_id, o.artist_id, o.status
  into item
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where oi.id = p_order_item_id and o.buyer_id = buyer;

  if not found then
    raise exception 'SINAG: We could not find this purchase';
  end if;
  if item.status <> 'delivered' then
    raise exception 'SINAG: You can write a review after your order is delivered';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'SINAG: Please choose a rating from 1 to 5 stars';
  end if;
  if clean_title is not null and char_length(clean_title) > 100 then
    raise exception 'SINAG: The review title must be 100 characters or fewer';
  end if;
  if clean_body is not null and char_length(clean_body) > 1000 then
    raise exception 'SINAG: The review must be 1000 characters or fewer';
  end if;

  insert into public.reviews (order_item_id, artwork_id, artist_id, buyer_id, rating, title, body)
  values (item.id, item.artwork_id, item.artist_id, buyer, p_rating, clean_title, clean_body)
  returning id into new_id;

  return new_id;
exception
  when unique_violation then
    raise exception 'SINAG: You have already reviewed this item';
end;
$$;

-- Change your own review
create or replace function public.update_my_review(
  p_review_id uuid,
  p_rating integer,
  p_title text,
  p_body text
)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  buyer uuid := (select auth.uid());
  clean_title text := nullif(btrim(coalesce(p_title, '')), '');
  clean_body text := nullif(btrim(coalesce(p_body, '')), '');
begin
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'SINAG: Please choose a rating from 1 to 5 stars';
  end if;
  if clean_title is not null and char_length(clean_title) > 100 then
    raise exception 'SINAG: The review title must be 100 characters or fewer';
  end if;
  if clean_body is not null and char_length(clean_body) > 1000 then
    raise exception 'SINAG: The review must be 1000 characters or fewer';
  end if;

  update public.reviews
  set rating = p_rating, title = clean_title, body = clean_body, updated_at = now()
  where id = p_review_id and buyer_id = buyer;

  if not found then
    raise exception 'SINAG: Review not found';
  end if;
end;
$$;

-- The artist answers a review of their work (an empty reply removes it)
create or replace function public.reply_to_review(p_review_id uuid, p_reply text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  seller uuid := (select auth.uid());
  clean_reply text := nullif(btrim(coalesce(p_reply, '')), '');
begin
  if clean_reply is not null and char_length(clean_reply) > 500 then
    raise exception 'SINAG: The reply must be 500 characters or fewer';
  end if;

  update public.reviews
  set artist_reply = clean_reply,
      artist_replied_at = case when clean_reply is null then null else now() end
  where id = p_review_id and artist_id = seller;

  if not found then
    raise exception 'SINAG: Review not found';
  end if;
end;
$$;

revoke execute on function public.create_review(uuid, integer, text, text) from public, anon;
revoke execute on function public.update_my_review(uuid, integer, text, text) from public, anon;
revoke execute on function public.reply_to_review(uuid, text) from public, anon;
grant  execute on function public.create_review(uuid, integer, text, text) to authenticated;
grant  execute on function public.update_my_review(uuid, integer, text, text) to authenticated;
grant  execute on function public.reply_to_review(uuid, text) to authenticated;

-- Public reviews (visitors can read them): reviews of PUBLISHED artworks, with a private-friendly name
create or replace view public.public_reviews as
select
  r.id,
  r.artwork_id,
  r.artist_id,
  r.rating,
  r.title,
  r.body,
  r.created_at,
  r.updated_at,
  r.artist_reply,
  r.artist_replied_at,
  case
    when p.full_name is null or btrim(p.full_name) = '' then 'Customer'
    when position(' ' in btrim(p.full_name)) = 0 then btrim(p.full_name)
    else split_part(btrim(p.full_name), ' ', 1)
         || ' ' || upper(left(regexp_replace(btrim(p.full_name), '^.* ', ''), 1)) || '.'
  end as reviewer_name,
  a.title as artwork_title
from public.reviews r
join public.artworks a on a.id = r.artwork_id and a.status = 'published'
join public.profiles p on p.id = r.buyer_id;

revoke all on public.public_reviews from anon, authenticated;
grant select on public.public_reviews to anon, authenticated;
