-- ============================================================
-- Sarihaya: newsletter signups (the "Notes from our community" box in the footer)
-- Run AFTER database/schema.sql. Safe to run more than once.
--
-- Visitors and logged-in users add their email through the function below.
-- Only admins can read or remove the list from the browser.
-- ============================================================

create table if not exists public.newsletter_subscribers (
  id         uuid primary key default gen_random_uuid(),
  email      text not null unique check (
               char_length(email) between 5 and 254
               and email = lower(btrim(email))
               and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_at timestamptz not null default now()
);

alter table public.newsletter_subscribers enable row level security;

drop policy if exists "Admins can read newsletter subscribers" on public.newsletter_subscribers;
create policy "Admins can read newsletter subscribers"
  on public.newsletter_subscribers for select to authenticated
  using (public.is_admin());

drop policy if exists "Admins can remove newsletter subscribers" on public.newsletter_subscribers;
create policy "Admins can remove newsletter subscribers"
  on public.newsletter_subscribers for delete to authenticated
  using (public.is_admin());

revoke all on public.newsletter_subscribers from anon, authenticated;
grant select, delete on public.newsletter_subscribers to authenticated;

-- Sign up. Checks everything inside, so the browser cannot cheat.
create or replace function public.subscribe_to_newsletter(p_email text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  clean text := lower(btrim(coalesce(p_email, '')));
begin
  if char_length(clean) < 5 or char_length(clean) > 254 or clean !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'SINAG: Please enter a valid email address';
  end if;

  -- Slow down floods from scripts: at most 200 new signups per hour in total
  if (select count(*) from public.newsletter_subscribers where created_at > now() - interval '1 hour') >= 200 then
    raise exception 'SINAG: Too many signups right now. Please try again later';
  end if;

  -- Signing up twice does nothing, and never reveals who is already on the list
  insert into public.newsletter_subscribers (email) values (clean) on conflict (email) do nothing;
end;
$$;

revoke execute on function public.subscribe_to_newsletter(text) from public;
grant  execute on function public.subscribe_to_newsletter(text) to anon, authenticated;