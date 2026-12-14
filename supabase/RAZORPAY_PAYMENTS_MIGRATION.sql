-- HijamaNest Razorpay payment ledger. Review and run once in Supabase SQL Editor.
begin;
create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  user_id uuid not null,
  purpose text not null check (purpose in ('advance','balance')),
  amount_paise integer not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  razorpay_order_id text not null unique,
  razorpay_payment_id text unique,
  status text not null default 'created' check (status in ('created','paid','failed')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists payment_transactions_booking_id_idx on public.payment_transactions(booking_id, created_at desc);
create index if not exists payment_transactions_user_id_idx on public.payment_transactions(user_id, created_at desc);
alter table public.payment_transactions enable row level security;
alter table public.payment_transactions force row level security;
revoke all on public.payment_transactions from anon, authenticated, public;
grant select on public.payment_transactions to authenticated;
grant select, insert, update on public.payment_transactions to service_role;
drop policy if exists payment_transactions_owner_read on public.payment_transactions;
create policy payment_transactions_owner_read on public.payment_transactions for select to authenticated
using (user_id = (select auth.uid()) or (auth.jwt()->'app_metadata'->>'role') = 'admin');
create or replace function public.hijamanest_process_payment(p_order_id text, p_payment_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t public.payment_transactions%rowtype; b public.bookings%rowtype; amount numeric(10,2);
begin
  if auth.role() <> 'service_role' then raise exception 'Service role required'; end if;
  select * into t from public.payment_transactions where razorpay_order_id = p_order_id for update;
  if not found then raise exception 'Payment order not found'; end if;
  if t.status = 'paid' then return jsonb_build_object('ok', true, 'duplicate', true); end if;
  select * into b from public.bookings where id = t.booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  amount := t.amount_paise::numeric / 100.0;
  update public.bookings set paid_amount = coalesce(paid_amount,0) + amount,
    payment_status = 'verified', payment_reference = p_payment_id, paid_at = now(),
    advance_paid_at = case when t.purpose = 'advance' then coalesce(advance_paid_at, now()) else advance_paid_at end
    where id = t.booking_id;
  update public.payment_transactions set status = 'paid', razorpay_payment_id = p_payment_id, paid_at = now() where id = t.id;
  return jsonb_build_object('ok', true, 'duplicate', false, 'booking_id', t.booking_id);
end; $$;
revoke all on function public.hijamanest_process_payment(text,text) from public, anon, authenticated;
grant execute on function public.hijamanest_process_payment(text,text) to service_role;
commit;
