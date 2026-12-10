-- ============================================================
-- Check that users can only see their own data.
-- Run each block separately in the SQL Editor. Replace the UUIDs with
-- real ids from: select id, email, role from public.profiles;
-- ============================================================

-- A) Pretend to be a NON-admin user: expect exactly ONE row (their own)
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"PUT-A-BUYER-OR-ARTIST-UUID-HERE","role":"authenticated"}';
select id, email, role from public.profiles;
rollback;

-- B) Same user tries to make themselves admin: expect an error (permission denied)
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"PUT-A-BUYER-OR-ARTIST-UUID-HERE","role":"authenticated"}';
update public.profiles set role = 'admin' where id = 'PUT-A-BUYER-OR-ARTIST-UUID-HERE';
rollback;

-- C) Pretend to be an ADMIN: expect ALL rows
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"PUT-THE-ADMIN-UUID-HERE","role":"authenticated"}';
select id, email, role from public.profiles;
rollback;

-- D) Not logged in (anon): expect "permission denied"
begin;
set local role anon;
select * from public.profiles;
rollback;
