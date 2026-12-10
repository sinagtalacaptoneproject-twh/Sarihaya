  -- ============================================================
  -- Sarihaya: personal profile customization for every user
  -- Run AFTER database/schema.sql. Then re-run database/messages.sql (its inbox view shows profile photos).
  -- Safe to run more than once.
  --
  -- PRIVACY: this information is private to the user. Other people never see the bio, location,
  -- phone number or interests. In messages, the person you chat with sees only your name and photo.
  -- ============================================================

  -- 1. Personal profile details (all optional)
  create table if not exists public.user_profiles (
    user_id     uuid primary key references public.profiles(id) on delete cascade,
    bio         text check (bio is null or char_length(bio) <= 500),
    location    text check (location is null or char_length(location) <= 100),
    phone       text check (phone is null or char_length(phone) between 7 and 30),
    interests   text check (interests is null or char_length(interests) <= 200),  -- favorite art styles
    avatar_url  text check (avatar_url is null or avatar_url ~* '^https?://'),
    avatar_path text,   -- path of the photo inside the "user-avatars" bucket
    updated_at  timestamptz not null default now()
  );

  -- 1b. Saved delivery address, filled in at checkout the next time (also optional and private).
  alter table public.user_profiles
    add column if not exists delivery_name         text check (delivery_name is null or char_length(delivery_name) between 2 and 100),
    add column if not exists delivery_phone        text check (delivery_phone is null or char_length(delivery_phone) between 7 and 30),
    add column if not exists delivery_address_line text check (delivery_address_line is null or char_length(delivery_address_line) between 5 and 200),
    add column if not exists delivery_city         text check (delivery_city is null or char_length(delivery_city) between 2 and 100),
    add column if not exists delivery_province     text check (delivery_province is null or char_length(delivery_province) between 2 and 100),
    add column if not exists delivery_postal_code  text check (delivery_postal_code is null or delivery_postal_code ~ '^[0-9]{4}$');

  -- 2. Row Level Security: each user works ONLY with their own row (even admins cannot read it)
  alter table public.user_profiles enable row level security;

  drop policy if exists "Users can read their own details" on public.user_profiles;
  create policy "Users can read their own details"
    on public.user_profiles for select to authenticated
    using ((select auth.uid()) = user_id);

  drop policy if exists "Users can create their own details" on public.user_profiles;
  create policy "Users can create their own details"
    on public.user_profiles for insert to authenticated
    with check ((select auth.uid()) = user_id);

  drop policy if exists "Users can update their own details" on public.user_profiles;
  create policy "Users can update their own details"
    on public.user_profiles for update to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

  -- 3. Table permissions (a second layer on top of RLS). No delete: removed with the account.
  revoke all on public.user_profiles from anon, authenticated;
  grant select, insert, update on public.user_profiles to authenticated;

  -- 4. Bucket for profile photos (public = photos can be shown by URL). 5 MB, JPG/PNG/WebP only.
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values (
    'user-avatars',
    'user-avatars',
    true,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp']
  )
  on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

  -- 5. Each user can manage ONLY files in their own folder: user-avatars/<user id>/<file>
  drop policy if exists "Users can upload their own avatar" on storage.objects;
  create policy "Users can upload their own avatar"
    on storage.objects for insert to authenticated
    with check (
      bucket_id = 'user-avatars'
      and (storage.foldername(name))[1] = (select auth.uid())::text
    );

  drop policy if exists "Users can see their own avatar files" on storage.objects;
  create policy "Users can see their own avatar files"
    on storage.objects for select to authenticated
    using (
      bucket_id = 'user-avatars'
      and (storage.foldername(name))[1] = (select auth.uid())::text
    );

  drop policy if exists "Users can update their own avatar" on storage.objects;
  create policy "Users can update their own avatar"
    on storage.objects for update to authenticated
    using (
      bucket_id = 'user-avatars'
      and (storage.foldername(name))[1] = (select auth.uid())::text
    );

  drop policy if exists "Users can delete their own avatar" on storage.objects;
  create policy "Users can delete their own avatar"
    on storage.objects for delete to authenticated
    using (
      bucket_id = 'user-avatars'
      and (storage.foldername(name))[1] = (select auth.uid())::text
    );
