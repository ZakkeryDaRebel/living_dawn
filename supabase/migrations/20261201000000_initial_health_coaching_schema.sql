-- Initial schema for the health coaching site.
-- Supabase's vector extension is used for semantic search embeddings.
create extension if not exists vector with schema extensions;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (length(trim(full_name)) > 0),
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.coaches (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  bio text,
  credentials text,
  specialties text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Membership is managed by trusted server code; clients cannot grant themselves admin access.
create table public.admin_users (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches(profile_id) on delete restrict,
  name text not null check (length(trim(name)) > 0),
  short_description text,
  service_type text not null check (service_type in ('group_class', 'appointment')),
  base_price_cents integer not null check (base_price_cents >= 0),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  appointment_duration_minutes integer,
  is_published boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint services_appointment_duration_check check (
    (service_type = 'appointment' and appointment_duration_minutes in (30, 60))
    or (service_type = 'group_class' and appointment_duration_minutes is null)
  )
);

create table public.coach_weekly_availability (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches(profile_id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  start_local_time time not null,
  end_local_time time not null,
  time_zone text not null default 'America/Denver',
  effective_from date not null default current_date,
  effective_until date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint coach_weekly_availability_time_check check (start_local_time < end_local_time),
  constraint coach_weekly_availability_dates_check check (effective_until is null or effective_until >= effective_from)
);

create table public.coach_availability_overrides (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.coaches(profile_id) on delete cascade,
  local_date date not null,
  override_type text not null check (override_type in ('remove_time', 'add_time', 'replace_day', 'day_off')),
  start_local_time time,
  end_local_time time,
  created_at timestamptz not null default now(),
  constraint coach_availability_override_range_check check (
    (override_type = 'day_off' and start_local_time is null and end_local_time is null)
    or (override_type <> 'day_off' and start_local_time is not null and end_local_time is not null and start_local_time < end_local_time)
  )
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services(id) on delete restrict,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  location text,
  capacity integer not null default 10 check (capacity > 0),
  price_override_cents integer check (price_override_cents is null or price_override_cents >= 0),
  status text not null default 'open' check (status in ('open', 'cancelled', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sessions_time_check check (ends_at > starts_at),
  constraint sessions_service_start_unique unique (service_id, starts_at)
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete restrict,
  customer_id uuid not null references public.profiles(id) on delete restrict,
  extra_attendees integer not null default 0 check (extra_attendees >= 0),
  status text not null default 'pending_payment'
    check (status in ('pending_payment', 'confirmed', 'cancelled', 'expired', 'completed')),
  hold_expires_at timestamptz,
  notification_channel text not null default 'none' check (notification_channel in ('none', 'email', 'sms')),
  subtotal_cents integer not null check (subtotal_cents >= 0),
  discount_cents integer not null default 0 check (discount_cents >= 0),
  total_cents integer not null check (total_cents >= 0),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bookings_discount_check check (discount_cents <= subtotal_cents),
  constraint bookings_total_check check (total_cents = subtotal_cents - discount_cents)
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  method text not null check (method in ('stripe_card', 'cash', 'venmo')),
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'paid', 'failed', 'cancelled', 'expired', 'partially_refunded', 'refunded')),
  amount_cents integer not null check (amount_cents >= 0),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  provider_payment_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete restrict,
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'pending' check (status in ('pending', 'processed', 'failed')),
  provider_refund_id text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (length(trim(code)) > 0),
  discount_type text not null check (discount_type in ('percentage', 'fixed_amount', 'bogo')),
  discount_value integer not null check (discount_value >= 0),
  expires_at timestamptz,
  status text not null default 'active' check (status in ('active', 'partially_redeemed', 'exhausted', 'expired')),
  created_at timestamptz not null default now(),
  constraint coupons_discount_value_check check (
    (discount_type = 'percentage' and discount_value between 1 and 100)
    or (discount_type = 'fixed_amount' and discount_value > 0)
    or (discount_type = 'bogo' and discount_value = 0)
  )
);

create table public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete restrict,
  booking_id uuid not null references public.bookings(id) on delete restrict,
  customer_id uuid not null references public.profiles(id) on delete restrict,
  discount_cents integer not null check (discount_cents >= 0),
  status text not null default 'processing' check (status in ('processing', 'used', 'voided')),
  created_at timestamptz not null default now(),
  unique (coupon_id, booking_id)
);

create table public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (length(trim(email)) > 3),
  status text not null default 'subscribed' check (status in ('subscribed', 'unsubscribed')),
  subscribed_at timestamptz not null default now(),
  unsubscribed_at timestamptz,
  signup_source text,
  constraint newsletter_unsubscribe_time_check check (
    (status = 'subscribed' and unsubscribed_at is null)
    or (status = 'unsubscribed' and unsubscribed_at is not null)
  )
);

create table public.podcast_episodes (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  description text,
  audio_url text not null,
  published_at timestamptz,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 1536 dimensions match a common embedding size; change this typmod if another model is selected.
create table public.content_chunks (
  id uuid primary key default gen_random_uuid(),
  source_type text not null check (source_type in ('service', 'blog', 'podcast')),
  source_id text not null,
  source_url text not null,
  chunk_index integer not null check (chunk_index >= 0),
  paragraph_number integer check (paragraph_number is null or paragraph_number >= 0),
  start_seconds integer check (start_seconds is null or start_seconds >= 0),
  end_seconds integer check (end_seconds is null or end_seconds >= 0),
  content text not null check (length(trim(content)) > 0),
  embedding extensions.vector(1536),
  indexed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint content_chunks_time_check check (end_seconds is null or start_seconds is null or end_seconds >= start_seconds),
  unique (source_type, source_id, chunk_index)
);

create index services_coach_id_idx on public.services(coach_id);
create index services_public_listing_idx on public.services(is_published, is_active) where is_published and is_active;
create index weekly_availability_lookup_idx on public.coach_weekly_availability(coach_id, day_of_week, effective_from, effective_until) where is_active;
create index availability_overrides_lookup_idx on public.coach_availability_overrides(coach_id, local_date);
create index sessions_service_start_idx on public.sessions(service_id, starts_at) where status = 'open';
create index bookings_session_idx on public.bookings(session_id);
create index bookings_customer_recent_idx on public.bookings(customer_id, created_at desc);
create index bookings_active_session_idx on public.bookings(session_id) where status in ('pending_payment', 'confirmed');
create unique index bookings_one_active_per_customer_session_idx
  on public.bookings(session_id, customer_id)
  where status in ('pending_payment', 'confirmed');
create index payments_booking_idx on public.payments(booking_id, created_at desc);
create unique index payments_provider_payment_id_idx on public.payments(provider_payment_id) where provider_payment_id is not null;
create index refunds_payment_idx on public.refunds(payment_id);
create index coupon_redemptions_coupon_idx on public.coupon_redemptions(coupon_id);
create index coupon_redemptions_customer_idx on public.coupon_redemptions(customer_id);
create index podcast_episodes_published_idx on public.podcast_episodes(published_at desc) where published_at is not null;
create index content_chunks_embedding_idx on public.content_chunks using hnsw (embedding extensions.vector_cosine_ops);
create index content_chunks_source_idx on public.content_chunks(source_type, source_id, chunk_index);

create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.set_updated_at();
create trigger coaches_set_updated_at before update on public.coaches
for each row execute function public.set_updated_at();
create trigger services_set_updated_at before update on public.services
for each row execute function public.set_updated_at();
create trigger sessions_set_updated_at before update on public.sessions
for each row execute function public.set_updated_at();
create trigger bookings_set_updated_at before update on public.bookings
for each row execute function public.set_updated_at();
create trigger payments_set_updated_at before update on public.payments
for each row execute function public.set_updated_at();
create trigger podcast_episodes_set_updated_at before update on public.podcast_episodes
for each row execute function public.set_updated_at();

-- Serialize reservations on each session row before checking occupied seats.
-- Expired payment holds stop counting immediately, even before a cleanup job marks them expired.
create or replace function public.enforce_session_capacity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  session_capacity integer;
  occupied_seats integer;
begin
  if new.status not in ('pending_payment', 'confirmed')
     or (new.status = 'pending_payment' and new.hold_expires_at is not null and new.hold_expires_at <= now()) then
    return new;
  end if;

  select s.capacity into session_capacity
  from public.sessions as s
  where s.id = new.session_id
    and s.status = 'open'
    and s.starts_at > now()
  for update;

  if not found then
    raise exception 'Session is not open for booking' using errcode = '23514';
  end if;

  select coalesce(sum(1 + b.extra_attendees), 0)::integer into occupied_seats
  from public.bookings as b
  where b.session_id = new.session_id
    and b.id is distinct from new.id
    and b.status in ('pending_payment', 'confirmed')
    and (b.status <> 'pending_payment' or b.hold_expires_at is null or b.hold_expires_at > now());

  if occupied_seats + 1 + new.extra_attendees > session_capacity then
    raise exception 'Session does not have enough seats' using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger bookings_enforce_capacity
before insert or update of session_id, extra_attendees, status, hold_expires_at
on public.bookings
for each row execute function public.enforce_session_capacity();

-- RLS is enabled everywhere. Customer writes for payments, refunds, coupons, admin membership,
-- and content indexing should go through trusted server code (service role / webhook handlers).
alter table public.profiles enable row level security;
alter table public.coaches enable row level security;
alter table public.admin_users enable row level security;
alter table public.services enable row level security;
alter table public.coach_weekly_availability enable row level security;
alter table public.coach_availability_overrides enable row level security;
alter table public.sessions enable row level security;
alter table public.bookings enable row level security;
alter table public.payments enable row level security;
alter table public.refunds enable row level security;
alter table public.coupons enable row level security;
alter table public.coupon_redemptions enable row level security;
alter table public.newsletter_subscribers enable row level security;
alter table public.podcast_episodes enable row level security;
alter table public.content_chunks enable row level security;

create policy "Profiles are readable by their owner" on public.profiles
for select to authenticated using ((select auth.uid()) = id);
create policy "Profiles are insertable by their owner" on public.profiles
for insert to authenticated with check ((select auth.uid()) = id);
create policy "Profiles are updatable by their owner" on public.profiles
for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "Active coaches are public" on public.coaches
for select to anon, authenticated using (is_active or profile_id = (select auth.uid()));
create policy "Coaches can read their availability" on public.coach_weekly_availability
for select to authenticated using (coach_id = (select auth.uid()));
create policy "Coaches can read their availability overrides" on public.coach_availability_overrides
for select to authenticated using (coach_id = (select auth.uid()));

create policy "Published active services are public" on public.services
for select to anon, authenticated using (
  (is_published and is_active)
  or coach_id = (select auth.uid())
);
create policy "Open sessions for public services are public" on public.sessions
for select to anon, authenticated using (
  (status = 'open' and exists (
    select 1 from public.services as svc
    where svc.id = service_id and svc.is_published and svc.is_active
  ))
  or exists (
    select 1 from public.services as svc
    where svc.id = service_id and svc.coach_id = (select auth.uid())
  )
  or exists (
    select 1 from public.bookings as b
    where b.session_id = sessions.id and b.customer_id = (select auth.uid())
  )
);
create policy "Customers can read their bookings" on public.bookings
for select to authenticated using (customer_id = (select auth.uid()));
create policy "Customers can read their payments" on public.payments
for select to authenticated using (
  exists (select 1 from public.bookings as b where b.id = booking_id and b.customer_id = (select auth.uid()))
);
create policy "Customers can read refunds for their payments" on public.refunds
for select to authenticated using (
  exists (
    select 1 from public.payments as p
    join public.bookings as b on b.id = p.booking_id
    where p.id = payment_id and b.customer_id = (select auth.uid())
  )
);
create policy "Published podcast episodes are public" on public.podcast_episodes
for select to anon, authenticated using (published_at is not null and published_at <= now());
create policy "Published content chunks are public" on public.content_chunks
for select to anon, authenticated using (
  source_type = 'blog'
  or (source_type = 'service' and exists (
    select 1 from public.services as svc
    where svc.id::text = source_id and svc.is_published and svc.is_active
  ))
  or (source_type = 'podcast' and exists (
    select 1 from public.podcast_episodes as ep
    where ep.id::text = source_id and ep.published_at is not null and ep.published_at <= now()
  ))
);

-- Public newsletter signup is allowed; subscriber management remains server-controlled.
create policy "Visitors can subscribe to the newsletter" on public.newsletter_subscribers
for insert to anon, authenticated with check (status = 'subscribed' and unsubscribed_at is null);

-- Publish only public coach fields; profile phone numbers and account details stay private.
create view public.public_coaches as
select c.profile_id, p.full_name, c.bio, c.credentials, c.specialties
from public.coaches as c
join public.profiles as p on p.id = c.profile_id
where c.is_active;

grant select on public.public_coaches to anon, authenticated;

-- Create a profile at signup so authenticated customers can book without a second profile step.
create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(new.email, 'Member'), '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.create_profile_for_new_user();

-- Authenticated users reserve their own session. The booking trigger locks the session row and
-- enforces capacity; this function calculates the price from trusted database values.
create or replace function public.reserve_booking(
  requested_session_id uuid,
  requested_extra_attendees integer default 0,
  requested_method text default 'stripe_card'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  session_price integer;
  session_currency text;
  new_booking_id uuid;
  booking_status text;
  booking_hold_expires_at timestamptz;
begin
  if current_user_id is null then
    raise exception 'Sign in before booking' using errcode = '28000';
  end if;
  if requested_extra_attendees < 0 then
    raise exception 'Extra attendees cannot be negative' using errcode = '22023';
  end if;
  if requested_method not in ('stripe_card', 'cash', 'venmo') then
    raise exception 'Unsupported payment method' using errcode = '22023';
  end if;

  select coalesce(s.price_override_cents, svc.base_price_cents), svc.currency
    into session_price, session_currency
  from public.sessions as s
  join public.services as svc on svc.id = s.service_id
  join public.coaches as c on c.profile_id = svc.coach_id
  where s.id = requested_session_id
    and s.status = 'open'
    and s.starts_at > now()
    and svc.is_active and svc.is_published and c.is_active;

  if not found then
    raise exception 'Session is not available for booking' using errcode = '23514';
  end if;

  booking_status := case when requested_method = 'cash' then 'confirmed' else 'pending_payment' end;
  booking_hold_expires_at := case requested_method
    when 'stripe_card' then now() + interval '2 hours'
    when 'venmo' then now() + interval '24 hours'
    else null
  end;

  insert into public.bookings (
    session_id, customer_id, extra_attendees, status, hold_expires_at,
    subtotal_cents, discount_cents, total_cents, currency
  ) values (
    requested_session_id, current_user_id, requested_extra_attendees, booking_status, booking_hold_expires_at,
    session_price * (1 + requested_extra_attendees), 0,
    session_price * (1 + requested_extra_attendees), session_currency
  ) returning id into new_booking_id;

  insert into public.payments (booking_id, method, status, amount_cents, currency)
  values (new_booking_id, requested_method, 'pending', session_price * (1 + requested_extra_attendees), session_currency);

  return new_booking_id;
end;
$$;

revoke all on function public.reserve_booking(uuid, integer, text) from public, anon;
grant execute on function public.reserve_booking(uuid, integer, text) to authenticated;
