-- ============================================================
-- Sarihaya: private messaging between buyers and artists
-- Run AFTER database/schema.sql, artist_profiles.sql and user_profiles.sql. Safe to run more than once.
-- Messages are PRIVATE: only the buyer and the artist in a conversation can read them.
-- (Admins cannot read them either.)
-- ============================================================

-- 1. Helper: is this user an artist? (security definer, so buyers can check an artist's role
--    without being able to read other people's profiles)
create or replace function public.is_artist(user_id uuid)
returns boolean
language sql
security definer set search_path = ''
stable
as $$
  select exists (select 1 from public.profiles where id = user_id and role = 'artist');
$$;

revoke execute on function public.is_artist(uuid) from public, anon;
grant  execute on function public.is_artist(uuid) to authenticated;

-- 2. Conversations: one per buyer + artist pair
create table if not exists public.conversations (
  id              uuid primary key default gen_random_uuid(),
  buyer_id        uuid not null references public.profiles(id) on delete cascade,
  artist_id       uuid not null references public.profiles(id) on delete cascade,
  created_at      timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  unique (buyer_id, artist_id),
  check (buyer_id <> artist_id)
);

create index if not exists conversations_artist_idx on public.conversations (artist_id);

-- 3. Messages
create table if not exists public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id       uuid not null references public.profiles(id) on delete cascade,
  body            text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at      timestamptz not null default now(),
  read_at         timestamptz
);

create index if not exists messages_conversation_idx on public.messages (conversation_id, created_at);

-- 4. Keep the conversation's "last message" time up to date automatically
create or replace function public.touch_conversation()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  return new;
end;
$$;

revoke execute on function public.touch_conversation() from public, anon, authenticated;

drop trigger if exists on_message_created on public.messages;
create trigger on_message_created
  after insert on public.messages
  for each row execute function public.touch_conversation();

-- 5. Row Level Security
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

-- Only the two people in a conversation can see it
drop policy if exists "Participants can read their conversations" on public.conversations;
create policy "Participants can read their conversations"
  on public.conversations for select to authenticated
  using ((select auth.uid()) in (buyer_id, artist_id));

-- Only a BUYER can start a conversation, and only with an ARTIST, under their own id
drop policy if exists "Buyers can start conversations with artists" on public.conversations;
create policy "Buyers can start conversations with artists"
  on public.conversations for insert to authenticated
  with check (
    (select auth.uid()) = buyer_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'buyer'
    )
    and public.is_artist(artist_id)
  );

-- Only participants can read messages in a conversation
drop policy if exists "Participants can read messages" on public.messages;
create policy "Participants can read messages"
  on public.messages for select to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id and (select auth.uid()) in (c.buyer_id, c.artist_id)
    )
  );

-- Participants can send messages, and only as themselves
drop policy if exists "Participants can send messages" on public.messages;
create policy "Participants can send messages"
  on public.messages for insert to authenticated
  with check (
    (select auth.uid()) = sender_id
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and (select auth.uid()) in (c.buyer_id, c.artist_id)
    )
  );

-- The RECEIVER can mark messages as read (never their own messages)
drop policy if exists "Receivers can mark messages as read" on public.messages;
create policy "Receivers can mark messages as read"
  on public.messages for update to authenticated
  using (
    sender_id <> (select auth.uid())
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and (select auth.uid()) in (c.buyer_id, c.artist_id)
    )
  )
  with check (
    sender_id <> (select auth.uid())
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id and (select auth.uid()) in (c.buyer_id, c.artist_id)
    )
  );

-- There are NO delete policies: messages cannot be edited or deleted from the browser.

-- 6. Table permissions (a second layer on top of RLS), limited to the columns that matter
revoke all on public.conversations, public.messages from anon, authenticated;
grant select on public.conversations to authenticated;
grant insert (buyer_id, artist_id) on public.conversations to authenticated;
grant select on public.messages to authenticated;
grant insert (conversation_id, sender_id, body) on public.messages to authenticated;
grant update (read_at) on public.messages to authenticated;

-- 7. Inbox view: the logged-in user's conversations with the OTHER person's name,
--    the latest message, and the unread count.
--    The view only returns rows for the person asking (see the WHERE line).
--    It exposes names only, never emails.
create or replace view public.my_conversations as
select
  c.id,
  c.buyer_id,
  c.artist_id,
  c.created_at,
  c.last_message_at,
  case when c.buyer_id = (select auth.uid()) then ap.full_name else bp.full_name end as other_name,
  (
    select m.body from public.messages m
    where m.conversation_id = c.id
    order by m.created_at desc limit 1
  ) as last_message,
  (
    select count(*) from public.messages m
    where m.conversation_id = c.id
      and m.sender_id <> (select auth.uid())
      and m.read_at is null
)::int as unread_count,
  -- the other person's profile photo (an artist's portfolio photo comes first)
  case when c.buyer_id = (select auth.uid())
       then coalesce(apf.avatar_url, uapf.avatar_url)
       else ubpf.avatar_url end as other_avatar_url
from public.conversations c
join public.profiles bp on bp.id = c.buyer_id
join public.profiles ap on ap.id = c.artist_id
left join public.artist_profiles apf on apf.artist_id = c.artist_id
left join public.user_profiles uapf on uapf.user_id = c.artist_id
left join public.user_profiles ubpf on ubpf.user_id = c.buyer_id
where (select auth.uid()) in (c.buyer_id, c.artist_id);

revoke all on public.my_conversations from anon, authenticated;
grant select on public.my_conversations to authenticated;
