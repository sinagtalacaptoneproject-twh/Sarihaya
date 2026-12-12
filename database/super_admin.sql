-- ============================================================
-- Sarihaya: Super Admin role
-- Run AFTER schema.sql and admin_tools.sql. Safe to run more than once.
-- A super admin can do everything an admin can (is_admin() is true for both), and ALSO:
--   * make a customer an admin, or turn an admin back into a customer
--   * suspend or reactivate admin accounts
-- Nobody can sign up as super admin: it is set by hand in the database (see step 3).
-- ============================================================

-- 1. Add the role. If the SQL Editor complains that the new value cannot be used yet,
--    run just this line first, then run the rest of the file.
alter type public.user_role add value if not exists 'super_admin';

-- 2. Helpers + admin tools (same definitions as schema.sql / admin_tools.sql, so running either order is fine)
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

revoke execute on function public.is_super_admin() from public, anon;
grant  execute on function public.is_super_admin() to authenticated;

-- Super admin only: customer -> admin, or admin -> customer. Artists, super admins and yourself are never changed here.
create or replace function public.super_admin_set_user_role(target_id uuid, new_role text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  target public.profiles;
begin
  if not public.is_super_admin() then
    raise exception 'Not allowed';
  end if;
  if new_role not in ('admin', 'buyer') then
    raise exception 'SINAG: Role must be admin or buyer';
  end if;
  if target_id = (select auth.uid()) then
    raise exception 'SINAG: You cannot change your own role';
  end if;

  select * into target from public.profiles where id = target_id for update;
  if not found then
    raise exception 'SINAG: User not found';
  end if;
  if new_role = 'admin' and target.role::text <> 'buyer' then
    raise exception 'SINAG: Only a customer can be made an admin';
  end if;
  if new_role = 'buyer' and target.role::text <> 'admin' then
    raise exception 'SINAG: Only an admin can be turned back into a customer';
  end if;

  update public.profiles set role = new_role::public.user_role where id = target_id;
end;
$$;

revoke execute on function public.super_admin_set_user_role(uuid, text) from public, anon;
grant  execute on function public.super_admin_set_user_role(uuid, text) to authenticated;

-- 3. Make a super admin (run by itself; edit the email). For the demo login, first create the user
--    superadmin@example.com (password example123) in Supabase -> Authentication -> Users, then run:
-- update public.profiles set role = 'super_admin' where email = 'superadmin@example.com';