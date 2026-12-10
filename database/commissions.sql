-- ============================================================
-- Sarihaya: commission requests
-- Run AFTER database/schema.sql, artist_profiles.sql and messages.sql. Safe to run more than once.
--
-- How it works:
--   1. A buyer fills in a commission request for an artist who is "open for commissions",
--      with details and up to 5 reference images.
--   2. The artist reads it and accepts or declines.
--   3. The answer is saved AND a message appears in the buyer's Messages
--      ("commission accepted, the artist is willing to cooperate").
-- Reference images are PRIVATE: only the buyer and the artist of that request can open them.
-- ============================================================

-- 1. Helper: is this artist currently accepting commissions?
create or replace function public.is_commission_open(p_artist_id uuid)
returns boolean
language sql
security definer set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.profiles p
    join public.artist_profiles ap on ap.artist_id = p.id
    where p.id = p_artist_id and p.role = 'artist' and ap.open_for_commission
  );
$$;

revoke execute on function public.is_commission_open(uuid) from public, anon;
grant  execute on function public.is_commission_open(uuid) to authenticated;

-- 2. Requests table
create table if not exists public.commission_requests (
  id                uuid primary key default gen_random_uuid(),
  buyer_id          uuid not null references public.profiles(id) on delete cascade,
  artist_id         uuid not null references public.profiles(id) on delete cascade,
  title             text not null check (char_length(title) between 3 and 120),
  category          text not null check (category in (
                      'painting','drawing','digital','woodwork','weaving',
                      'jewelry','pottery','textile','sculpture','other')),
  description       text not null check (char_length(description) between 20 and 2000),
  size_details      text check (size_details is null or char_length(size_details) <= 200),
  budget            numeric(10,2) not null check (budget > 0 and budget <= 1000000),
  deadline          date,
  delivery_location text check (delivery_location is null or char_length(delivery_location) <= 100),
  extra_notes       text check (extra_notes is null or char_length(extra_notes) <= 1000),
  image_paths       text[] not null default '{}' check (cardinality(image_paths) <= 5),
  status            text not null default 'pending'
                      check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  response_note     text check (response_note is null or char_length(response_note) <= 500),
  responded_at      timestamptz,
  created_at        timestamptz not null default now(),
  check (buyer_id <> artist_id)
);

create index if not exists commission_requests_artist_idx on public.commission_requests (artist_id, status);
create index if not exists commission_requests_buyer_idx on public.commission_requests (buyer_id);

-- A buyer can have only ONE waiting request per artist (stops repeated requests)
create unique index if not exists one_pending_commission_per_pair
  on public.commission_requests (buyer_id, artist_id) where status = 'pending';

-- 3. Row Level Security
alter table public.commission_requests enable row level security;

-- Only the buyer and the artist of a request can see it
drop policy if exists "Participants can read their commission requests" on public.commission_requests;
create policy "Participants can read their commission requests"
  on public.commission_requests for select to authenticated
  using ((select auth.uid()) in (buyer_id, artist_id));

-- Only buyers can send a request, to an artist who is open for commissions, with their own images
drop policy if exists "Buyers can send commission requests" on public.commission_requests;
create policy "Buyers can send commission requests"
  on public.commission_requests for insert to authenticated
  with check (
    (select auth.uid()) = buyer_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'buyer'
    )
    and public.is_commission_open(artist_id)
    and (deadline is null or deadline >= current_date)
    and not exists (
      select 1 from unnest(image_paths) as image_path
      where image_path not like buyer_id::text || '/%'
    )
  );

-- A buyer can cancel their own request while it is still waiting (and change nothing else)
drop policy if exists "Buyers can cancel waiting requests" on public.commission_requests;
create policy "Buyers can cancel waiting requests"
  on public.commission_requests for update to authenticated
  using ((select auth.uid()) = buyer_id and status = 'pending')
  with check ((select auth.uid()) = buyer_id and status = 'cancelled');

-- Artists answer through the function below, so they have no direct update policy.

-- 4. Table permissions (a second layer on top of RLS)
revoke all on public.commission_requests from anon, authenticated;
grant select on public.commission_requests to authenticated;
grant insert (
  id, buyer_id, artist_id, title, category, description, size_details,
  budget, deadline, delivery_location, extra_notes, image_paths
) on public.commission_requests to authenticated;
grant update (status) on public.commission_requests to authenticated;

-- 5. Request list view: the person's own requests with BOTH names (names only, never emails)
create or replace view public.my_commission_requests as
select
  r.id, r.buyer_id, r.artist_id, r.title, r.category, r.description, r.size_details,
  r.budget, r.deadline, r.delivery_location, r.extra_notes, r.image_paths,
  r.status, r.response_note, r.responded_at, r.created_at,
  bp.full_name as buyer_name,
  ap.full_name as artist_name
from public.commission_requests r
join public.profiles bp on bp.id = r.buyer_id
join public.profiles ap on ap.id = r.artist_id
where (select auth.uid()) in (r.buyer_id, r.artist_id);

revoke all on public.my_commission_requests from anon, authenticated;
grant select on public.my_commission_requests to authenticated;

-- 6. Messages can now be "commission updates" that point to a request.
--    The browser cannot set these columns, only the function below can.
alter table public.messages add column if not exists kind text not null default 'text';
alter table public.messages add column if not exists commission_request_id uuid
  references public.commission_requests(id) on delete set null;

alter table public.messages drop constraint if exists messages_kind_check;
alter table public.messages add constraint messages_kind_check
  check (kind in ('text', 'commission_accepted', 'commission_declined'));

-- 7. The artist's answer. Only the artist of the request can call it (checked inside).
--    It saves the answer, makes sure a conversation exists, and posts the update message.
--    Returns the conversation id.
create or replace function public.respond_to_commission(p_request_id uuid, p_accept boolean, p_note text default null)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  r public.commission_requests;
  conv_id uuid;
  artist_name text;
  clean_note text;
  message_text text;
begin
  select * into r
  from public.commission_requests
  where id = p_request_id and artist_id = (select auth.uid()) and status = 'pending'
  for update;

  if not found then
    raise exception 'Request not found or already answered';
  end if;

  clean_note := nullif(btrim(coalesce(p_note, '')), '');
  if clean_note is not null and char_length(clean_note) > 500 then
    raise exception 'The note is too long';
  end if;

  update public.commission_requests
  set status = case when p_accept then 'accepted' else 'declined' end,
      response_note = clean_note,
      responded_at = now()
  where id = p_request_id;

  -- Make sure the buyer and artist have a conversation
  insert into public.conversations (buyer_id, artist_id)
  values (r.buyer_id, r.artist_id)
  on conflict (buyer_id, artist_id) do nothing;

  select id into conv_id
  from public.conversations
  where buyer_id = r.buyer_id and artist_id = r.artist_id;

  select coalesce(full_name, 'The artist') into artist_name
  from public.profiles where id = r.artist_id;

  if p_accept then
    message_text := 'Commission accepted: "' || r.title || '". ' || artist_name
      || ' is willing to cooperate with you on this commission. Send a message here to talk about the details, price and schedule.';
    if clean_note is not null then
      message_text := message_text || ' Note from the artist: ' || clean_note;
    end if;
  else
    message_text := 'Commission update: ' || artist_name || ' is not able to take "' || r.title || '" right now.';
    if clean_note is not null then
      message_text := message_text || ' Reason: ' || clean_note;
    end if;
  end if;

  insert into public.messages (conversation_id, sender_id, body, kind, commission_request_id)
  values (
    conv_id, r.artist_id, message_text,
    case when p_accept then 'commission_accepted' else 'commission_declined' end,
    r.id
  );

  return conv_id;
end;
$$;

revoke execute on function public.respond_to_commission(uuid, boolean, text) from public, anon;
grant  execute on function public.respond_to_commission(uuid, boolean, text) to authenticated;

-- 8. PRIVATE bucket for reference images (no public links). 5 MB each, JPG/PNG/WebP.
--    Files live in: commission-references/<buyer id>/<request id>/<file>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'commission-references',
  'commission-references',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Buyers can upload into their own folder only
drop policy if exists "Buyers can upload commission references" on storage.objects;
create policy "Buyers can upload commission references"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'commission-references'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'buyer'
    )
  );

-- The buyer who uploaded a file, and the artist the request was sent to, can open it
drop policy if exists "Request participants can open commission references" on storage.objects;
create policy "Request participants can open commission references"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'commission-references'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (
        select 1 from public.commission_requests r
        where r.artist_id = (select auth.uid()) and name = any (r.image_paths)
      )
    )
  );

-- Buyers can delete a file only if no request uses it (cleanup after a failed submission)
drop policy if exists "Buyers can delete unused commission references" on storage.objects;
create policy "Buyers can delete unused commission references"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'commission-references'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (select 1 from public.commission_requests r where name = any (r.image_paths))
  );
