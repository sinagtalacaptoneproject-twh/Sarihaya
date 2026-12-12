-- ============================================================
-- Sarihaya: profiles table, roles, and Row Level Security
-- Safe to run more than once (SQL Editor -> New query -> Run).
-- ============================================================

-- 1. Allowed roles
do $$
begin
  create type public.user_role as enum ('buyer', 'artist', 'admin', 'super_admin');
exception when duplicate_object then null;
end $$;

-- 2. One profile row per Supabase Auth user
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text,
  full_name  text,
  role       public.user_role not null default 'buyer',
  created_at timestamptz not null default now()
);

-- 3. Create a profile automatically when someone registers.
--    EVERY new user starts as a 'buyer'. Sellers (artists) must apply and be approved by an
--    admin (see database/seller_applications.sql). Nobody can sign up as artist or admin.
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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 4. Helpers used by policies. is_admin() is true for admins AND super admins, so a super admin can do
--    everything an admin can. (role is compared as text so this also works in the same run that adds the value.)
create or replace function public.is_admin()
returns boolean
language sql
security definer set search_path = ''
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role::text in ('admin', 'super_admin')
  );
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
security definer set search_path = ''
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role::text = 'super_admin'
  );
$$;

-- 5. Row Level Security: nobody can touch a row unless a policy allows it
alter table public.profiles enable row level security;

drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read their own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "Admins can read all profiles" on public.profiles;
create policy "Admins can read all profiles"
  on public.profiles for select to authenticated
  using (public.is_admin());

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- There are NO insert or delete policies on purpose:
-- profiles are created only by the trigger above and deleted only with the auth user.

-- 6. Table permissions (a second layer on top of RLS)
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
-- Users may edit ONLY their name, never their role or email
grant update (full_name) on public.profiles to authenticated;

-- Lock down the helper functions so only logged-in users can call them
revoke execute on function public.is_admin() from public, anon;
grant  execute on function public.is_admin() to authenticated;
revoke execute on function public.is_super_admin() from public, anon;
grant  execute on function public.is_super_admin() to authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 7. Create profiles for users who registered BEFORE this script was run
insert into public.profiles (id, email)
select id, email from auth.users
on conflict (id) do nothing;

-- 8. Make yourself admin (edit the email, then run this line by itself)
-- update public.profiles set role = 'admin' where email = 'you@example.com';
-- Make yourself super admin (can also make and remove admins):
-- update public.profiles set role = 'super_admin' where email = 'you@example.com';
-- Make someone an artist:
-- update public.profiles set role = 'artist' where email = 'artist@example.com';