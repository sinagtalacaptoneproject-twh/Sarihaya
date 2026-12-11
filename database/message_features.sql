-- ============================================================
-- Sarihaya: replies and pictures in Messages
-- Run AFTER database/messages.sql and database/commissions.sql. Safe to run more than once.
-- Adds: reply to a message (reply_to_id) and send a picture (image_path).
-- Pictures live in a PRIVATE bucket: only the two people in the conversation can open them.
-- ============================================================

-- 1. New columns
alter table public.messages add column if not exists reply_to_id uuid
  references public.messages(id) on delete set null;
alter table public.messages add column if not exists image_path text;

-- 2. A message needs text OR a picture (a picture can be sent without text)
alter table public.messages drop constraint if exists messages_body_check;
alter table public.messages add constraint messages_body_check
  check (
    char_length(body) <= 2000
    and (char_length(btrim(body)) >= 1 or image_path is not null)
  );

-- 3. The browser may set the two new columns when sending
grant insert (conversation_id, sender_id, body, reply_to_id, image_path) on public.messages to authenticated;

-- 4. A reply must point at a message in the SAME conversation, and a picture must sit in
--    this conversation's own folder (<conversation id>/<sender id>/<file>)
create or replace function public.check_message_links()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if new.reply_to_id is not null and not exists (
    select 1 from public.messages m
    where m.id = new.reply_to_id and m.conversation_id = new.conversation_id
  ) then
    raise exception 'You can only reply to a message in the same conversation';
  end if;

  if new.image_path is not null
     and new.image_path not like new.conversation_id::text || '/' || new.sender_id::text || '/%' then
    raise exception 'Picture does not belong to this conversation';
  end if;
  return new;
end;
$$;

revoke execute on function public.check_message_links() from public, anon, authenticated;

drop trigger if exists on_message_check_links on public.messages;
create trigger on_message_check_links
  before insert on public.messages
  for each row execute function public.check_message_links();

-- 5. Private bucket for message pictures: 5 MB, JPG/PNG/WebP only
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-images', 'message-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Folder layout: message-images/<conversation id>/<user id>/<file>
-- Upload: only into your own folder, only in a conversation you are part of
drop policy if exists "Participants can upload message pictures" on storage.objects;
create policy "Participants can upload message pictures"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'message-images'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and exists (
      select 1 from public.conversations c
      where c.id::text = (storage.foldername(name))[1]
        and (select auth.uid()) in (c.buyer_id, c.artist_id)
    )
  );

-- View: both people in the conversation
drop policy if exists "Participants can view message pictures" on storage.objects;
create policy "Participants can view message pictures"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'message-images'
    and exists (
      select 1 from public.conversations c
      where c.id::text = (storage.foldername(name))[1]
        and (select auth.uid()) in (c.buyer_id, c.artist_id)
    )
  );
-- No update or delete policies: pictures cannot be changed or removed from the browser.

-- 6. Inbox preview shows "Photo" when the last message is only a picture
create or replace view public.my_conversations as
select
  c.id,
  c.buyer_id,
  c.artist_id,
  c.created_at,
  c.last_message_at,
  case when c.buyer_id = (select auth.uid()) then ap.full_name else bp.full_name end as other_name,
  (
    select case when btrim(m.body) = '' and m.image_path is not null then 'Photo' else m.body end
    from public.messages m
    where m.conversation_id = c.id
    order by m.created_at desc limit 1
  ) as last_message,
  (
    select count(*) from public.messages m
    where m.conversation_id = c.id
      and m.sender_id <> (select auth.uid())
      and m.read_at is null
  )::int as unread_count,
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
