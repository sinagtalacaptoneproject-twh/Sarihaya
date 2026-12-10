-- ============================================================
-- Sarihaya: seller (artist) applications with identity verification
-- Run AFTER database/schema.sql, artworks.sql and artist_profiles.sql. Safe to run more than once.
--
-- How it works:
--   1. Everyone registers as a 'buyer' (nobody can sign up as a seller).
--   2. A buyer submits an application with basic info and proof of disability (PWD ID or certificate).
--   3. An admin reviews it and approves or rejects it. Approving turns the buyer into an 'artist'.
--
-- PRIVACY: proof documents contain sensitive personal information. They are stored in a PRIVATE
-- bucket and can be seen only by the applicant and administrators.
-- ============================================================

-- 1. Make sure the signup trigger never lets anyone choose a role (always 'buyer')
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data->>'full_name',
    'buyer'::public.user_role
  );
  return new;
end;
$$;

-- 2. Applications table
create table if not exists public.seller_applications (
  id                  uuid primary key default gen_random_uuid(),
  applicant_id        uuid not null references public.profiles(id) on delete cascade,
  full_name           text not null check (char_length(full_name) between 2 and 100),   -- full legal name
  contact_number      text not null check (char_length(contact_number) between 7 and 30),
  address             text not null check (char_length(address) between 3 and 200),     -- city and province
  disability_type     text not null check (disability_type in (
                        'visual','hearing','physical','speech','intellectual',
                        'psychosocial','learning','chronic','multiple','other')),
  pwd_id_number       text check (pwd_id_number is null or char_length(pwd_id_number) <= 50),
  open_for_commission boolean not null,
  about               text not null check (char_length(about) between 20 and 1000),
  document_path       text not null,    -- path inside the private "seller-documents" bucket
  consent_given       boolean not null check (consent_given = true),
  status              text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_note         text check (review_note is null or char_length(review_note) <= 500),  -- shown to the applicant
  reviewed_by         uuid references public.profiles(id) on delete set null,
  reviewed_at         timestamptz,
  created_at          timestamptz not null default now(),
  -- the document must be inside the applicant's own folder: <user id>/<file>
  check (document_path like applicant_id::text || '/%')
);

-- A person can have only ONE pending application at a time (they can re-apply after a rejection)
create unique index if not exists one_pending_application_per_user
  on public.seller_applications (applicant_id) where status = 'pending';

-- 3. Row Level Security
alter table public.seller_applications enable row level security;

drop policy if exists "Applicants can read their own applications" on public.seller_applications;
create policy "Applicants can read their own applications"
  on public.seller_applications for select to authenticated
  using ((select auth.uid()) = applicant_id);

drop policy if exists "Admins can read all applications" on public.seller_applications;
create policy "Admins can read all applications"
  on public.seller_applications for select to authenticated
  using (public.is_admin());

-- Only buyers can apply, and only for themselves
drop policy if exists "Buyers can submit their own application" on public.seller_applications;
create policy "Buyers can submit their own application"
  on public.seller_applications for insert to authenticated
  with check (
    (select auth.uid()) = applicant_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'buyer'
    )
  );

-- No update or delete policies: applications can only be reviewed through the functions below.

-- 4. Table permissions. Applicants can NOT set status, review fields, etc. (those use defaults)
revoke all on public.seller_applications from anon, authenticated;
grant select on public.seller_applications to authenticated;
grant insert (
  applicant_id, full_name, contact_number, address, disability_type,
  pwd_id_number, open_for_commission, about, document_path, consent_given
) on public.seller_applications to authenticated;

-- 5. Admin review functions. Only admins can run them (checked inside).
create or replace function public.approve_seller_application(application_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  app public.seller_applications;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;

  select * into app
  from public.seller_applications
  where id = application_id and status = 'pending'
  for update;

  if not found then
    raise exception 'Application not found or already reviewed';
  end if;

  update public.seller_applications
  set status = 'approved', reviewed_by = (select auth.uid()), reviewed_at = now(), review_note = null
  where id = application_id;

  -- The buyer becomes an artist
  update public.profiles set role = 'artist' where id = app.applicant_id;

  -- Start their public profile with their commission choice
  insert into public.artist_profiles (artist_id, open_for_commission)
  values (app.applicant_id, app.open_for_commission)
  on conflict (artist_id) do update set open_for_commission = excluded.open_for_commission;
end;
$$;

create or replace function public.reject_seller_application(application_id uuid, note text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;

  if note is null or char_length(btrim(note)) < 5 or char_length(note) > 500 then
    raise exception 'A reason of 5 to 500 characters is required';
  end if;

  update public.seller_applications
  set status = 'rejected', reviewed_by = (select auth.uid()), reviewed_at = now(), review_note = btrim(note)
  where id = application_id and status = 'pending';

  if not found then
    raise exception 'Application not found or already reviewed';
  end if;
end;
$$;

revoke execute on function public.approve_seller_application(uuid) from public, anon;
revoke execute on function public.reject_seller_application(uuid, text) from public, anon;
grant  execute on function public.approve_seller_application(uuid) to authenticated;
grant  execute on function public.reject_seller_application(uuid, text) to authenticated;

-- 6. PRIVATE storage bucket for proof documents (public = false: no public links).
--    5 MB max; JPG, PNG, WebP or PDF.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'seller-documents',
  'seller-documents',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Buyers can upload into their own folder only
drop policy if exists "Buyers can upload their own seller documents" on storage.objects;
create policy "Buyers can upload their own seller documents"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'seller-documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'buyer'
    )
  );

-- Only the owner and admins can open a document
drop policy if exists "Owners and admins can read seller documents" on storage.objects;
create policy "Owners and admins can read seller documents"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'seller-documents'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_admin())
  );

-- Owners can delete a file only if no application uses it (cleanup after a failed submission)
drop policy if exists "Owners can delete unused seller documents" on storage.objects;
create policy "Owners can delete unused seller documents"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'seller-documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (select 1 from public.seller_applications a where a.document_path = name)
  );

-- ============================================================
-- 7. Application form v2: shop details, sample works and an 18+ confirmation
--    (new columns are nullable so applications sent before this update stay valid;
--     the form requires them for every new application)
-- ============================================================
alter table public.seller_applications add column if not exists art_category text;
alter table public.seller_applications add column if not exists years_active smallint;
alter table public.seller_applications add column if not exists portfolio_url text;
alter table public.seller_applications add column if not exists sample_paths text[];
alter table public.seller_applications add column if not exists is_adult boolean;

-- Helper for the check below (a CHECK cannot contain a subquery): every sample file is in the applicant's folder
create or replace function public.paths_in_folder(paths text[], folder uuid)
returns boolean
language sql immutable
as $$
  select coalesce(bool_and(p like folder::text || '/%'), true) from unnest(paths) as p;
$$;

alter table public.seller_applications drop constraint if exists seller_applications_v2_check;
alter table public.seller_applications add constraint seller_applications_v2_check check (
  (art_category is null or art_category in ('painting','drawing','digital','woodwork','weaving','jewelry','pottery','textile','sculpture','other'))
  and (years_active is null or years_active between 0 and 80)
  and (portfolio_url is null or (char_length(portfolio_url) <= 200 and portfolio_url ~* '^https?://'))
  and (sample_paths is null or (cardinality(sample_paths) between 1 and 3 and public.paths_in_folder(sample_paths, applicant_id)))
  and (is_adult is null or is_adult = true)
);

grant insert (art_category, years_active, portfolio_url, sample_paths, is_adult)
  on public.seller_applications to authenticated;

-- Approving also pre-fills the artist's public profile, so they do not retype what they already told us
create or replace function public.approve_seller_application(application_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  app public.seller_applications;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;

  select * into app
  from public.seller_applications
  where id = application_id and status = 'pending'
  for update;

  if not found then
    raise exception 'Application not found or already reviewed';
  end if;

  update public.seller_applications
  set status = 'approved', reviewed_by = (select auth.uid()), reviewed_at = now(), review_note = null
  where id = application_id;

  update public.profiles set role = 'artist' where id = app.applicant_id;

  insert into public.artist_profiles (artist_id, open_for_commission, location, specialty, website_url, years_active, bio)
  values (
    app.applicant_id, app.open_for_commission, left(app.address, 100),
    initcap(app.art_category), app.portfolio_url, app.years_active, app.about
  )
  on conflict (artist_id) do update set
    open_for_commission = excluded.open_for_commission,
    location    = coalesce(public.artist_profiles.location, excluded.location),
    specialty   = coalesce(public.artist_profiles.specialty, excluded.specialty),
    website_url = coalesce(public.artist_profiles.website_url, excluded.website_url),
    years_active = coalesce(public.artist_profiles.years_active, excluded.years_active),
    bio         = coalesce(public.artist_profiles.bio, excluded.bio);
end;
$$;

revoke execute on function public.approve_seller_application(uuid) from public, anon;
grant  execute on function public.approve_seller_application(uuid) to authenticated;

-- Cleanup rule now also protects sample files that an application uses
drop policy if exists "Owners can delete unused seller documents" on storage.objects;
create policy "Owners can delete unused seller documents"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'seller-documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (
      select 1 from public.seller_applications a
      where a.document_path = name or name = any (coalesce(a.sample_paths, '{}'))
    )
  );
