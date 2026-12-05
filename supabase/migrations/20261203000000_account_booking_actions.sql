-- Let customers cancel their own upcoming bookings without granting broad UPDATE access.
create or replace function public.cancel_my_booking(requested_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  booking_status text;
  session_start timestamptz;
begin
  if current_user_id is null then
    raise exception 'Sign in before cancelling a booking.' using errcode = '28000';
  end if;

  select b.status, s.starts_at
    into booking_status, session_start
  from public.bookings as b
  join public.sessions as s on s.id = b.session_id
  where b.id = requested_booking_id
    and b.customer_id = current_user_id
  for update of b, s;

  if not found then
    raise exception 'Booking not found.' using errcode = 'P0002';
  end if;
  if booking_status not in ('pending_payment', 'confirmed') then
    raise exception 'This booking can no longer be cancelled.' using errcode = '23514';
  end if;
  if session_start <= now() then
    raise exception 'Only upcoming bookings can be cancelled.' using errcode = '23514';
  end if;

  update public.bookings
  set status = 'cancelled', hold_expires_at = null, updated_at = now()
  where id = requested_booking_id;

  update public.payments
  set status = 'cancelled', updated_at = now()
  where booking_id = requested_booking_id
    and status in ('pending', 'processing');
end;
$$;

revoke all on function public.cancel_my_booking(uuid) from public, anon;
grant execute on function public.cancel_my_booking(uuid) to authenticated;

-- Retain booking/payment records for business records while removing their account association.
alter table public.bookings alter column customer_id drop not null;
alter table public.bookings drop constraint bookings_customer_id_fkey;
alter table public.bookings add constraint bookings_customer_id_fkey
  foreign key (customer_id) references public.profiles(id) on delete set null;

alter table public.coupon_redemptions alter column customer_id drop not null;
alter table public.coupon_redemptions drop constraint coupon_redemptions_customer_id_fkey;
alter table public.coupon_redemptions add constraint coupon_redemptions_customer_id_fkey
  foreign key (customer_id) references public.profiles(id) on delete set null;

-- Deleting a customer also releases future session capacity and voids unpaid payment attempts.
create or replace function public.cancel_future_bookings_before_profile_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.bookings as b
  set status = 'cancelled', hold_expires_at = null, updated_at = now()
  from public.sessions as s
  where b.session_id = s.id
    and b.customer_id = old.id
    and b.status in ('pending_payment', 'confirmed')
    and s.starts_at > now();

  update public.payments as p
  set status = 'cancelled', updated_at = now()
  where p.booking_id in (
    select b.id from public.bookings as b
    where b.customer_id = old.id and b.status = 'cancelled'
  )
    and p.status in ('pending', 'processing');

  return old;
end;
$$;

create trigger profiles_cancel_future_bookings_before_delete
before delete on public.profiles
for each row execute function public.cancel_future_bookings_before_profile_delete();
