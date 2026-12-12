-- Run once in the Supabase SQL editor, after super_admin.sql.
-- Lets super admins read orders that are waiting for a refund (buyers and artists keep their own access).
drop policy if exists "Super admins can read refund orders" on public.orders;
create policy "Super admins can read refund orders"
  on public.orders for select to authenticated
  using (public.is_super_admin() and payment_status = 'refund_due');