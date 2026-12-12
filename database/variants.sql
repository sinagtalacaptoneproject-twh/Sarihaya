-- ============================================================
-- Sarihaya: artwork options (the pictures after the cover)
-- Run AFTER database/orders.sql. Safe to run more than once.
-- If you run orders.sql again later, run this file again afterwards.
-- ============================================================

-- The chosen picture. One cart row per artwork AND option.
alter table public.cart_items
  add column if not exists image_id uuid references public.artwork_images(id) on delete cascade;
alter table public.cart_items drop constraint if exists cart_items_user_id_artwork_id_key;
alter table public.cart_items drop constraint if exists cart_items_user_artwork_image_key;
alter table public.cart_items
  add constraint cart_items_user_artwork_image_key unique nulls not distinct (user_id, artwork_id, image_id);
grant insert (image_id) on public.cart_items to authenticated;

-- The chosen picture must belong to the same artwork
create or replace function public.check_cart_option()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if new.image_id is not null and not exists (
    select 1 from public.artwork_images i where i.id = new.image_id and i.artwork_id = new.artwork_id
  ) then
    raise exception 'SINAG: That option does not belong to this artwork';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_cart_option() from public, anon, authenticated;
drop trigger if exists check_cart_option on public.cart_items;
create trigger check_cart_option before insert or update on public.cart_items
  for each row execute function public.check_cart_option();

-- The order functions from orders.sql, updated so one artwork can be on several lines.
-- The order item keeps the chosen option's name and picture, so buyer and artist both see it.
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
    select ci.quantity, ci.image_id, a.id as artwork_id, a.title, a.stock, a.status, a.artist_id,
           (select sum(c.quantity) from public.cart_items c where c.user_id = buyer and c.artwork_id = a.id) as total_quantity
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
    if line.stock < line.total_quantity then
      raise exception 'SINAG: "%" does not have enough stock (% left). Please lower the quantity.', line.title, line.stock;
    end if;
    -- Artworks with options (two or more pictures after the cover) need a valid choice
    if (select count(*) from public.artwork_images i where i.artwork_id = line.artwork_id) > 2
       and (line.image_id is null or line.image_id = (
         select i.id from public.artwork_images i where i.artwork_id = line.artwork_id
         order by i.position, i.created_at limit 1)) then
      raise exception 'SINAG: Please remove "%" from your cart and add it again with an option.', line.title;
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
    select new_order_id, a.id,
           a.title || coalesce(' (' || i.alt_text || ')', ''),
           a.price, ci.quantity,
           coalesce(i.path, a.image_path),
           case when i.id is null then a.thumb_path else i.thumb_path end
    from public.cart_items ci
    join public.artworks a on a.id = ci.artwork_id
    left join public.artwork_images i on i.id = ci.image_id
    where ci.user_id = buyer and a.artist_id = seller.artist_id;

    update public.artworks a
    set stock = a.stock - ci.quantity
    from (select artwork_id, sum(quantity)::integer as quantity
          from public.cart_items where user_id = buyer group by artwork_id) ci
    where ci.artwork_id = a.id and a.artist_id = seller.artist_id;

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
    from (select artwork_id, sum(quantity)::integer as quantity from public.order_items
          where order_id = o.id group by artwork_id) oi
    where a.id = oi.artwork_id;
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
  from (select artwork_id, sum(quantity)::integer as quantity from public.order_items
        where order_id = o.id group by artwork_id) oi
  where a.id = oi.artwork_id;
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
  from (select artwork_id, sum(quantity)::integer as quantity from public.order_items
        where order_id = o.id group by artwork_id) oi
  where a.id = oi.artwork_id;
end;
$$;

