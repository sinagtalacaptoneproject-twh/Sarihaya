-- Artist stories. Run AFTER schema.sql, artist_profiles.sql and admin_tools.sql. Safe to run again.
create table if not exists public.stories (
  id         uuid primary key default gen_random_uuid(),
  artist_id  uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title      text not null check (char_length(btrim(title)) between 1 and 120),
  body       text not null check (char_length(btrim(body)) between 1 and 20000),
  status     text not null default 'draft' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists stories_artist_idx on public.stories (artist_id, created_at desc);

alter table public.stories enable row level security;

drop policy if exists "Artists read own stories" on public.stories;
create policy "Artists read own stories" on public.stories for select to authenticated
  using (artist_id = (select auth.uid()) or public.is_admin());

drop policy if exists "Artists add own stories" on public.stories;
create policy "Artists add own stories" on public.stories for insert to authenticated
  with check (artist_id = (select auth.uid()) and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'artist' and not p.suspended));

drop policy if exists "Artists edit own stories" on public.stories;
create policy "Artists edit own stories" on public.stories for update to authenticated
  using (artist_id = (select auth.uid()))
  with check (artist_id = (select auth.uid()) and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'artist' and not p.suspended));

drop policy if exists "Artists or admins delete stories" on public.stories;
create policy "Artists or admins delete stories" on public.stories for delete to authenticated
  using (artist_id = (select auth.uid()) or public.is_admin());

revoke all on public.stories from anon, authenticated;
grant select, delete on public.stories to authenticated;
grant insert (title, body, status), update (title, body, status, updated_at) on public.stories to authenticated;

-- What everyone (even logged out) can read: published stories only
drop view if exists public.public_stories;
create view public.public_stories as
  select s.id, s.artist_id, s.title, s.body, s.created_at, p.full_name as artist_name
  from public.stories s
  join public.profiles p on p.id = s.artist_id
  where s.status = 'published' and p.role = 'artist' and not p.suspended;
revoke all on public.public_stories from anon, authenticated;
grant select on public.public_stories to anon, authenticated;

-- Background photo shown behind the artist's profile and stories
alter table public.artist_profiles add column if not exists cover_url text check (cover_url is null or cover_url ~* '^https?://');
alter table public.artist_profiles add column if not exists cover_path text;
drop view if exists public.public_artist_covers;
create view public.public_artist_covers as
  select artist_id, cover_url from public.artist_profiles where cover_url is not null;
revoke all on public.public_artist_covers from anon, authenticated;
grant select on public.public_artist_covers to anon, authenticated;
