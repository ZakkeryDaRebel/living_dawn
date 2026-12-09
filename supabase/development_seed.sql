-- Living Dawn development data only.
--
-- Before running this script, create the six login-capable users below in
-- Supabase Dashboard > Authentication > Users for the DEVELOPMENT project.
-- Use Add user / Create user and set passwords there. Do not insert directly
-- into auth.users: Supabase Auth owns that schema, and this script relies on
-- the on_auth_user_created trigger to create the profile rows.
--
-- The script is re-runnable and only inserts/updates rows. It does not delete
-- data, send emails, or call Stripe. The payment rows are fictional examples.
-- The audio URLs use example.test placeholders and should be replaced before
-- using the podcast links for a real demo.

begin;

do $$
declare
  missing_emails text[];
begin
  select array_agg(required.email order by required.email)
    into missing_emails
  from (values
    ('customer.talia@livingdawn.test'),
    ('customer.morgan@livingdawn.test'),
    ('customer.priya@livingdawn.test'),
    ('coach.maya@livingdawn.test'),
    ('coach.jordan@livingdawn.test'),
    ('admin.alex@livingdawn.test')
  ) as required(email)
  where not exists (
    select 1
    from auth.users as auth_user
    where lower(auth_user.email) = required.email
  );

  if coalesce(cardinality(missing_emails), 0) > 0 then
    raise exception
      'Create these development Auth users first, then rerun this script: %',
      array_to_string(missing_emails, ', ');
  end if;
end;
$$;

-- The signup trigger normally creates these profiles. Upsert them as well so
-- the script repairs a missing profile and gives each account a display name.
insert into public.profiles (id, full_name)
select auth_user.id, seed.full_name
from (values
  ('customer.talia@livingdawn.test', 'Talia Brooks'),
  ('customer.morgan@livingdawn.test', 'Morgan Ellis'),
  ('customer.priya@livingdawn.test', 'Priya Shah'),
  ('coach.maya@livingdawn.test', 'Maya Chen'),
  ('coach.jordan@livingdawn.test', 'Jordan Reyes'),
  ('admin.alex@livingdawn.test', 'Alex Rivera')
) as seed(email, full_name)
join auth.users as auth_user on lower(auth_user.email) = seed.email
on conflict (id) do update
set full_name = excluded.full_name;

-- Role membership is assigned only by this trusted SQL script, never by the UI.
insert into public.coaches (profile_id, bio, credentials, specialties, is_active)
select auth_user.id, seed.bio, seed.credentials, seed.specialties, true
from (values
  (
    'coach.maya@livingdawn.test',
    'Maya helps clients build sustainable routines around movement, rest, and everyday energy.',
    'NBC-HWC, RYT-200',
    array['habit coaching', 'gentle yoga', 'stress management']::text[]
  ),
  (
    'coach.jordan@livingdawn.test',
    'Jordan creates welcoming movement sessions for people returning to activity at their own pace.',
    'RYT-500, CPT',
    array['mobility', 'mindful movement', 'strength basics']::text[]
  )
) as seed(email, bio, credentials, specialties)
join auth.users as auth_user on lower(auth_user.email) = seed.email
on conflict (profile_id) do update
set bio = excluded.bio,
    credentials = excluded.credentials,
    specialties = excluded.specialties,
    is_active = true;

insert into public.admin_users (profile_id)
select auth_user.id
from auth.users as auth_user
where lower(auth_user.email) = 'admin.alex@livingdawn.test'
on conflict (profile_id) do nothing;

-- Four services include a private draft to exercise public visibility rules.
insert into public.services (
  id, coach_id, name, short_description, service_type, base_price_cents,
  currency, duration_minutes, is_published, is_active
)
select seed.id, coach.id, seed.name, seed.short_description, seed.service_type,
       seed.base_price_cents, 'USD', seed.duration_minutes,
       seed.is_published, seed.is_active
from (values
  (
    '10000000-0000-4000-8000-000000000001'::uuid,
    'coach.maya@livingdawn.test',
    'Slow Flow Yoga',
    'A gentle, all-levels class with breathwork and unhurried movement.',
    'group_class', 1800, 60, true, true
  ),
  (
    '10000000-0000-4000-8000-000000000002'::uuid,
    'coach.maya@livingdawn.test',
    'Health Coaching Consultation',
    'A one-to-one session to clarify goals and choose practical next steps.',
    'appointment', 6500, 60, true, true
  ),
  (
    '10000000-0000-4000-8000-000000000003'::uuid,
    'coach.jordan@livingdawn.test',
    'Mindful Movement Workshop',
    'A small-group workshop focused on mobility, balance, and body awareness.',
    'group_class', 3200, 120, true, true
  ),
  (
    '10000000-0000-4000-8000-000000000004'::uuid,
    'coach.jordan@livingdawn.test',
    'Restorative Breathwork',
    'A draft service for testing coach-only visibility and publishing.',
    'appointment', 2500, 30, false, true
  )
) as seed(
  id, coach_email, name, short_description, service_type, base_price_cents,
  duration_minutes, is_published, is_active
)
join auth.users as coach on lower(coach.email) = seed.coach_email
on conflict (id) do update
set coach_id = excluded.coach_id,
    name = excluded.name,
    short_description = excluded.short_description,
    service_type = excluded.service_type,
    base_price_cents = excluded.base_price_cents,
    currency = excluded.currency,
    duration_minutes = excluded.duration_minutes,
    is_published = excluded.is_published,
    is_active = excluded.is_active;

insert into public.coach_weekly_availability (
  id, coach_id, day_of_week, start_local_time, end_local_time,
  time_zone, effective_from, effective_until, is_active
)
select seed.id, coach.id, seed.day_of_week, seed.start_local_time,
       seed.end_local_time, 'America/Denver', current_date, null, true
from (values
  ('80000000-0000-4000-8000-000000000001'::uuid, 'coach.maya@livingdawn.test', 1::smallint, time '08:00', time '12:00'),
  ('80000000-0000-4000-8000-000000000002'::uuid, 'coach.maya@livingdawn.test', 3::smallint, time '13:00', time '17:00'),
  ('80000000-0000-4000-8000-000000000003'::uuid, 'coach.jordan@livingdawn.test', 2::smallint, time '09:00', time '13:00'),
  ('80000000-0000-4000-8000-000000000004'::uuid, 'coach.jordan@livingdawn.test', 5::smallint, time '10:00', time '15:00')
) as seed(id, coach_email, day_of_week, start_local_time, end_local_time)
join auth.users as coach on lower(coach.email) = seed.coach_email
on conflict (id) do update
set coach_id = excluded.coach_id,
    day_of_week = excluded.day_of_week,
    start_local_time = excluded.start_local_time,
    end_local_time = excluded.end_local_time,
    time_zone = excluded.time_zone,
    effective_from = excluded.effective_from,
    effective_until = excluded.effective_until,
    is_active = excluded.is_active;

insert into public.coach_availability_overrides (
  id, coach_id, local_date, override_type, start_local_time, end_local_time
)
select seed.id, coach.id, current_date + seed.days_from_today,
       seed.override_type, seed.start_local_time, seed.end_local_time
from (values
  ('90000000-0000-4000-8000-000000000001'::uuid, 'coach.maya@livingdawn.test', 30, 'day_off', null::time, null::time),
  ('90000000-0000-4000-8000-000000000002'::uuid, 'coach.jordan@livingdawn.test', 24, 'replace_day', time '09:00', time '13:00')
) as seed(id, coach_email, days_from_today, override_type, start_local_time, end_local_time)
join auth.users as coach on lower(coach.email) = seed.coach_email
on conflict (id) do update
set coach_id = excluded.coach_id,
    local_date = excluded.local_date,
    override_type = excluded.override_type,
    start_local_time = excluded.start_local_time,
    end_local_time = excluded.end_local_time;

-- Seed open sessions into a free slot for each coach. This keeps the seed
-- rerunnable after Coach Studio tests or manual development scheduling.
do $$
declare
  seed record;
  session_coach_id uuid;
  session_duration integer;
  selected_start timestamptz;
begin
  for seed in
    select * from (values
      ('20000000-0000-4000-8000-000000000001'::uuid, '10000000-0000-4000-8000-000000000001'::uuid, 7, 'The Sunroom', 12, null::integer, 'open'::text),
      ('20000000-0000-4000-8000-000000000002'::uuid, '10000000-0000-4000-8000-000000000001'::uuid, 14, 'The Sunroom', 12, null::integer, 'open'::text),
      ('20000000-0000-4000-8000-000000000003'::uuid, '10000000-0000-4000-8000-000000000002'::uuid, 9, 'Online', 1, 6000, 'open'::text),
      ('20000000-0000-4000-8000-000000000004'::uuid, '10000000-0000-4000-8000-000000000003'::uuid, 12, 'Community Studio', 16, null::integer, 'open'::text),
      ('20000000-0000-4000-8000-000000000005'::uuid, '10000000-0000-4000-8000-000000000001'::uuid, 21, 'The Sunroom', 12, null::integer, 'cancelled'::text),
      ('20000000-0000-4000-8000-000000000006'::uuid, '10000000-0000-4000-8000-000000000004'::uuid, 16, 'Online', 1, null::integer, 'open'::text),
      -- Capacity-one fixture with an expired hold for availability and booking tests.
      ('20000000-0000-4000-8000-000000000007'::uuid, '10000000-0000-4000-8000-000000000001'::uuid, 18, 'The Sunroom', 1, null::integer, 'open'::text)
    ) as fixtures(id, service_id, preferred_day, location, capacity, price_override_cents, status)
  loop
    select service.coach_id, service.duration_minutes
      into session_coach_id, session_duration
    from public.services as service
    where service.id = seed.service_id;

    if not found then
      raise exception 'Development seed service % is missing.', seed.service_id;
    end if;

    if seed.status = 'cancelled' then
      selected_start := date_trunc('day', now()) + make_interval(days => seed.preferred_day, hours => 12);
    else
      select candidate.starts_at
        into selected_start
      from generate_series(seed.preferred_day, seed.preferred_day + 45) as day_offset(value)
      cross join generate_series(8, 19) as hour_offset(value)
      cross join lateral (
        select date_trunc('day', now()) + make_interval(days => day_offset.value, hours => hour_offset.value) as starts_at
      ) as candidate
      where candidate.starts_at > now()
        and not exists (
          select 1
          from public.sessions as existing
          join public.services as existing_service on existing_service.id = existing.service_id
          where existing_service.coach_id = session_coach_id
            and existing.status = 'open'
            and existing.id <> seed.id
            and existing.starts_at < candidate.starts_at + make_interval(mins => session_duration)
            and existing.ends_at > candidate.starts_at
        )
      order by day_offset.value, hour_offset.value
      limit 1;
    end if;

    if selected_start is null then
      raise exception 'Could not find a free development session time for coach %.', session_coach_id;
    end if;

    insert into public.sessions (
      id, service_id, starts_at, ends_at, location, capacity,
      price_override_cents, status
    ) values (
      seed.id, seed.service_id, selected_start,
      selected_start + make_interval(mins => session_duration), seed.location,
      seed.capacity, seed.price_override_cents, seed.status
    )
    on conflict (id) do update
    set service_id = excluded.service_id,
        starts_at = excluded.starts_at,
        ends_at = excluded.ends_at,
        location = excluded.location,
        capacity = excluded.capacity,
        price_override_cents = excluded.price_override_cents,
        status = excluded.status;
  end loop;
end;
$$;

insert into public.coupons (id, code, discount_type, discount_value, expires_at, status)
values (
  '60000000-0000-4000-8000-000000000001',
  'WELCOME10', 'percentage', 10, now() + interval '1 year', 'active'
)
on conflict (id) do update
set code = excluded.code,
    discount_type = excluded.discount_type,
    discount_value = excluded.discount_value,
    expires_at = excluded.expires_at,
    status = excluded.status;

-- Sample bookings are fictional records; no booking or payment provider is called.
insert into public.bookings (
  id, session_id, customer_id, extra_attendees, status, hold_expires_at,
  subtotal_cents, discount_cents, total_cents, currency
)
select seed.id, seed.session_id, customer.id, seed.extra_attendees, seed.status,
       seed.hold_expires_at, seed.subtotal_cents, seed.discount_cents,
       seed.total_cents, 'USD'
from (values
  ('30000000-0000-4000-8000-000000000001'::uuid, '20000000-0000-4000-8000-000000000001'::uuid, 'customer.talia@livingdawn.test', 0, 'confirmed', null::timestamptz, 1800, 0, 1800),
  ('30000000-0000-4000-8000-000000000002'::uuid, '20000000-0000-4000-8000-000000000003'::uuid, 'customer.morgan@livingdawn.test', 0, 'confirmed', null::timestamptz, 6000, 0, 6000),
  ('30000000-0000-4000-8000-000000000003'::uuid, '20000000-0000-4000-8000-000000000004'::uuid, 'customer.priya@livingdawn.test', 0, 'confirmed', null::timestamptz, 3200, 320, 2880),
  ('30000000-0000-4000-8000-000000000004'::uuid, '20000000-0000-4000-8000-000000000007'::uuid, 'customer.morgan@livingdawn.test', 0, 'pending_payment', now() - interval '1 minute', 1800, 0, 1800)
) as seed(id, session_id, customer_email, extra_attendees, status, hold_expires_at, subtotal_cents, discount_cents, total_cents)
join auth.users as customer on lower(customer.email) = seed.customer_email
on conflict (id) do update
set session_id = excluded.session_id,
    customer_id = excluded.customer_id,
    extra_attendees = excluded.extra_attendees,
    status = excluded.status,
    hold_expires_at = excluded.hold_expires_at,
    subtotal_cents = excluded.subtotal_cents,
    discount_cents = excluded.discount_cents,
    total_cents = excluded.total_cents,
    currency = excluded.currency;

insert into public.payments (id, booking_id, method, status, amount_cents, currency, provider_payment_id)
values
  ('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'cash', 'paid', 1800, 'USD', null),
  ('40000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', 'stripe_card', 'partially_refunded', 6000, 'USD', null),
  ('40000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000003', 'venmo', 'paid', 2880, 'USD', null),
  ('40000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000004', 'stripe_card', 'expired', 1800, 'USD', null)
on conflict (id) do update
set booking_id = excluded.booking_id,
    method = excluded.method,
    status = excluded.status,
    amount_cents = excluded.amount_cents,
    currency = excluded.currency,
    provider_payment_id = excluded.provider_payment_id;

insert into public.refunds (id, payment_id, amount_cents, status, provider_refund_id, processed_at)
values (
  '50000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000002',
  1500, 'processed', null, now() - interval '1 day'
)
on conflict (id) do update
set payment_id = excluded.payment_id,
    amount_cents = excluded.amount_cents,
    status = excluded.status,
    provider_refund_id = excluded.provider_refund_id,
    processed_at = excluded.processed_at;

insert into public.coupon_redemptions (id, coupon_id, booking_id, customer_id, discount_cents, status)
select '70000000-0000-4000-8000-000000000001', coupon.id, booking.id,
       customer.id, 320, 'used'
from public.coupons as coupon
join public.bookings as booking on booking.id = '30000000-0000-4000-8000-000000000003'
join auth.users as customer on customer.id = booking.customer_id
where coupon.code = 'WELCOME10'
on conflict (id) do update
set coupon_id = excluded.coupon_id,
    booking_id = excluded.booking_id,
    customer_id = excluded.customer_id,
    discount_cents = excluded.discount_cents,
    status = excluded.status;

insert into public.newsletter_subscribers (email, status, subscribed_at, unsubscribed_at, signup_source)
values
  ('talia.brooks@livingdawn.test', 'subscribed', now() - interval '10 days', null, 'development seed'),
  ('morgan.ellis@livingdawn.test', 'unsubscribed', now() - interval '30 days', now() - interval '5 days', 'development seed')
on conflict (email) do update
set status = excluded.status,
    subscribed_at = excluded.subscribed_at,
    unsubscribed_at = excluded.unsubscribed_at,
    signup_source = excluded.signup_source;

insert into public.podcast_episodes (id, title, description, audio_url, published_at, duration_seconds)
values
  ('a0000000-0000-4000-8000-000000000001', 'Small Steps, Real Change', 'A conversation about choosing habits that fit real life.', 'https://media.example.test/living-dawn/small-steps.mp3', now() - interval '14 days', 1320),
  ('a0000000-0000-4000-8000-000000000002', 'Rest Without Guilt', 'Practical ways to make recovery part of a sustainable routine.', 'https://media.example.test/living-dawn/rest-without-guilt.mp3', now() - interval '3 days', 1680)
on conflict (id) do update
set title = excluded.title,
    description = excluded.description,
    audio_url = excluded.audio_url,
    published_at = excluded.published_at,
    duration_seconds = excluded.duration_seconds;

insert into public.content_chunks (
  source_type, source_id, source_url, chunk_index, paragraph_number,
  start_seconds, end_seconds, content
)
values
  ('service', '10000000-0000-4000-8000-000000000001', 'https://livingdawn.example/services/slow-flow-yoga', 0, null, null, null,
   'Slow Flow Yoga is a gentle all-levels class combining breathwork and unhurried movement.'),
  ('blog', 'dev-article-001', 'https://livingdawn.example/blog/building-small-habits', 0, 1, null, null,
   'Small habits are easier to maintain when they fit into routines that already exist.'),
  ('podcast', 'a0000000-0000-4000-8000-000000000001', 'https://livingdawn.example/podcasts/small-steps-real-change', 0, null, 45, 110,
   'The hosts discuss how steady, realistic changes can support long-term wellbeing.')
on conflict (source_type, source_id, chunk_index) do update
set source_url = excluded.source_url,
    paragraph_number = excluded.paragraph_number,
    start_seconds = excluded.start_seconds,
    end_seconds = excluded.end_seconds,
    content = excluded.content,
    indexed_at = now();

commit;
