-- Run once in the Supabase SQL editor. Admins and super admins get totals and a read-only order list
-- (no addresses or phone numbers). Dates are Philippine time, both inclusive.
create or replace function public.admin_sales_report(date_from date, date_to date)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  start_at timestamptz := date_from::timestamp at time zone 'Asia/Manila';
  end_at   timestamptz := (date_to + 1)::timestamp at time zone 'Asia/Manila';
begin
  if not (coalesce(public.is_admin(), false) or coalesce(public.is_super_admin(), false)) then
    raise exception 'Not allowed';
  end if;

  return (
    with o as (
      select * from public.orders where placed_at >= start_at and placed_at < end_at
    )
    select jsonb_build_object(
      'order_count', (select count(*) from o),
      'order_value', (select coalesce(sum(total), 0) from o where status <> 'cancelled' and payment_status <> 'refunded'),
      'paid_value',  (select coalesce(sum(total), 0) from o where payment_status = 'paid'),
      'order_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                       from (select status, count(*) n from o group by status) s),
      'commission_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                       from (select status, count(*) n from public.commission_requests
                             where created_at >= start_at and created_at < end_at group by status) c),
      'orders', (select coalesce(jsonb_agg(to_jsonb(r) order by r.placed_at desc), '[]'::jsonb)
                 from (select o.order_number, o.placed_at, o.status, o.payment_method, o.payment_status, o.total,
                              b.full_name as buyer, a.full_name as artist
                       from o
                       join public.profiles b on b.id = o.buyer_id
                       join public.profiles a on a.id = o.artist_id
                       order by o.placed_at desc limit 1000) r)
    )
  );
end;
$$;

revoke execute on function public.admin_sales_report(date, date) from public, anon;
grant  execute on function public.admin_sales_report(date, date) to authenticated;