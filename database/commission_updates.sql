-- ============================================================
-- Sarihaya: commission updates (progress timeline for an accepted commission)
-- Run AFTER database/commissions.sql. Safe to run more than once.
--
-- How it works:
--   1. After an artist ACCEPTS a commission, the artist and the buyer get an "Updates" page for it.
--   2. Either person can post an update (text + up to 3 pictures). This is separate from Messages.
--   3. Only the artist can move the commission forward:
--        accepted -> in_progress -> completed
--      Once completed (or cancelled) nobody can post more updates.
--   4. The artist can cancel an accepted / in progress commission (cancel_commission below).
-- Update pictures are PRIVATE: only the buyer and the artist of that commission can open them.
-- ============================================================

-- 1. Two new stages for a commission request
alter table public.commission_requests drop constraint if exists commission_requests_status_check;
alter table public.commission_requests add constraint commission_requests_status_check
  check (status in ('pending', 'accepted', 'in_progress', 'completed', 'declined', 'cancelled'));

-- 2. Updates table
create table if not exists public.commission_updates (
  id            uuid primary key default gen_random_uuid(),
  request_id    uuid not null references public.commission_requests(id) on delete cascade,
  author_id     uuid not null references public.profiles(id) on delete cascade,
  body          text not null check (char_length(body) between 1 and 1000),
  image_paths   text[] not null default '{}' check (cardinality(image_paths) <= 3),
  status_after  text check (status_after is null or status_after in ('in_progress', 'completed')),
  created_at    timestamptz not null default now()
);

create index if not exists commission_updates_request_idx on public.commission_updates (request_id, created_at);

alter table public.commission_updates enable row level security;

-- Only the buyer and the artist of the commission can read its updates
drop policy if exists "Participants can read commission updates" on public.commission_updates;
create policy "Participants can read commission updates"
  on public.commission_updates for select to authenticated
  using (
    exists (
      select 1 from public.commission_requests r
      where r.id = request_id and (select auth.uid()) in (r.buyer_id, r.artist_id)
    )
  );

-- Nobody writes to the table directly: updates are posted through the function below.
revoke all on public.commission_updates from anon, authenticated;
grant select on public.commission_updates to authenticated;

-- 3. Feed view: updates with the author's name (names only, never emails)
create or replace view public.commission_update_feed as
select
  u.id, u.request_id, u.author_id, u.body, u.image_paths, u.status_after, u.created_at,
  p.full_name as author_name
from public.commission_updates u
join public.profiles p on p.id = u.author_id
join public.commission_requests r on r.id = u.request_id
where (select auth.uid()) in (r.buyer_id, r.artist_id);

revoke all on public.commission_update_feed from anon, authenticated;
grant select on public.commission_update_feed to authenticated;

-- 4. Post an update. Checks everything inside, so the browser cannot cheat.
create or replace function public.post_commission_update(
  p_request_id uuid,
  p_body text,
  p_image_paths text[] default '{}',
  p_new_status text default null
)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r public.commission_requests;
  clean text;
  paths text[] := coalesce(p_image_paths, '{}');
  new_id uuid;
begin
  select * into r
  from public.commission_requests
  where id = p_request_id and me in (buyer_id, artist_id)
  for update;

  if not found then
    raise exception 'Commission not found';
  end if;

  if r.status = 'completed' then
    raise exception 'This commission is completed, so no more updates can be posted';
  end if;

  if r.status not in ('accepted', 'in_progress') then
    raise exception 'Updates are only available while the commission is accepted or in progress';
  end if;

  clean := btrim(coalesce(p_body, ''));
  if char_length(clean) < 1 or char_length(clean) > 1000 then
    raise exception 'The update must be between 1 and 1000 characters';
  end if;

  if cardinality(paths) > 3 then
    raise exception 'You can add up to 3 pictures';
  end if;

  -- Pictures must be inside the sender's own folder for this commission
  if exists (
    select 1 from unnest(paths) as image_path
    where image_path not like me::text || '/' || p_request_id::text || '/%'
  ) then
    raise exception 'Invalid picture path';
  end if;

  if p_new_status is not null then
    if me <> r.artist_id then
      raise exception 'Only the artist can change the stage';
    end if;
    if not (
      (r.status = 'accepted'    and p_new_status in ('in_progress', 'completed')) or
      (r.status = 'in_progress' and p_new_status = 'completed')
    ) then
      raise exception 'That stage change is not allowed';
    end if;
  end if;

  insert into public.commission_updates (request_id, author_id, body, image_paths, status_after)
  values (p_request_id, me, clean, paths, p_new_status)
  returning id into new_id;

  if p_new_status is not null then
    update public.commission_requests set status = p_new_status where id = p_request_id;
  end if;

  return new_id;
end;
$$;

revoke execute on function public.post_commission_update(uuid, text, text[], text) from public, anon;
grant  execute on function public.post_commission_update(uuid, text, text[], text) to authenticated;

-- 5. PRIVATE bucket for update pictures. 5 MB each, JPG/PNG/WebP.
--    Files live in: commission-updates/<author id>/<request id>/<file>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'commission-updates',
  'commission-updates',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Buyer or artist of an accepted commission can upload into their own folder only
drop policy if exists "Participants can upload commission update pictures" on storage.objects;
create policy "Participants can upload commission update pictures"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'commission-updates'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.commission_requests r
      where r.id::text = (storage.foldername(name))[2]
        and (select auth.uid()) in (r.buyer_id, r.artist_id)
        and r.status in ('accepted', 'in_progress')
    )
  );

-- Both people of the commission can open every picture of it
drop policy if exists "Participants can open commission update pictures" on storage.objects;
create policy "Participants can open commission update pictures"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'commission-updates'
    and exists (
      select 1 from public.commission_requests r
      where r.id::text = (storage.foldername(name))[2]
        and (select auth.uid()) in (r.buyer_id, r.artist_id)
    )
  );

-- Clean-up of a picture that was uploaded but never attached to an update
drop policy if exists "Authors can delete unused update pictures" on storage.objects;
create policy "Authors can delete unused update pictures"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'commission-updates'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (select 1 from public.commission_updates u where name = any (u.image_paths))
  );

-- 6. The artist cancels a commission they already accepted (not once it is completed).
--    It saves the new status and posts a message in the buyer's Messages (same kind as a decline).
--    Only the artist of the request can call it (checked inside). Returns the conversation id.
create or replace function public.cancel_commission(p_request_id uuid, p_note text default null)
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
  where id = p_request_id
    and artist_id = (select auth.uid())
    and status in ('accepted', 'in_progress')
  for update;

  if not found then
    raise exception 'Commission not found, or it can no longer be cancelled';
  end if;

  clean_note := nullif(btrim(coalesce(p_note, '')), '');
  if clean_note is not null and char_length(clean_note) > 500 then
    raise exception 'The note is too long';
  end if;

  update public.commission_requests set status = 'cancelled' where id = p_request_id;

  insert into public.conversations (buyer_id, artist_id)
  values (r.buyer_id, r.artist_id)
  on conflict (buyer_id, artist_id) do nothing;

  select id into conv_id
  from public.conversations
  where buyer_id = r.buyer_id and artist_id = r.artist_id;

  select coalesce(full_name, 'The artist') into artist_name
  from public.profiles where id = r.artist_id;

  message_text := 'Commission update: ' || artist_name || ' has cancelled "' || r.title || '".';
  if clean_note is not null then
    message_text := message_text || ' Reason: ' || clean_note;
  end if;

  insert into public.messages (conversation_id, sender_id, body, kind, commission_request_id)
  values (conv_id, r.artist_id, message_text, 'commission_declined', r.id);

  return conv_id;
end;
$$;

revoke execute on function public.cancel_commission(uuid, text) from public, anon;
grant  execute on function public.cancel_commission(uuid, text) to authenticated;
