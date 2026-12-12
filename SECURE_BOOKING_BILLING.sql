-- HijamaNest booking and payment anti-tampering protections
-- Run this once in Supabase SQL Editor while signed in as the project owner.
-- Admin access is determined ONLY by auth.users.app_metadata.role = 'admin'.

begin;

alter table public.bookings
  add column if not exists cups_used integer not null default 0,
  add column if not exists cup_rate numeric(10,2) not null default 70;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.bookings'::regclass
      and conname = 'bookings_cups_range'
  ) then
    alter table public.bookings
      add constraint bookings_cups_range check (cups_used between 0 and 100);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.bookings'::regclass
      and conname = 'bookings_cup_rate_nonnegative'
  ) then
    alter table public.bookings
      add constraint bookings_cup_rate_nonnegative check (cup_rate >= 0);
  end if;
end $$;

create index if not exists bookings_user_id_created_at_idx
  on public.bookings (user_id, created_at desc);

-- Remove existing table policies so an older permissive policy cannot bypass
-- the stricter rules below. These policies are recreated explicitly.
do $$
declare p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public' and tablename = 'bookings'
  loop
    execute format('drop policy if exists %I on public.bookings', p.policyname);
  end loop;
end $$;

alter table public.bookings enable row level security;
alter table public.bookings force row level security;

revoke all on table public.bookings from anon;
revoke all on table public.bookings from public;
grant select, insert, update on table public.bookings to authenticated;

create policy bookings_select_owner_or_admin
on public.bookings
for select
to authenticated
using (
  user_id = (select auth.uid())
  or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
);

create policy bookings_insert_owner_only
on public.bookings
for insert
to authenticated
with check (user_id = (select auth.uid()));

create policy bookings_update_admin_only
on public.bookings
for update
to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Customers cannot delete bookings. No DELETE grant/policy is provided.

create or replace function public.hijamanest_guard_booking()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  is_admin boolean;
begin
  is_admin :=
    coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
    or coalesce(auth.role() = 'service_role', false);

  if tg_op = 'INSERT' then
    if not is_admin then
      if auth.uid() is null then
        raise exception 'Sign in is required to create a booking.';
      end if;

      -- Never trust payment, price, cup-count or status values sent by a browser.
      new.user_id := auth.uid();
      new.advance_amount := 100;
      new.payment_status := 'unpaid';
      new.booking_status := 'pending';
      new.cups_used := 0;
      new.cup_rate := 70;
      new.paid_amount := 0;
      new.refund_amount := 0;
      new.expense_amount := 0;
      new.payment_reference := null;
      new.paid_at := null;
      new.refunded_at := null;
      new.expense_at := null;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' and not is_admin then
    raise exception 'Only HijamaNest admin can change booking, cup or payment records.';
  end if;

  return new;
end;
$$;

drop trigger if exists hijamanest_guard_booking_trigger on public.bookings;
create trigger hijamanest_guard_booking_trigger
before insert or update on public.bookings
for each row execute function public.hijamanest_guard_booking();

commit;
