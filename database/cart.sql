-- ============================================================
-- Sarihaya: shopping cart
-- Run AFTER database/schema.sql and database/artworks.sql. Safe to run more than once.
-- Each user can see and change ONLY their own cart.
-- ============================================================

-- 1. Cart items: one row per artwork in a user's cart
create table if not exists public.cart_items (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  artwork_id uuid not null references public.artworks(id) on delete cascade,
  quantity   integer not null check (quantity between 1 and 99),
  created_at timestamptz not null default now(),
  unique (user_id, artwork_id)
);

create index if not exists cart_items_user_idx on public.cart_items (user_id);

-- 2. Helper: may the logged-in user put this artwork (in this quantity) in a cart?
--    Yes only if: the artwork is published, enough is in stock, it is NOT their own artwork,
--    and they are a buyer or artist (admins do not shop).
--    (security definer, so it can check artworks that buyers are not allowed to read directly)
create or replace function public.can_cart_artwork(p_artwork_id uuid, p_quantity integer)
returns boolean
language sql
security definer set search_path = ''
stable
as $$
  select
    exists (
      select 1 from public.artworks a
      where a.id = p_artwork_id
        and a.status = 'published'
        and a.artist_id <> (select auth.uid())
        and a.stock >= p_quantity
    )
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role in ('buyer', 'artist')
    );
$$;

revoke execute on function public.can_cart_artwork(uuid, integer) from public, anon;
grant  execute on function public.can_cart_artwork(uuid, integer) to authenticated;

-- 3. Row Level Security: everyone works only with their own cart
alter table public.cart_items enable row level security;

drop policy if exists "Users can read their own cart" on public.cart_items;
create policy "Users can read their own cart"
  on public.cart_items for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can add to their own cart" on public.cart_items;
create policy "Users can add to their own cart"
  on public.cart_items for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and public.can_cart_artwork(artwork_id, quantity)
  );

drop policy if exists "Users can change their own cart" on public.cart_items;
create policy "Users can change their own cart"
  on public.cart_items for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and public.can_cart_artwork(artwork_id, quantity)
  );

drop policy if exists "Users can remove from their own cart" on public.cart_items;
create policy "Users can remove from their own cart"
  on public.cart_items for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 4. Table permissions (a second layer on top of RLS). Only the quantity can be edited.
revoke all on public.cart_items from anon, authenticated;
grant select, delete on public.cart_items to authenticated;
grant insert (user_id, artwork_id, quantity) on public.cart_items to authenticated;
grant update (quantity) on public.cart_items to authenticated;

-- 5. Cart view: the user's cart items with CURRENT artwork details (price, stock, availability).
--    Shows only the asking user's own items (see the WHERE line). Names only, never emails.
create or replace view public.my_cart as
select
  ci.id,
  ci.artwork_id,
  ci.quantity,
  ci.created_at,
  a.title,
  a.price,
  a.stock,
  a.image_url,
  a.alt_text,
  a.artist_id,
  p.full_name as artist_name,
  (a.status = 'published') as is_available,
  a.image_path,
  a.thumb_path
from public.cart_items ci
join public.artworks a on a.id = ci.artwork_id
join public.profiles p on p.id = a.artist_id
where ci.user_id = (select auth.uid());

revoke all on public.my_cart from anon, authenticated;
grant select on public.my_cart to authenticated;
