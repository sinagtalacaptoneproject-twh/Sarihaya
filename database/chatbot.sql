-- ============================================================
-- Sarihaya: help chatbot (rule-based, no AI)
-- Run AFTER database/schema.sql. Safe to run more than once.
--
-- How it works
--   * chatbot_topics   the big buttons (Shopping & payment, Orders & delivery ...)
--   * chatbot_rules    one row = one question and its ready-made answer. A message is matched to a rule by
--                      its keywords (the matching itself is done by js/utils/chatMatcher.js). A rule can have
--                      "follow-up" rules (parent_id) that are offered as buttons right after its answer.
--   * chatbot_messages the greeting, the "I do not know" text and the log in notice
--   * chatbot_unanswered   messages the bot could not answer, saved WITHOUT the person's name so admins can
--                      add the missing answers
--
-- Everyone can read the active rows (visitors too). Only admins can add, change or remove rows,
-- for example in Supabase: Table Editor -> chatbot_rules. No code change is needed to add an answer.
--
-- Keyword tips (the trigger below lowercases and tidies them for you)
--   * "track*"          ends with *: matches track, tracking, tracked ...
--   * "cash on delivery" more than one word: the words must appear together, and it counts for more
--   * exclude_words     if one of these appears, the rule is skipped (for example "commission" on the
--                       "cancel my order" rule)
--   * audiences         who sees the rule: visitor (not logged in), buyer, artist
--   * links             up to 3 buttons: [{"label":"Open My Orders","route":"myOrders","query":"tab=pending"}]
--                       "route" is a name from ROUTES in js/config/constants.js
--   * action            optional: order_counts or seller_status add a line about the logged in person
--
-- Admin query: what are people asking that the bot cannot answer?
--   select message, count(*) from public.chatbot_unanswered group by message order by count(*) desc;
-- ============================================================

-- 1. Tables ---------------------------------------------------------------------
create table if not exists public.chatbot_topics (
  id         uuid primary key default gen_random_uuid(),
  title      text not null unique check (char_length(title) between 1 and 60),
  sort_order integer not null default 0,
  is_active  boolean not null default true
);

create table if not exists public.chatbot_rules (
  id          uuid primary key default gen_random_uuid(),
  topic_id    uuid references public.chatbot_topics(id) on delete set null,
  parent_id   uuid references public.chatbot_rules(id) on delete set null check (parent_id is distinct from id),
  title       text not null unique check (char_length(title) between 1 and 100),
  keywords    text[] not null default '{}',
  exclude_words text[] not null default '{}',
  answer      text not null check (char_length(answer) between 1 and 1500),
  links       jsonb not null default '[]'::jsonb
              check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 3),
  action      text check (action is null or action in ('order_counts', 'seller_status')),
  audiences   text[] not null default array['visitor', 'buyer', 'artist']
              check (cardinality(audiences) > 0 and audiences <@ array['visitor', 'buyer', 'artist']),
  show_in_menu boolean not null default true,
  show_topics  boolean not null default false,
  priority    integer not null default 0,
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists chatbot_rules_topic_idx on public.chatbot_rules (topic_id);
create index if not exists chatbot_rules_parent_idx on public.chatbot_rules (parent_id);

create table if not exists public.chatbot_messages (
  key  text primary key check (key in ('welcome', 'topic_intro', 'fallback', 'login_needed')),
  body text not null check (char_length(body) between 1 and 600)
);

create table if not exists public.chatbot_unanswered (
  id         uuid primary key default gen_random_uuid(),
  message    text not null check (char_length(message) between 1 and 300),
  audience   text not null default 'visitor',
  created_at timestamptz not null default now()
);

-- 2. Tidy keywords before saving (lowercase, single spaces, no empty or very long ones) ---------
create or replace function public.chatbot_rules_clean()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  bad boolean;
begin
  new.title := btrim(new.title);

  new.keywords := coalesce((
    select array_agg(distinct k order by k)
    from (select lower(btrim(regexp_replace(x, '\s+', ' ', 'g'))) as k from unnest(new.keywords) as x) s
    where k <> ''
  ), '{}');
  new.exclude_words := coalesce((
    select array_agg(distinct k order by k)
    from (select lower(btrim(regexp_replace(x, '\s+', ' ', 'g'))) as k from unnest(new.exclude_words) as x) s
    where k <> ''
  ), '{}');

  if cardinality(new.keywords) > 40 or cardinality(new.exclude_words) > 20 then
    raise exception 'SINAG: Too many keywords (40 at most, and 20 exclude words)';
  end if;
  select exists (select 1 from unnest(new.keywords || new.exclude_words) as k where char_length(k) > 40) into bad;
  if bad then
    raise exception 'SINAG: A keyword can be 40 characters at most';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists chatbot_rules_clean_trigger on public.chatbot_rules;
create trigger chatbot_rules_clean_trigger
  before insert or update on public.chatbot_rules
  for each row execute function public.chatbot_rules_clean();

-- 3. Row Level Security -----------------------------------------------------------
alter table public.chatbot_topics     enable row level security;
alter table public.chatbot_rules      enable row level security;
alter table public.chatbot_messages   enable row level security;
alter table public.chatbot_unanswered enable row level security;

-- Everyone (visitors too) can read what is switched on
drop policy if exists "Anyone can read active topics" on public.chatbot_topics;
create policy "Anyone can read active topics"
  on public.chatbot_topics for select to anon, authenticated using (is_active);

drop policy if exists "Anyone can read active rules" on public.chatbot_rules;
create policy "Anyone can read active rules"
  on public.chatbot_rules for select to anon, authenticated using (is_active);

drop policy if exists "Anyone can read chatbot messages" on public.chatbot_messages;
create policy "Anyone can read chatbot messages"
  on public.chatbot_messages for select to anon, authenticated using (true);

-- Admins can read everything (also switched off rows) and change it
drop policy if exists "Admins manage topics" on public.chatbot_topics;
create policy "Admins manage topics"
  on public.chatbot_topics for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins manage rules" on public.chatbot_rules;
create policy "Admins manage rules"
  on public.chatbot_rules for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins manage chatbot messages" on public.chatbot_messages;
create policy "Admins manage chatbot messages"
  on public.chatbot_messages for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins read unanswered questions" on public.chatbot_unanswered;
create policy "Admins read unanswered questions"
  on public.chatbot_unanswered for select to authenticated using (public.is_admin());

drop policy if exists "Admins remove unanswered questions" on public.chatbot_unanswered;
create policy "Admins remove unanswered questions"
  on public.chatbot_unanswered for delete to authenticated using (public.is_admin());

-- Table permissions (a second layer on top of RLS)
revoke all on public.chatbot_topics, public.chatbot_rules, public.chatbot_messages, public.chatbot_unanswered
  from anon, authenticated;
grant select on public.chatbot_topics, public.chatbot_rules, public.chatbot_messages to anon, authenticated;
grant insert, update, delete on public.chatbot_topics, public.chatbot_rules, public.chatbot_messages to authenticated;
grant select, delete on public.chatbot_unanswered to authenticated;

-- 4. Saving a question the bot could not answer ----------------------------------------
-- The browser cannot write to the table directly. This function checks the text, works out the
-- person's role itself (the browser cannot choose it) and never stores who asked.
create or replace function public.log_chatbot_question(p_message text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  clean    text := left(btrim(regexp_replace(coalesce(p_message, ''), '\s+', ' ', 'g')), 300);
  who      text;
begin
  if clean = '' then
    return;
  end if;

  -- Slow down floods from scripts: at most 300 saved questions per hour in total
  if (select count(*) from public.chatbot_unanswered where created_at > now() - interval '1 hour') >= 300 then
    return;
  end if;

  select p.role::text into who from public.profiles p where p.id = (select auth.uid());
  insert into public.chatbot_unanswered (message, audience) values (clean, coalesce(who, 'visitor'));
end;
$$;

revoke execute on function public.log_chatbot_question(text) from public;
grant  execute on function public.log_chatbot_question(text) to anon, authenticated;

-- 5. Starting content ---------------------------------------------------------------
-- "on conflict do nothing": running this file again never overwrites answers your admins have edited.

insert into public.chatbot_topics (title, sort_order) values
  ('Shopping & payment', 10),
  ('Orders & delivery', 20),
  ('Commissions', 30),
  ('Selling on Sarihaya', 40),
  ('My account', 50),
  ('About & contact', 60)
on conflict (title) do nothing;

insert into public.chatbot_messages (key, body) values
  ('welcome', 'Hello! I am the Sarihaya help assistant. I give ready-made answers to common questions. Choose a topic below or type your question.'),
  ('topic_intro', 'Here is what I can help with about {topic}. Choose a question:'),
  ('fallback', 'Sorry, I do not have an answer for that yet. Try different words, or choose a topic below.'),
  ('login_needed', 'Please log in first, then I can look that up for you.')
on conflict (key) do nothing;

-- How do I find artworks?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Shopping & payment'),
  null,
  'How do I find artworks?',
  array['find artworks', 'find an artwork', 'find art', 'search', 'browse', 'discover', 'categories', 'category', 'looking for', 'where can i buy']::text[],
  '{}'::text[],
  'Choose Discover in the menu. You can search by name, filter by category and price, show only artists who are open for commissions, and sort by newest, top rated, best selling or price.',
  '[{"label":"Go to Discover","route":"shop"}]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  true, false, 0, 10
) on conflict (title) do nothing;

-- How do I buy an artwork?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Shopping & payment'),
  null,
  'How do I buy an artwork?',
  array['buy', 'purchase', 'checkout', 'check out', 'add to cart', 'cart', 'place an order', 'place order', 'how to order', 'how do i order', 'bumili', 'paano bumili', 'paano mag order', 'paano umorder', 'mag order']::text[],
  '{}'::text[],
  'Open an artwork and tap Add to cart. Then open your cart and choose Checkout. Add your delivery address, choose how to pay and place your order.

Each artist ships their own items, so you may get a separate order for each artist.',
  '[{"label":"Open my cart","route":"cart"},{"label":"Browse artworks","route":"shop"}]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  true, false, 0, 20
) on conflict (title) do nothing;

-- What payment methods can I use?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Shopping & payment'),
  null,
  'What payment methods can I use?',
  array['pay', 'paying', 'payment', 'payments', 'payment method', 'payment methods', 'bayad', 'magbayad', 'cod', 'cash on delivery', 'how to pay']::text[],
  '{}'::text[],
  'At checkout you can choose between two ways to pay:
• Cash on delivery
• Direct payment to the artist

Online payment, such as GCash or cards, is not available yet.',
  '[]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  true, false, 0, 30
) on conflict (title) do nothing;

-- Can I pay with GCash or a card?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Shopping & payment'),
  (select id from public.chatbot_rules where title = 'What payment methods can I use?'),
  'Can I pay with GCash or a card?',
  array['gcash', 'maya', 'paymaya', 'pay with gcash', 'pay with a card', 'pay by card', 'use gcash', 'use a card', 'card', 'cards', 'credit card', 'credit cards', 'debit card', 'debit cards', 'online payment', 'bank transfer', 'paypal']::text[],
  '{}'::text[],
  'Not yet. Online payment is not available at the moment. For now you can choose cash on delivery or direct payment to the artist at checkout.',
  '[]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  false, false, 0, 40
) on conflict (title) do nothing;

-- How does direct payment work?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Shopping & payment'),
  (select id from public.chatbot_rules where title = 'What payment methods can I use?'),
  'How does direct payment work?',
  array['direct payment', 'direct transfer', 'pay the artist', 'pay artist', 'pay directly']::text[],
  '{}'::text[],
  'With direct payment, you pay the artist yourself. The artist marks your order as paid after they receive your payment. If you need the artist''s payment details, send them a message.',
  '[{"label":"Open Messages","route":"inbox"}]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  false, false, 0, 50
) on conflict (title) do nothing;

-- Why is my order not marked as paid?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Shopping & payment'),
  (select id from public.chatbot_rules where title = 'What payment methods can I use?'),
  'Why is my order not marked as paid?',
  array['marked as paid', 'not marked as paid', 'mark as paid', 'not paid', 'paid status', 'already paid', 'i paid', 'paid']::text[],
  '{}'::text[],
  'The artist marks an order as paid after receiving your payment. If you already paid, message the artist so they can update your order.',
  '[{"label":"Open Messages","route":"inbox"}]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  false, false, 0, 60
) on conflict (title) do nothing;

-- How much is shipping?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Shopping & payment'),
  null,
  'How much is shipping?',
  array['shipping', 'shipping fee', 'shipping cost', 'delivery fee', 'delivery charge', 'free shipping', 'padala', 'magkano ang shipping']::text[],
  '{}'::text[],
  'Each artist sets one flat shipping fee for each order. If the fee is 0, shipping is free. You can see your total at checkout before you place your order.

If you buy from more than one artist, each artist ships separately, so each order has its own fee.',
  '[]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  true, false, 0, 70
) on conflict (title) do nothing;

-- How do I track my order?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Orders & delivery'),
  null,
  'How do I track my order?',
  array['track*', 'where is my order', 'order status', 'order progress', 'my order', 'my orders', 'my purchases', 'nasaan na ang order', 'saan na ang order']::text[],
  '{}'::text[],
  'Go to Profile, then My Purchases, or open My Orders. Each order shows its progress from Order placed to Delivered. Tap an order to see every step.',
  '[{"label":"Open My Orders","route":"myOrders"}]'::jsonb,
  'order_counts',
  array['visitor', 'buyer']::text[],
  true, false, 0, 80
) on conflict (title) do nothing;

-- What do the order statuses mean?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Orders & delivery'),
  (select id from public.chatbot_rules where title = 'How do I track my order?'),
  'What do the order statuses mean?',
  array['statuses', 'status mean', 'what does placed mean', 'what does confirmed mean', 'what does shipped mean', 'what does preparing mean', 'order steps', 'progress steps']::text[],
  '{}'::text[],
  'Your order moves through these steps:
1. Order placed: your order was sent to the artist.
2. Confirmed: the artist accepted your order.
3. Preparing: the artist is getting it ready.
4. Shipped: your order is on its way.
5. Delivered: you received your order.

An order can also be Cancelled. That means it will not be delivered.',
  '[]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  false, false, 0, 90
) on conflict (title) do nothing;

-- How do I confirm that I received my order?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Orders & delivery'),
  (select id from public.chatbot_rules where title = 'How do I track my order?'),
  'How do I confirm that I received my order?',
  array['received my order', 'i received', 'order arrived', 'order received', 'it arrived', 'i got my order', 'confirm received', 'dumating na', 'natanggap']::text[],
  '{}'::text[],
  'Open the order in My Orders and tap I received my order. The order is then marked Delivered, and you can leave a review.',
  '[{"label":"Orders to receive","route":"myOrders","query":"tab=to-receive"}]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  false, false, 0, 100
) on conflict (title) do nothing;

-- Can I cancel my order?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Orders & delivery'),
  null,
  'Can I cancel my order?',
  array['cancel*', 'cancel order', 'cancel my order', 'cancel an order', 'kanselahin']::text[],
  array['commission', 'commissions', 'request', 'requests']::text[],
  'You can cancel an order yourself while its status is still Order placed, before the artist confirms it. Open the order in My Orders and tap Cancel order.

If the artist already confirmed it, please message the artist.',
  '[{"label":"Open My Orders","route":"myOrders"},{"label":"Open Messages","route":"inbox"}]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  true, false, 0, 110
) on conflict (title) do nothing;

-- How long will delivery take?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Orders & delivery'),
  null,
  'How long will delivery take?',
  array['how long will delivery take', 'how long does delivery take', 'how long is delivery', 'how long does shipping take', 'delivery time', 'has not arrived', 'not arrived', 'hasn t arrived', 'haven t received', 'not received', 'still waiting', 'when will it arrive', 'when will my order arrive', 'when will i receive', 'ilang araw', 'gaano katagal', 'delayed', 'arrive']::text[],
  '{}'::text[],
  'Delivery time depends on the artist and where you live. Handmade pieces can also take time to prepare.

You can follow your order in My Orders. For an estimate, message the artist.',
  '[{"label":"Open My Orders","route":"myOrders"},{"label":"Open Messages","route":"inbox"}]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  true, false, 0, 120
) on conflict (title) do nothing;

-- Returns and damaged items
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Orders & delivery'),
  null,
  'Returns and damaged items',
  array['return*', 'refund*', 'exchange', 'money back', 'damaged', 'broken', 'wrong item', 'not what i ordered', 'defective', 'replacement', 'sira']::text[],
  '{}'::text[],
  'Returns and refunds are not handled automatically in the app yet. If your item arrived damaged or is not what you ordered, message the artist as soon as you can and include a photo. Together you can agree on a solution.',
  '[{"label":"Open Messages","route":"inbox"}]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  true, false, 0, 130
) on conflict (title) do nothing;

-- How do I leave a review?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Orders & delivery'),
  null,
  'How do I leave a review?',
  array['review*', 'rate', 'rating', 'ratings', 'leave a review', 'write a review', 'feedback', 'stars']::text[],
  '{}'::text[],
  'After your order is Delivered, open My Orders and choose To review. Rate the piece with stars and write a short review. Only people who bought the piece can review it.',
  '[{"label":"Orders to review","route":"myOrders","query":"tab=to-review"}]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  true, false, 0, 140
) on conflict (title) do nothing;

-- How do I request a commission?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Commissions'),
  null,
  'How do I request a commission?',
  array['commission', 'commissions', 'custom order', 'custom artwork', 'custom made', 'request a commission', 'ipagawa', 'customize', 'made to order', 'personalized']::text[],
  '{}'::text[],
  'Choose an artist who is open for commissions and start a request from their profile. Describe your idea, add your budget and deadline, and attach reference pictures if you have them.

The artist will accept or decline, and you will get a message in Messages.',
  '[{"label":"Meet the artists","route":"artists"}]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  true, false, 0, 150
) on conflict (title) do nothing;

-- How do I check my commission request?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Commissions'),
  null,
  'How do I check my commission request?',
  array['my commission', 'my commissions', 'commission status', 'commission request', 'commission requests', 'commission updates', 'my request', 'my requests', 'status of my commission']::text[],
  '{}'::text[],
  'Open Profile, then My Commission Requests. Each request shows its status: Waiting for the artist, Accepted, In progress, Completed, Declined or Cancelled.

When the artist answers, you also get a message in Messages.',
  '[{"label":"My Commission Requests","route":"myCommissions"}]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  true, false, 0, 160
) on conflict (title) do nothing;

-- Can I cancel a commission request?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Commissions'),
  null,
  'Can I cancel a commission request?',
  array['cancel commission', 'cancel my commission', 'cancel a commission', 'cancel commission request', 'cancel my commission request', 'cancel a commission request', 'cancel my request', 'cancel request', 'cancel a request']::text[],
  '{}'::text[],
  'You can cancel a request while it is still waiting for the artist. Open My Commission Requests and cancel it there. Once the artist has accepted, message the artist instead.',
  '[{"label":"My Commission Requests","route":"myCommissions"},{"label":"Open Messages","route":"inbox"}]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  true, false, 0, 170
) on conflict (title) do nothing;

-- How do I answer commission requests?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Commissions'),
  null,
  'How do I answer commission requests?',
  array['commission', 'commissions', 'commission request', 'commission requests', 'accept commission', 'decline commission', 'commission inbox', 'answer commission']::text[],
  '{}'::text[],
  'Open Commission Requests from your Artist Dashboard. Accept or decline each request and add a short note. The customer is told in Messages.',
  '[{"label":"Open Commission Requests","route":"artistCommissionInbox"}]'::jsonb,
  null,
  array['artist']::text[],
  true, false, 0, 180
) on conflict (title) do nothing;

-- How do I become a seller?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Selling on Sarihaya'),
  null,
  'How do I become a seller?',
  array['sell*', 'seller', 'become a seller', 'become an artist', 'apply', 'apply as an artist', 'open a shop', 'join as an artist', 'artist account', 'magbenta']::text[],
  '{}'::text[],
  'Go to Profile and choose Become a Seller. Fill in the form, add proof of disability such as a PWD ID or a certificate, and add photos of your work. An administrator will review your application.

Once it is approved, your account becomes an artist account.',
  '[{"label":"Apply to sell","route":"sellerApply"}]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  true, false, 0, 190
) on conflict (title) do nothing;

-- Who can sell on Sarihaya?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Selling on Sarihaya'),
  (select id from public.chatbot_rules where title = 'How do I become a seller?'),
  'Who can sell on Sarihaya?',
  array['who can sell', 'requirements', 'requirement', 'eligible', 'eligibility', 'qualify', 'pwd', 'pwd id', 'disability']::text[],
  '{}'::text[],
  'Sarihaya is a home for Filipino artists with disabilities. To apply, you send proof of disability, such as a PWD ID or a certificate. An administrator checks every application.',
  '[]'::jsonb,
  null,
  array['visitor', 'buyer']::text[],
  false, false, 0, 200
) on conflict (title) do nothing;

-- What is the status of my seller application?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Selling on Sarihaya'),
  null,
  'What is the status of my seller application?',
  array['application status', 'status of my application', 'seller application', 'my application', 'approval', 'approved', 'how long does approval take', 'how long is approval', 'pending application', 'rejected', 'not approved']::text[],
  '{}'::text[],
  'An administrator reviews every seller application. You can also see its status on your Profile page, in the Seller Application row. I cannot tell you how long a review will take.',
  '[{"label":"Open Profile","route":"profile"}]'::jsonb,
  'seller_status',
  array['visitor', 'buyer']::text[],
  true, false, 0, 210
) on conflict (title) do nothing;

-- How do I add an artwork?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Selling on Sarihaya'),
  null,
  'How do I add an artwork?',
  array['add artwork', 'add an artwork', 'upload artwork', 'upload an artwork', 'post artwork', 'new artwork', 'list an item', 'upload', 'publish artwork', 'publish']::text[],
  '{}'::text[],
  'Open My Artworks from your Artist Dashboard and choose Add artwork. Fill in the details, price and stock, and add up to 6 pictures. When it is ready, publish it so customers can see it.',
  '[{"label":"Add an artwork","route":"addArtwork"},{"label":"My Artworks","route":"myArtworks"}]'::jsonb,
  null,
  array['artist']::text[],
  true, false, 0, 220
) on conflict (title) do nothing;

-- How do I handle my orders?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Selling on Sarihaya'),
  null,
  'How do I handle my orders?',
  array['orders', 'incoming orders', 'confirm order', 'confirm an order', 'ship order', 'mark as shipped', 'mark as paid', 'prepare order', 'handle orders', 'new orders']::text[],
  '{}'::text[],
  'Open Orders from your Artist Dashboard. Confirm a new order, then mark it as Preparing and Shipped as you go. When you receive the payment, mark the order as paid.',
  '[{"label":"Open Orders","route":"artistOrders"}]'::jsonb,
  null,
  array['artist']::text[],
  true, false, 0, 230
) on conflict (title) do nothing;

-- How do I get paid?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Selling on Sarihaya'),
  null,
  'How do I get paid?',
  array['get paid', 'paid', 'payment', 'payments', 'payout', 'earnings', 'how customers pay', 'how can customers pay', 'mark as paid']::text[],
  '{}'::text[],
  'Customers pay by cash on delivery or by paying you directly. Online payment is not available yet. When you receive a payment, open the order in Orders and mark it as paid.',
  '[{"label":"Open Orders","route":"artistOrders"}]'::jsonb,
  null,
  array['artist']::text[],
  true, false, 0, 240
) on conflict (title) do nothing;

-- How do I set my shipping fee?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Selling on Sarihaya'),
  null,
  'How do I set my shipping fee?',
  array['shipping', 'shipping fee', 'set shipping', 'flat shipping', 'free shipping', 'delivery fee']::text[],
  '{}'::text[],
  'Your shipping fee is part of your public artist profile. It is one flat fee for each order. Enter 0 if you want to offer free shipping.',
  '[{"label":"Edit my artist profile","route":"artistEditProfile"}]'::jsonb,
  null,
  array['artist']::text[],
  true, false, 0, 250
) on conflict (title) do nothing;

-- How do I reply to a review?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'Selling on Sarihaya'),
  null,
  'How do I reply to a review?',
  array['review*', 'reply', 'reply to review', 'rating', 'ratings']::text[],
  '{}'::text[],
  'Open Reviews from your Artist Dashboard. You can read your reviews and post one public reply to each review.',
  '[{"label":"Open Reviews","route":"artistReviews"}]'::jsonb,
  null,
  array['artist']::text[],
  true, false, 0, 260
) on conflict (title) do nothing;

-- I forgot my password
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'My account'),
  null,
  'I forgot my password',
  array['password', 'forgot password', 'forgot my password', 'reset password', 'change password', 'nakalimutan', 'nakalimutan ang password', 'can t log in', 'cant log in', 'cannot log in', 'unable to log in']::text[],
  '{}'::text[],
  'On the log in page, choose Forgot password. Enter your email and we will send you a link to choose a new password.

If you are already logged in, go to Profile, then Privacy & Security, and tap Change my password.',
  '[{"label":"Reset my password","route":"forgotPassword"}]'::jsonb,
  null,
  array['visitor', 'buyer', 'artist']::text[],
  true, false, 0, 270
) on conflict (title) do nothing;

-- How do I change my name or photo?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'My account'),
  null,
  'How do I change my name or photo?',
  array['profile photo', 'profile picture', 'change my name', 'change name', 'change photo', 'edit profile', 'personal information', 'update profile', 'display name', 'public profile', 'portfolio']::text[],
  '{}'::text[],
  'Go to Profile and open Personal Information. You can change your display name, photo, location, phone number, favorite art styles and about me. Tap Save Changes.

Artists can edit their public portfolio under Public Artist Profile.',
  '[{"label":"Open Profile","route":"profile"}]'::jsonb,
  null,
  array['buyer', 'artist']::text[],
  true, false, 0, 280
) on conflict (title) do nothing;

-- How do I save my delivery address?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'My account'),
  null,
  'How do I save my delivery address?',
  array['address', 'delivery address', 'shipping address', 'saved address', 'my address', 'my addresses', 'change address', 'address book', 'tirahan']::text[],
  '{}'::text[],
  'Go to Profile, then My Addresses. Save your delivery address once, and it will be filled in for you at checkout. Only you can see it.',
  '[{"label":"Open Profile","route":"profile"}]'::jsonb,
  null,
  array['buyer']::text[],
  true, false, 0, 290
) on conflict (title) do nothing;

-- How do I log in?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'My account'),
  null,
  'How do I log in?',
  array['log in', 'login', 'sign in', 'logging in', 'how do i log in']::text[],
  '{}'::text[],
  'Choose Log in at the top of the page, then enter your email and password. If you do not have an account yet, choose Register.

Forgot your password? Use the Forgot password link on the log in page.',
  '[{"label":"Log in","route":"login"},{"label":"Create an account","route":"register"},{"label":"Reset my password","route":"forgotPassword"}]'::jsonb,
  null,
  array['visitor']::text[],
  true, false, 0, 300
) on conflict (title) do nothing;

-- How do I create an account?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'My account'),
  null,
  'How do I create an account?',
  array['register', 'sign up', 'signup', 'create account', 'create an account', 'new account', 'make an account', 'gumawa ng account', 'mag register', 'mag sign up']::text[],
  '{}'::text[],
  'Choose Register at the top of the page and fill in the form. New accounts start as customer accounts.

If you want to sell your art, you can apply from your Profile after you register.',
  '[{"label":"Create an account","route":"register"},{"label":"Log in","route":"login"}]'::jsonb,
  null,
  array['visitor']::text[],
  true, false, 0, 310
) on conflict (title) do nothing;

-- Who can see my information?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'My account'),
  null,
  'Who can see my information?',
  array['privacy', 'private', 'who can see', 'is my address private', 'address private', 'personal data', 'is my information safe', 'data privacy', 'safe', 'secure', 'security', 'my data', 'is it safe']::text[],
  '{}'::text[],
  'Only you can see your about me, location, phone number and favorite art styles. People you message can see your name and profile photo.

Your saved address is private too. An artist sees it only for orders you place with them.',
  '[]'::jsonb,
  null,
  array['visitor', 'buyer', 'artist']::text[],
  true, false, 0, 320
) on conflict (title) do nothing;

-- How do I make the text bigger?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'My account'),
  null,
  'How do I make the text bigger?',
  array['text size', 'bigger text', 'larger text', 'make text bigger', 'make the text bigger', 'big text', 'font size', 'small text', 'text too small', 'too small', 'hard to read', 'accessibility', 'accessible', 'zoom', 'magnify', 'large print']::text[],
  '{}'::text[],
  'Go to Profile, then Accessibility Settings, and choose Normal, Large or Extra large text. Your choice is saved on this device.',
  '[{"label":"Open Profile","route":"profile"}]'::jsonb,
  null,
  array['visitor', 'buyer', 'artist']::text[],
  true, false, 0, 330
) on conflict (title) do nothing;

-- What is Sarihaya?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'About & contact'),
  null,
  'What is Sarihaya?',
  array['what is sarihaya', 'about sarihaya', 'about us', 'our story', 'who are you', 'who made this', 'ano ang sarihaya']::text[],
  '{}'::text[],
  'Sarihaya is an online marketplace for handmade crafts and original artworks made by Filipino artists with disabilities. Every purchase supports a Filipino artist.',
  '[{"label":"Read our story","route":"about"}]'::jsonb,
  null,
  array['visitor', 'buyer', 'artist']::text[],
  true, false, 0, 340
) on conflict (title) do nothing;

-- How do I message an artist?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'About & contact'),
  null,
  'How do I message an artist?',
  array['message*', 'chat', 'contact artist', 'contact the artist', 'contact seller', 'contact the seller', 'message the seller', 'talk to the artist', 'talk to artist', 'send a message', 'inbox', 'kausapin']::text[],
  '{}'::text[],
  'Open an artist''s profile or one of your orders and start a chat. All your chats are in Messages, where new replies show up too.',
  '[{"label":"Open Messages","route":"inbox"}]'::jsonb,
  null,
  array['visitor', 'buyer', 'artist']::text[],
  true, false, 0, 350
) on conflict (title) do nothing;

-- How can I contact Sarihaya?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  (select id from public.chatbot_topics where title = 'About & contact'),
  null,
  'How can I contact Sarihaya?',
  array['contact', 'contact us', 'customer service', 'customer support', 'support', 'human', 'real person', 'staff', 'talk to someone', 'hotline', 'report', 'complain*', 'help desk']::text[],
  '{}'::text[],
  'I can answer common questions about Sarihaya. For a problem with an order or a commission, message the artist in Messages. For anything else, visit our About page.',
  '[{"label":"Open Messages","route":"inbox"},{"label":"About Sarihaya","route":"about"}]'::jsonb,
  null,
  array['visitor', 'buyer', 'artist']::text[],
  true, false, 0, 360
) on conflict (title) do nothing;

-- Hello
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  null,
  null,
  'Hello',
  array['hi', 'hello', 'hey', 'hola', 'kumusta', 'kamusta', 'musta', 'good morning', 'good afternoon', 'good evening', 'magandang umaga', 'magandang hapon', 'magandang gabi']::text[],
  '{}'::text[],
  'Hello! I am the Sarihaya help assistant. Choose a topic below or type your question.',
  '[]'::jsonb,
  null,
  array['visitor', 'buyer', 'artist']::text[],
  false, true, -5, 370
) on conflict (title) do nothing;

-- Thank you
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  null,
  null,
  'Thank you',
  array['thanks', 'thank you', 'thank', 'salamat', 'maraming salamat', 'tnx', 'ty']::text[],
  '{}'::text[],
  'You are welcome! Is there anything else I can help you with?',
  '[]'::jsonb,
  null,
  array['visitor', 'buyer', 'artist']::text[],
  false, true, -5, 380
) on conflict (title) do nothing;

-- Goodbye
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  null,
  null,
  'Goodbye',
  array['bye', 'goodbye', 'paalam', 'see you', 'see ya', 'ingat']::text[],
  '{}'::text[],
  'Goodbye! Thank you for supporting Filipino artists.',
  '[]'::jsonb,
  null,
  array['visitor', 'buyer', 'artist']::text[],
  false, false, -5, 390
) on conflict (title) do nothing;

-- What can you help with?
insert into public.chatbot_rules
  (topic_id, parent_id, title, keywords, exclude_words, answer, links, action, audiences, show_in_menu, show_topics, priority, sort_order)
values (
  null,
  null,
  'What can you help with?',
  array['help', 'menu', 'options', 'topics', 'what can you do', 'tulong', 'start over', 'main menu']::text[],
  '{}'::text[],
  'I can answer questions about shopping, orders, commissions, selling and your account. Choose a topic below or type your question.',
  '[]'::jsonb,
  null,
  array['visitor', 'buyer', 'artist']::text[],
  false, true, -5, 400
) on conflict (title) do nothing;
