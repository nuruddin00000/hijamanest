-- HijamaNest: atomic 24-hour advance refund claim.
-- Run once in Supabase SQL Editor after refund_transactions table exists.
create or replace function public.hijamanest_claim_advance_refund(
  p_booking_id uuid,
  p_user_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings%rowtype;
  t public.payment_transactions%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Service role required';
  end if;
  select * into b from public.bookings
  where id = p_booking_id and user_id = p_user_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if b.booking_status <> 'confirmed' then raise exception 'Only confirmed bookings can be cancelled'; end if;
  if b.advance_paid_at is null then raise exception 'Advance payment timestamp is missing'; end if;
  if now() > b.advance_paid_at + interval '24 hours' then
    raise exception 'The 24-hour cancellation period has ended';
  end if;
  select * into t from public.payment_transactions
  where booking_id = p_booking_id and user_id = p_user_id
    and purpose = 'advance' and status = 'paid'
    and razorpay_payment_id is not null
  order by paid_at asc limit 1;
  if not found then raise exception 'Verified advance payment not found'; end if;
  insert into public.refund_transactions
    (booking_id,user_id,razorpay_payment_id,amount_paise,status)
  values (p_booking_id,p_user_id,t.razorpay_payment_id,t.amount_paise,'pending');
  return jsonb_build_object('booking_id',p_booking_id,
    'payment_id',t.razorpay_payment_id,'amount_paise',t.amount_paise);
end;
$$;
revoke all on function public.hijamanest_claim_advance_refund(uuid,uuid)
from public, anon, authenticated;
grant execute on function public.hijamanest_claim_advance_refund(uuid,uuid)
to service_role;
