-- ============================================================
-- Sarihaya: Super Admin role (Phase 1: database & security, SA01-SA05)
-- Run AFTER schema.sql, artworks.sql, seller_applications.sql, admin_tools.sql, orders.sql and reviews.sql.
-- Safe to run more than once.
-- A super admin can do everything an admin can (is_admin() is true for both), and ALSO:
--   * make a customer an admin, or turn an admin back into a customer
--   * suspend or reactivate admin accounts
--   * edit site settings, taxonomies and branding; read the immutable audit log; override refunds
-- Nobody can sign up as super admin: it is set by hand in the database (see the last step).
-- ============================================================

-- 1. Add the role. If the SQL Editor complains that the new value cannot be used yet,
--    run just this line first, then run the rest of the file.
alter type public.user_role add value if not exists 'super_admin';

-- 2. Profile columns (suspended already comes from admin_tools.sql; repeated so order does not matter)
alter table public.profiles add column if not exists suspended boolean not null default false;
alter table public.profiles add column if not exists suspended_at timestamptz;
alter table public.profiles add column if not exists must_change_password boolean not null default false;
-- Users still can only edit full_name (column grants in schema.sql), so they cannot touch these flags.

-- 3. Helpers (same is_admin() as schema.sql; is_super_admin() now also requires an active account)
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
    where id = (select auth.uid()) and role::text = 'super_admin' and suspended = false
  );
$$;

revoke execute on function public.is_super_admin() from public, anon;
grant  execute on function public.is_super_admin() to authenticated;

-- A user clears their own "must change password" flag after setting a new password
create or replace function public.clear_must_change_password()
returns void
language sql
security definer set search_path = ''
as $$
  update public.profiles set must_change_password = false where id = (select auth.uid());
$$;

revoke execute on function public.clear_must_change_password() from public, anon;
grant  execute on function public.clear_must_change_password() to authenticated;

-- 4. Immutable audit log -------------------------------------------------------------
create table if not exists public.admin_audit_logs (
  id           uuid primary key default gen_random_uuid(),
  actor_id     uuid references public.profiles(id) on delete restrict,  -- restrict: history is kept; null only for manual SQL actions
  action_type  text not null check (char_length(action_type) between 2 and 80),
  target_table text not null,
  target_id    text,
  details      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);

create index if not exists admin_audit_logs_created_idx on public.admin_audit_logs (created_at desc);
create index if not exists admin_audit_logs_actor_idx   on public.admin_audit_logs (actor_id, created_at desc);
create index if not exists admin_audit_logs_action_idx  on public.admin_audit_logs (action_type, created_at desc);

-- Internal writer used by the functions below. Not callable from the browser.
create or replace function public.log_admin_action(
  p_action_type text, p_target_table text, p_target_id text, p_details jsonb default '{}'::jsonb
)
returns void
language sql
security definer set search_path = ''
as $$
  insert into public.admin_audit_logs (actor_id, action_type, target_table, target_id, details)
  values ((select auth.uid()), p_action_type, p_target_table, p_target_id, coalesce(p_details, '{}'::jsonb));
$$;

revoke execute on function public.log_admin_action(text, text, text, jsonb) from public, anon, authenticated;

-- Logs can never be edited, deleted or truncated (even by accident from the SQL editor)
create or replace function public.block_audit_log_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'SINAG: Audit logs are immutable';
end;
$$;

revoke execute on function public.block_audit_log_changes() from public, anon, authenticated;

drop trigger if exists admin_audit_logs_immutable on public.admin_audit_logs;
create trigger admin_audit_logs_immutable
  before update or delete on public.admin_audit_logs
  for each row execute function public.block_audit_log_changes();

drop trigger if exists admin_audit_logs_no_truncate on public.admin_audit_logs;
create trigger admin_audit_logs_no_truncate
  before truncate on public.admin_audit_logs
  for each statement execute function public.block_audit_log_changes();

alter table public.admin_audit_logs enable row level security;

revoke all on public.admin_audit_logs from anon, authenticated;
grant select, insert on public.admin_audit_logs to authenticated;

drop policy if exists "Super admins can read audit logs" on public.admin_audit_logs;
create policy "Super admins can read audit logs"
  on public.admin_audit_logs for select to authenticated
  using (public.is_super_admin());

drop policy if exists "Super admins can insert audit logs" on public.admin_audit_logs;
create policy "Super admins can insert audit logs"
  on public.admin_audit_logs for insert to authenticated
  with check (public.is_super_admin() and actor_id = (select auth.uid()));

-- Explicit denies: nobody (including super admins) can update or delete
drop policy if exists "Audit logs cannot be updated" on public.admin_audit_logs;
create policy "Audit logs cannot be updated"
  on public.admin_audit_logs for update to authenticated
  using (false) with check (false);

drop policy if exists "Audit logs cannot be deleted" on public.admin_audit_logs;
create policy "Audit logs cannot be deleted"
  on public.admin_audit_logs for delete to authenticated
  using (false);

-- 5. A super admin can never be suspended, demoted or deleted ----------------------------
create or replace function public.protect_super_admin()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.role::text = 'super_admin' then
      raise exception 'SINAG: A super admin account cannot be deleted';
    end if;
    return old;
  end if;
  if old.role::text = 'super_admin' and new.role::text <> 'super_admin' then
    raise exception 'SINAG: A super admin cannot be demoted';
  end if;
  if old.role::text = 'super_admin' and new.suspended then
    raise exception 'SINAG: A super admin cannot be suspended';
  end if;
  return new;
end;
$$;

revoke execute on function public.protect_super_admin() from public, anon, authenticated;

drop trigger if exists protect_super_admin on public.profiles;
create trigger protect_super_admin
  before update or delete on public.profiles
  for each row execute function public.protect_super_admin();

-- 6. Role management (super admin only) --------------------------------------------------
-- customer -> admin, or admin -> customer. Super admins, artists and yourself are never changed here.
create or replace function public.super_admin_update_admin_role(target_user_id uuid, new_role text)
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
  if target_user_id = (select auth.uid()) then
    raise exception 'SINAG: You cannot change your own role';
  end if;

  select * into target from public.profiles where id = target_user_id for update;
  if not found then
    raise exception 'SINAG: User not found';
  end if;
  if target.role::text = 'super_admin' then
    raise exception 'SINAG: A super admin role cannot be changed';
  end if;
  if new_role = 'admin' and target.role::text <> 'buyer' then
    raise exception 'SINAG: Only a customer can be made an admin';
  end if;
  if new_role = 'buyer' and target.role::text <> 'admin' then
    raise exception 'SINAG: Only an admin can be turned back into a customer';
  end if;

  update public.profiles set role = new_role::public.user_role where id = target_user_id;

  perform public.log_admin_action(
    case when new_role = 'admin' then 'admin_promoted' else 'admin_demoted' end,
    'profiles', target_user_id::text,
    jsonb_build_object('email', target.email, 'old_role', target.role::text, 'new_role', new_role)
  );
end;
$$;

revoke execute on function public.super_admin_update_admin_role(uuid, text) from public, anon;
grant  execute on function public.super_admin_update_admin_role(uuid, text) to authenticated;

-- Older name kept for existing code; now just calls the audited function above
create or replace function public.super_admin_set_user_role(target_id uuid, new_role text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  perform public.super_admin_update_admin_role(target_id, new_role);
end;
$$;

revoke execute on function public.super_admin_set_user_role(uuid, text) from public, anon;
grant  execute on function public.super_admin_set_user_role(uuid, text) to authenticated;

-- 7. Suspend / reactivate (hardened + audited) -------------------------------------------
-- Admins can suspend customers and artists only. Only a super admin can suspend an admin.
-- Nobody can suspend a super admin or themselves.
create or replace function public.admin_set_user_suspended(target_id uuid, suspend boolean)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  target public.profiles;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;

  select * into target from public.profiles where id = target_id for update;
  if not found then
    raise exception 'SINAG: User not found';
  end if;
  if target.id = (select auth.uid()) then
    raise exception 'SINAG: You cannot suspend your own account';
  end if;
  if target.role::text = 'super_admin' then
    raise exception 'SINAG: Super admin accounts cannot be suspended';
  end if;
  if target.role::text = 'admin' and not public.is_super_admin() then
    raise exception 'SINAG: Only a super admin can suspend an admin';
  end if;

  update public.profiles
  set suspended = suspend,
      suspended_at = case when suspend then now() else null end
  where id = target_id;

  perform public.log_admin_action(
    case when suspend then 'user_suspended' else 'user_reactivated' end,
    'profiles', target_id::text,
    jsonb_build_object('email', target.email, 'target_role', target.role::text)
  );
end;
$$;

revoke execute on function public.admin_set_user_suspended(uuid, boolean) from public, anon;
grant  execute on function public.admin_set_user_suspended(uuid, boolean) to authenticated;

-- 8. Hiding artworks (audited) -------------------------------------------------------------
create or replace function public.admin_hide_artwork(artwork_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  art public.artworks;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;

  select * into art from public.artworks where id = artwork_id for update;
  if not found then
    raise exception 'SINAG: Artwork not found';
  end if;
  if art.status = 'hidden' then
    return;  -- already hidden: nothing to change or log
  end if;

  update public.artworks set status = 'hidden' where id = artwork_id;

  perform public.log_admin_action(
    'artwork_hidden', 'artworks', artwork_id::text,
    jsonb_build_object('title', art.title, 'artist_id', art.artist_id, 'previous_status', art.status)
  );
end;
$$;

revoke execute on function public.admin_hide_artwork(uuid) from public, anon;
grant  execute on function public.admin_hide_artwork(uuid) to authenticated;

-- 9. Seller application decisions (audited) -----------------------------------------------
-- Logged by a trigger instead of copying approve/reject_seller_application here, so the log keeps
-- working even if seller_applications.sql is run again later and redefines those functions.
create or replace function public.audit_seller_application_review()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if old.status = 'pending' and new.status in ('approved', 'rejected') then
    perform public.log_admin_action(
      'seller_application_' || new.status, 'seller_applications', new.id::text,
      jsonb_build_object('applicant_id', new.applicant_id, 'review_note', new.review_note)
    );
  end if;
  return null;
end;
$$;

revoke execute on function public.audit_seller_application_review() from public, anon, authenticated;

drop trigger if exists audit_seller_application_review on public.seller_applications;
create trigger audit_seller_application_review
  after update of status on public.seller_applications
  for each row execute function public.audit_seller_application_review();

-- 10. Review reports + moderation (audited) -------------------------------------------------
-- Reports did not exist yet. review_id is set to null (not deleted) when a review is removed,
-- so the report and its audit trail survive.
create table if not exists public.review_reports (
  id              uuid primary key default gen_random_uuid(),
  review_id       uuid references public.reviews(id) on delete set null,
  reporter_id     uuid not null references public.profiles(id) on delete cascade,
  reason          text not null check (char_length(btrim(reason)) between 5 and 500),
  status          text not null default 'open' check (status in ('open', 'dismissed', 'resolved')),
  resolution_note text check (resolution_note is null or char_length(resolution_note) <= 500),
  resolved_by     uuid references public.profiles(id) on delete set null,
  resolved_at     timestamptz,
  created_at      timestamptz not null default now(),
  unique (review_id, reporter_id)
);

create index if not exists review_reports_status_idx on public.review_reports (status, created_at desc);

alter table public.review_reports enable row level security;

revoke all on public.review_reports from anon, authenticated;
grant select on public.review_reports to authenticated;
grant insert (review_id, reporter_id, reason) on public.review_reports to authenticated;

drop policy if exists "Reporters can read their reports" on public.review_reports;
create policy "Reporters can read their reports"
  on public.review_reports for select to authenticated
  using ((select auth.uid()) = reporter_id);

drop policy if exists "Admins can read all review reports" on public.review_reports;
create policy "Admins can read all review reports"
  on public.review_reports for select to authenticated
  using (public.is_admin());

drop policy if exists "Buyers and artists can report reviews" on public.review_reports;
create policy "Buyers and artists can report reviews"
  on public.review_reports for insert to authenticated
  with check (
    (select auth.uid()) = reporter_id
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role::text in ('buyer', 'artist') and p.suspended = false
    )
  );

-- Admin decides a report: 'dismiss' (report is invalid) or 'delete_review' (review is removed;
-- the artwork rating is recalculated by the existing refresh_artwork_rating trigger).
create or replace function public.admin_resolve_review_report(report_id uuid, resolution text, note text default null)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  rep public.review_reports;
  rev public.reviews;
  clean_note text := nullif(btrim(coalesce(note, '')), '');
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  if resolution not in ('dismiss', 'delete_review') then
    raise exception 'SINAG: Resolution must be dismiss or delete_review';
  end if;
  if clean_note is not null and char_length(clean_note) > 500 then
    raise exception 'SINAG: The note must be 500 characters or fewer';
  end if;

  select * into rep from public.review_reports r where r.id = report_id and r.status = 'open' for update;
  if not found then
    raise exception 'SINAG: Report not found or already handled';
  end if;

  if resolution = 'delete_review' and rep.review_id is not null then
    select * into rev from public.reviews where id = rep.review_id for update;
  end if;

  update public.review_reports
  set status = case when resolution = 'dismiss' then 'dismissed' else 'resolved' end,
      resolution_note = clean_note,
      resolved_by = (select auth.uid()),
      resolved_at = now()
  where id = report_id;

  if resolution = 'delete_review' and rev.id is not null then
    delete from public.reviews where id = rev.id;
  end if;

  perform public.log_admin_action(
    'review_report_' || case when resolution = 'dismiss' then 'dismissed' else 'review_deleted' end,
    'review_reports', report_id::text,
    jsonb_build_object(
      'review_id', rep.review_id, 'reporter_id', rep.reporter_id, 'reason', rep.reason, 'note', clean_note,
      'review_artwork_id', rev.artwork_id, 'review_buyer_id', rev.buyer_id, 'review_rating', rev.rating
    )
  );
end;
$$;

revoke execute on function public.admin_resolve_review_report(uuid, text, text) from public, anon;
grant  execute on function public.admin_resolve_review_report(uuid, text, text) to authenticated;

-- 11. Refund override (super admin only) ------------------------------------------------------
-- payment_status gains two values. Something outside this file marks an order 'refund_due'.
alter table public.orders drop constraint if exists orders_payment_status_check;
alter table public.orders add constraint orders_payment_status_check
  check (payment_status in ('unpaid', 'paid', 'refund_due', 'refunded'));

alter table public.orders add column if not exists refunded_at timestamptz;
alter table public.orders add column if not exists refund_reason text
  check (refund_reason is null or char_length(refund_reason) <= 500);

create or replace function public.super_admin_override_refund(target_order_id uuid, reason_text text)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  o public.orders;
  clean_reason text := btrim(coalesce(reason_text, ''));
begin
  if not public.is_super_admin() then
    raise exception 'Not allowed';
  end if;
  if char_length(clean_reason) < 5 or char_length(clean_reason) > 500 then
    raise exception 'SINAG: A reason of 5 to 500 characters is required';
  end if;

  select * into o from public.orders where id = target_order_id for update;
  if not found then
    raise exception 'SINAG: Order not found';
  end if;
  if o.payment_status <> 'refund_due' then
    raise exception 'SINAG: Only an order with a refund due can be refunded';
  end if;

  update public.orders
  set payment_status = 'refunded', refunded_at = now(), refund_reason = clean_reason
  where id = o.id;

  perform public.log_admin_action(
    'refund_overridden', 'orders', o.id::text,
    jsonb_build_object(
      'order_number', o.order_number, 'total', o.total, 'buyer_id', o.buyer_id,
      'artist_id', o.artist_id, 'order_status', o.status, 'reason', clean_reason
    )
  );
end;
$$;

revoke execute on function public.super_admin_override_refund(uuid, text) from public, anon;
grant  execute on function public.super_admin_override_refund(uuid, text) to authenticated;

-- 12. System settings (one row, id = 1) -------------------------------------------------------
create table if not exists public.system_settings (
  id                          smallint primary key default 1 check (id = 1),
  site_title                  text not null default 'Sarihaya' check (char_length(site_title) between 1 and 100),
  announcement_bar            text check (announcement_bar is null or char_length(announcement_bar) <= 300),
  footer_text                 text check (footer_text is null or char_length(footer_text) <= 500),
  partner_copy                text check (partner_copy is null or char_length(partner_copy) <= 2000),
  about_content               text check (about_content is null or char_length(about_content) <= 10000),
  logo_light_url              text,
  logo_dark_url               text,
  favicon_url                 text,
  hero_banners                jsonb not null default '[]'::jsonb check (jsonb_typeof(hero_banners) = 'array'),
  featured_artwork_ids        uuid[] not null default '{}',
  featured_artist_ids         uuid[] not null default '{}',
  low_stock_threshold         integer not null default 3  check (low_stock_threshold >= 0),
  unpaid_order_expiry_hours   integer not null default 24 check (unpaid_order_expiry_hours > 0),
  commission_quote_expiry_days integer not null default 7 check (commission_quote_expiry_days > 0),
  updated_at                  timestamptz not null default now(),
  updated_by                  uuid references public.profiles(id) on delete set null
);

-- If the table already existed from an earlier try, make sure every column is there
alter table public.system_settings add column if not exists site_title text not null default 'Sarihaya';
alter table public.system_settings add column if not exists announcement_bar text;
alter table public.system_settings add column if not exists footer_text text;
alter table public.system_settings add column if not exists partner_copy text;
alter table public.system_settings add column if not exists about_content text;
alter table public.system_settings add column if not exists logo_light_url text;
alter table public.system_settings add column if not exists logo_dark_url text;
alter table public.system_settings add column if not exists favicon_url text;
alter table public.system_settings add column if not exists hero_banners jsonb not null default '[]'::jsonb;
alter table public.system_settings add column if not exists featured_artwork_ids uuid[] not null default '{}';
alter table public.system_settings add column if not exists featured_artist_ids uuid[] not null default '{}';
alter table public.system_settings add column if not exists low_stock_threshold integer not null default 3;
alter table public.system_settings add column if not exists unpaid_order_expiry_hours integer not null default 24;
alter table public.system_settings add column if not exists commission_quote_expiry_days integer not null default 7;
alter table public.system_settings add column if not exists updated_at timestamptz not null default now();
alter table public.system_settings add column if not exists updated_by uuid references public.profiles(id) on delete set null;

insert into public.system_settings (id) values (1) on conflict (id) do nothing;

create or replace function public.touch_system_settings()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

revoke execute on function public.touch_system_settings() from public, anon, authenticated;

drop trigger if exists touch_system_settings on public.system_settings;
create trigger touch_system_settings
  before update on public.system_settings
  for each row execute function public.touch_system_settings();

alter table public.system_settings enable row level security;

revoke all on public.system_settings from anon, authenticated;
grant select on public.system_settings to anon, authenticated;
grant insert, update, delete on public.system_settings to authenticated;

drop policy if exists "Anyone can read system settings" on public.system_settings;
create policy "Anyone can read system settings"
  on public.system_settings for select to anon, authenticated
  using (true);

drop policy if exists "Super admins can insert system settings" on public.system_settings;
create policy "Super admins can insert system settings"
  on public.system_settings for insert to authenticated
  with check (public.is_super_admin());

drop policy if exists "Super admins can update system settings" on public.system_settings;
create policy "Super admins can update system settings"
  on public.system_settings for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

drop policy if exists "Super admins can delete system settings" on public.system_settings;
create policy "Super admins can delete system settings"
  on public.system_settings for delete to authenticated
  using (public.is_super_admin());

-- 13. Taxonomies (artwork mediums, disability types) --------------------------------------------
create table if not exists public.system_taxonomies (
  id         uuid primary key default gen_random_uuid(),
  type       text not null check (type in ('medium', 'disability')),
  label      text not null check (char_length(btrim(label)) between 2 and 100),
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index if not exists system_taxonomies_type_label_key
  on public.system_taxonomies (type, lower(label));

alter table public.system_taxonomies enable row level security;

revoke all on public.system_taxonomies from anon, authenticated;
grant select on public.system_taxonomies to anon, authenticated;
grant insert, update, delete on public.system_taxonomies to authenticated;

-- Public sees active labels only; super admins also see inactive ones so they can reactivate them
drop policy if exists "Anyone can read active taxonomies" on public.system_taxonomies;
create policy "Anyone can read active taxonomies"
  on public.system_taxonomies for select to anon, authenticated
  using (is_active);

drop policy if exists "Super admins can read all taxonomies" on public.system_taxonomies;
create policy "Super admins can read all taxonomies"
  on public.system_taxonomies for select to authenticated
  using (public.is_super_admin());

drop policy if exists "Super admins can insert taxonomies" on public.system_taxonomies;
create policy "Super admins can insert taxonomies"
  on public.system_taxonomies for insert to authenticated
  with check (public.is_super_admin());

drop policy if exists "Super admins can update taxonomies" on public.system_taxonomies;
create policy "Super admins can update taxonomies"
  on public.system_taxonomies for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

drop policy if exists "Super admins can delete taxonomies" on public.system_taxonomies;
create policy "Super admins can delete taxonomies"
  on public.system_taxonomies for delete to authenticated
  using (public.is_super_admin());

-- 14. Storage bucket for logos, favicon and banners (public read, super admin writes) --------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'system-assets', 'system-assets', true, 5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/x-icon', 'image/vnd.microsoft.icon']  -- no SVG: it can carry scripts
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Anyone can read system assets" on storage.objects;
create policy "Anyone can read system assets"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'system-assets');

drop policy if exists "Super admins can upload system assets" on storage.objects;
create policy "Super admins can upload system assets"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'system-assets' and public.is_super_admin());

drop policy if exists "Super admins can update system assets" on storage.objects;
create policy "Super admins can update system assets"
  on storage.objects for update to authenticated
  using (bucket_id = 'system-assets' and public.is_super_admin())
  with check (bucket_id = 'system-assets' and public.is_super_admin());

drop policy if exists "Super admins can delete system assets" on storage.objects;
create policy "Super admins can delete system assets"
  on storage.objects for delete to authenticated
  using (bucket_id = 'system-assets' and public.is_super_admin());

-- 15. Make a super admin (run by itself; edit the email). For the demo login, first create the user
--     superadmin@example.com (password example123) in Supabase -> Authentication -> Users, then run:
-- update public.profiles set role = 'super_admin' where email = 'superadmin@example.com';