-- ============================================================
-- Sarihaya: checkout and orders
-- Run AFTER database/cart.sql, messages.sql, items.sql and artist_profiles.sql. Safe to run more than once.
--
-- How it works:
--   * The buyer checks out with ONE function (place_order). It runs inside the database, so it:
--       - reads prices and stock from the artworks (never from the browser)
--       - locks the artworks, checks stock, lowers the stock, creates the orders and empties the cart
--         all together: either everything happens or nothing does
--       - creates one order per artist (each artist ships their own items)
--   * Orders can ONLY be created and changed through the functions below. The browser has no
--     direct write access to the orders tables.
--   * Money is NOT processed online yet. Payment is "cash on delivery" or "direct payment to the
--     artist" and the artist marks the order as paid.
-- Order history is kept: accounts and artworks that have orders cannot be deleted.
-- ============================================================

create sequence if not exists public.order_number_seq;

-- 1. Orders (one per buyer + artist per checkout)
create table if not exists public.orders (
  id             uuid primary key default gen_random_uuid(),
  order_number   text not null unique,
  buyer_id       uuid not null references public.profiles(id) on delete restrict,
  artist_id      uuid not null references public.profiles(id) on delete restrict,
  status         text not null default 'placed'
                   check (status in ('placed', 'confirmed', 'preparing', 'shipped', 'delivered', 'cancelled')),
  payment_method text not null check (payment_method in ('cod', 'direct_transfer')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'paid')),
  subtotal       numeric(10,2) not null check (subtotal >= 0),
  shipping_fee   numeric(8,2)  not null check (shipping_fee >= 0),
  total          numeric(10,2) not null check (total = subtotal + shipping_fee),
  recipient_name text not null check (char_length(recipient_name) between 2 and 100),
  contact_phone  text not null check (char_length(contact_phone) between 7 and 30),
  address_line   text not null check (char_length(address_line) between 5 and 200),
  city           text not null check (char_length(city) between 2 and 100),
  province       text not null check (char_length(province) between 2 and 100),
  postal_code    text not null check (postal_code ~ '^[0-9]{4}$'),
  delivery_notes text check (delivery_notes is null or char_length(delivery_notes) <= 300),
  cancel_reason  text check (cancel_reason is null or char_length(cancel_reason) <= 500),
  placed_at      timestamptz not null default now(),
  confirmed_at   timestamptz,
  preparing_at   timestamptz,
  shipped_at     timestamptz,
  delivered_at   timestamptz,
  cancelled_at   timestamptz,
  check (buyer_id <> artist_id)
);

create index if not exists orders_buyer_idx on public.orders (buyer_id, placed_at desc);
create index if not exists orders_artist_idx on public.orders (artist_id, status, placed_at desc);

-- 2. The items in an order: a snapshot of title and price at the time of purchase
create table if not exists public.order_items (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references public.orders(id) on delete cascade,
  artwork_id uuid not null references public.artworks(id) on delete restrict,
  title      text not null,
  unit_price numeric(10,2) not null check (unit_price >= 0),
  quantity   integer not null check (quantity between 1 and 99),
  image_path text,
  thumb_path text
);

-- For databases created before previews existed
alter table public.order_items add column if not exists thumb_path text;

create index if not exists order_items_order_idx on public.order_items (order_id);

-- 3. Row Level Security: only the buyer and the artist of an order can see it. Nobody can write.
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

drop policy if exists "Participants can read their orders" on public.orders;
create policy "Participants can read their orders"
  on public.orders for select to authenticated
  using ((select auth.uid()) in (buyer_id, artist_id));

drop policy if exists "Participants can read their order items" on public.order_items;
create policy "Participants can read their order items"
  on public.order_items for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_id and (select auth.uid()) in (o.buyer_id, o.artist_id)
  ));

revoke all on public.orders, public.order_items from anon, authenticated;
grant select on public.orders, public.order_items to authenticated;

-- 4. Order list view: the person's own orders with BOTH names (names only, never emails)
create or replace view public.my_orders as
select
  o.*,
  bp.full_name as buyer_name,
  ap.full_name as artist_name
from public.orders o
join public.profiles bp on bp.id = o.buyer_id
join public.profiles ap on ap.id = o.artist_id
where (select auth.uid()) in (o.buyer_id, o.artist_id);

revoke all on public.my_orders from anon, authenticated;
grant select on public.my_orders to authenticated;

-- 5. Checkout. Messages starting with "SINAG:" are shown to the buyer as they are.
create or replace function public.place_order(
  p_recipient_name text,
  p_contact_phone  text,
  p_address_line   text,
  p_city           text,
  p_province       text,
  p_postal_code    text,
  p_delivery_notes text,
  p_payment_method text
)
returns uuid[]
language plpgsql
security definer set search_path = ''
as $$
declare
  buyer uuid := (select auth.uid());
  buyer_role public.user_role;
  line record;
  seller record;
  line_count integer := 0;
  recent_orders integer;
  new_order_id uuid;
  order_ids uuid[] := '{}';
  v_subtotal numeric(10,2);
  v_shipping numeric(8,2);
  v_notes text;
begin
  if buyer is null then
    raise exception 'SINAG: Please log in to place an order';
  end if;

  select role into buyer_role from public.profiles where id = buyer;
  if buyer_role is null or buyer_role <> 'buyer' then
    raise exception 'SINAG: This account cannot place orders';
  end if;

  -- Clean and check the delivery details (the website checks too, this is the real guard)
  p_recipient_name := btrim(coalesce(p_recipient_name, ''));
  p_contact_phone  := btrim(coalesce(p_contact_phone, ''));
  p_address_line   := btrim(coalesce(p_address_line, ''));
  p_city           := btrim(coalesce(p_city, ''));
  p_province       := btrim(coalesce(p_province, ''));
  p_postal_code    := btrim(coalesce(p_postal_code, ''));
  v_notes          := nullif(btrim(coalesce(p_delivery_notes, '')), '');

  if char_length(p_recipient_name) not between 2 and 100 then raise exception 'SINAG: Please enter the recipient name'; end if;
  if char_length(p_contact_phone) not between 7 and 30 then raise exception 'SINAG: Please enter a valid contact number'; end if;
  -- Philippine mobile (09XX XXX XXXX) or landline with area code, with or without +63
  if regexp_replace(p_contact_phone, '[[:space:]().-]', '', 'g') !~ '^([+]?63|0)?(9[0-9]{9}|2[0-9]{8}|[3-8][0-9]{8})$' then
    raise exception 'SINAG: Please enter a valid Philippine contact number';
  end if;
  if char_length(p_address_line) not between 5 and 200 then raise exception 'SINAG: Please enter the street address'; end if;
  if char_length(p_city) not between 2 and 100 then raise exception 'SINAG: Please enter the city'; end if;
  if char_length(p_province) not between 2 and 100 then raise exception 'SINAG: Please enter the province'; end if;
  if p_postal_code !~ '^[0-9]{4}$' then raise exception 'SINAG: The postal code must be 4 digits'; end if;
  if p_postal_code::integer not between 400 and 9811 then raise exception 'SINAG: Please enter a valid Philippine postal code'; end if;
  if v_notes is not null and char_length(v_notes) > 300 then raise exception 'SINAG: Delivery notes must be 300 characters or fewer'; end if;
  if p_payment_method not in ('cod', 'direct_transfer') then raise exception 'SINAG: Please choose a payment method'; end if;

  -- Slow down floods of orders
  select count(*) into recent_orders from public.orders where buyer_id = buyer and placed_at > now() - interval '1 hour';
  if recent_orders >= 20 then
    raise exception 'SINAG: You are placing orders too quickly. Please try again later';
  end if;

  -- Lock the artworks in the cart (always in the same order, to avoid deadlocks) and check every line
  for line in
    select ci.quantity, a.title, a.stock, a.status, a.artist_id
    from public.cart_items ci
    join public.artworks a on a.id = ci.artwork_id
    where ci.user_id = buyer
    order by a.id
    for update of a
  loop
    line_count := line_count + 1;
    if line.status <> 'published' or line.artist_id = buyer then
      raise exception 'SINAG: "%" is no longer available. Please remove it from your cart.', line.title;
    end if;
    if line.stock < line.quantity then
      raise exception 'SINAG: "%" does not have enough stock (% left). Please lower the quantity.', line.title, line.stock;
    end if;
  end loop;

  if line_count = 0 then
    raise exception 'SINAG: Your cart is empty';
  end if;

  -- One order per artist
  for seller in
    select a.artist_id
    from public.cart_items ci
    join public.artworks a on a.id = ci.artwork_id
    where ci.user_id = buyer
    group by a.artist_id
    order by a.artist_id
  loop
    select coalesce(sum(a.price * ci.quantity), 0) into v_subtotal
    from public.cart_items ci
    join public.artworks a on a.id = ci.artwork_id
    where ci.user_id = buyer and a.artist_id = seller.artist_id;

    select ap.shipping_fee into v_shipping from public.artist_profiles ap where ap.artist_id = seller.artist_id;
    v_shipping := coalesce(v_shipping, 0);

    insert into public.orders (
      order_number, buyer_id, artist_id, payment_method, subtotal, shipping_fee, total,
      recipient_name, contact_phone, address_line, city, province, postal_code, delivery_notes
    ) values (
      'ST-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.order_number_seq')::text, 6, '0'),
      buyer, seller.artist_id, p_payment_method, v_subtotal, v_shipping, v_subtotal + v_shipping,
      p_recipient_name, p_contact_phone, p_address_line, p_city, p_province, p_postal_code, v_notes
    ) returning id into new_order_id;

    -- Make sure the buyer and the artist can talk about the order (artists cannot start chats themselves)
    insert into public.conversations (buyer_id, artist_id)
    values (buyer, seller.artist_id)
    on conflict (buyer_id, artist_id) do nothing;

    insert into public.order_items (order_id, artwork_id, title, unit_price, quantity, image_path, thumb_path)
    select new_order_id, a.id, a.title, a.price, ci.quantity, a.image_path, a.thumb_path
    from public.cart_items ci
    join public.artworks a on a.id = ci.artwork_id
    where ci.user_id = buyer and a.artist_id = seller.artist_id;

    update public.artworks a
    set stock = a.stock - ci.quantity
    from public.cart_items ci
    where ci.artwork_id = a.id and ci.user_id = buyer and a.artist_id = seller.artist_id;

    order_ids := order_ids || new_order_id;
  end loop;

  delete from public.cart_items where user_id = buyer;

  return order_ids;
end;
$$;

-- 6. Artist: move an order forward, or cancel it (cancelling puts the items back in stock)
create or replace function public.set_order_status(p_order_id uuid, p_status text, p_note text default null)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  seller uuid := (select auth.uid());
  o public.orders;
  clean_note text;
begin
  select * into o from public.orders where id = p_order_id and artist_id = seller for update;
  if not found then
    raise exception 'SINAG: Order not found';
  end if;

  clean_note := nullif(btrim(coalesce(p_note, '')), '');
  if clean_note is not null and char_length(clean_note) > 500 then
    raise exception 'SINAG: The note must be 500 characters or fewer';
  end if;

  if o.status = 'placed' and p_status = 'confirmed' then
    update public.orders set status = 'confirmed', confirmed_at = now() where id = o.id;
  elsif o.status = 'confirmed' and p_status = 'preparing' then
    update public.orders set status = 'preparing', preparing_at = now() where id = o.id;
  elsif o.status = 'preparing' and p_status = 'shipped' then
    update public.orders set status = 'shipped', shipped_at = now() where id = o.id;
  elsif o.status in ('placed', 'confirmed', 'preparing') and p_status = 'cancelled' then
    if clean_note is null or char_length(clean_note) < 5 then
      raise exception 'SINAG: Please give the customer a reason (at least 5 characters)';
    end if;
    update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = clean_note where id = o.id;
    update public.artworks a set stock = a.stock + oi.quantity
    from public.order_items oi
    where oi.order_id = o.id and a.id = oi.artwork_id;
  else
    raise exception 'SINAG: That status change is not allowed';
  end if;
end;
$$;

-- 7. Buyer: cancel an order that the artist has not confirmed yet
create or replace function public.cancel_my_order(p_order_id uuid, p_note text default null)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  buyer uuid := (select auth.uid());
  o public.orders;
  clean_note text;
begin
  select * into o from public.orders where id = p_order_id and buyer_id = buyer for update;
  if not found then
    raise exception 'SINAG: Order not found';
  end if;
  if o.status <> 'placed' then
    raise exception 'SINAG: This order can no longer be cancelled here. Please message the artist.';
  end if;

  clean_note := nullif(btrim(coalesce(p_note, '')), '');
  if clean_note is not null and char_length(clean_note) > 500 then
    raise exception 'SINAG: The note must be 500 characters or fewer';
  end if;

  update public.orders
  set status = 'cancelled', cancelled_at = now(), cancel_reason = coalesce(clean_note, 'Cancelled by the customer')
  where id = o.id;

  update public.artworks a set stock = a.stock + oi.quantity
  from public.order_items oi
  where oi.order_id = o.id and a.id = oi.artwork_id;
end;
$$;

-- 8. Buyer: confirm the order arrived ("Order received"). Cash on delivery is then paid.
create or replace function public.confirm_order_received(p_order_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  buyer uuid := (select auth.uid());
  o public.orders;
begin
  select * into o from public.orders where id = p_order_id and buyer_id = buyer for update;
  if not found then
    raise exception 'SINAG: Order not found';
  end if;
  if o.status <> 'shipped' then
    raise exception 'SINAG: You can confirm an order after the artist has shipped it';
  end if;

  update public.orders
  set status = 'delivered',
      delivered_at = now(),
      payment_status = case when payment_method = 'cod' then 'paid' else payment_status end
  where id = o.id;

  -- Count the delivered units (shown as "sold" on artworks and portfolios)
  update public.artworks a
  set sold_count = a.sold_count + oi.quantity
  from public.order_items oi
  where oi.order_id = o.id and a.id = oi.artwork_id;
end;
$$;

-- 9. Artist: record that a direct payment was received
create or replace function public.mark_order_paid(p_order_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  seller uuid := (select auth.uid());
  o public.orders;
begin
  select * into o from public.orders where id = p_order_id and artist_id = seller for update;
  if not found then
    raise exception 'SINAG: Order not found';
  end if;
  if o.status not in ('confirmed', 'preparing', 'shipped', 'delivered') or o.payment_status <> 'unpaid' then
    raise exception 'SINAG: This order cannot be marked as paid right now';
  end if;

  update public.orders set payment_status = 'paid' where id = o.id;
end;
$$;

revoke execute on function public.place_order(text, text, text, text, text, text, text, text) from public, anon;
revoke execute on function public.set_order_status(uuid, text, text) from public, anon;
revoke execute on function public.cancel_my_order(uuid, text) from public, anon;
revoke execute on function public.confirm_order_received(uuid) from public, anon;
revoke execute on function public.mark_order_paid(uuid) from public, anon;

grant execute on function public.place_order(text, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.set_order_status(uuid, text, text) to authenticated;
grant execute on function public.cancel_my_order(uuid, text) to authenticated;
grant execute on function public.confirm_order_received(uuid) to authenticated;
grant execute on function public.mark_order_paid(uuid) to authenticated;
