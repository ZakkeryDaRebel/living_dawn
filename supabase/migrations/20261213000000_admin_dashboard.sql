-- Admin-only reporting and coach-role management. The audit table contains
-- aggregate event types and timestamps only; it stores no user identifiers.
create table if not exists public.account_lifecycle_events (
  id bigint generated always as identity primary key,
  event_type text not null check (event_type in ('registration', 'deletion')),
  occurred_at timestamptz not null default now()
);

alter table public.account_lifecycle_events enable row level security;
revoke all on public.account_lifecycle_events from anon, authenticated;

-- Seed the registration trend from existing profiles. Deletions are counted
-- from the trigger going forward because deleted accounts leave no profile row.
insert into public.account_lifecycle_events(event_type, occurred_at)
select 'registration', created_at from public.profiles
where not exists (select 1 from public.account_lifecycle_events);

create or replace function public.log_account_registration()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.account_lifecycle_events(event_type) values ('registration');
  return new;
end;
$$;

create or replace function public.log_account_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.account_lifecycle_events(event_type) values ('deletion');
  return old;
end;
$$;

drop trigger if exists auth_user_registration_audit on auth.users;
create trigger auth_user_registration_audit
after insert on auth.users
for each row execute function public.log_account_registration();

drop trigger if exists auth_user_deletion_audit on auth.users;
create trigger auth_user_deletion_audit
before delete on auth.users
for each row execute function public.log_account_deletion();

create or replace function public.get_admin_dashboard_metrics()
returns table (
  registered_customers bigint,
  registrations_7d bigint,
  deletions_7d bigint,
  registrations_month bigint,
  deletions_month bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  return query
  select
    (select count(*) from public.profiles p
      where not exists (select 1 from public.admin_users a where a.profile_id = p.id)
        and not exists (select 1 from public.coaches c where c.profile_id = p.id))::bigint,
    count(*) filter (where e.event_type = 'registration' and e.occurred_at >= now() - interval '7 days')::bigint,
    count(*) filter (where e.event_type = 'deletion' and e.occurred_at >= now() - interval '7 days')::bigint,
    count(*) filter (where e.event_type = 'registration' and e.occurred_at >= date_trunc('month', now()))::bigint,
    count(*) filter (where e.event_type = 'deletion' and e.occurred_at >= date_trunc('month', now()))::bigint
  from public.account_lifecycle_events e;
end;
$$;

create or replace function public.get_admin_monthly_revenue()
returns table (revenue_month date, currency text, revenue_cents bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  return query
  select date_trunc('month', p.created_at)::date, p.currency,
    sum(p.amount_cents - coalesce(refunds.refunded_cents, 0))::bigint
  from public.payments p
  left join lateral (
    select sum(r.amount_cents) as refunded_cents
    from public.refunds r
    where r.payment_id = p.id and r.status = 'processed'
  ) refunds on true
  where p.status in ('paid', 'partially_refunded', 'refunded')
    and p.created_at >= date_trunc('month', now()) - interval '11 months'
  group by date_trunc('month', p.created_at)::date, p.currency
  order by 1 desc, 2;
end;
$$;

create or replace function public.get_admin_pending_payments()
returns table (
  payment_id uuid,
  status text,
  method text,
  amount_cents integer,
  currency text,
  created_at timestamptz,
  service_name text,
  session_starts_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  return query
  select p.id, p.status, p.method, p.amount_cents, p.currency, p.created_at,
    svc.name, s.starts_at
  from public.payments p
  join public.bookings b on b.id = p.booking_id
  join public.sessions s on s.id = b.session_id
  join public.services svc on svc.id = s.service_id
  where p.status in ('pending', 'processing')
  order by p.created_at desc
  limit 100;
end;
$$;

create or replace function public.get_admin_user_roles()
returns table (user_id uuid, full_name text, role text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  return query
  select p.id, p.full_name,
    case when exists (select 1 from public.admin_users a where a.profile_id = p.id) then 'Admin'
         when exists (select 1 from public.coaches c where c.profile_id = p.id and c.is_active) then 'Coach'
         when exists (select 1 from public.coaches c where c.profile_id = p.id) then 'Coach (inactive)'
         else 'Customer' end::text
  from public.profiles p
  order by p.full_name;
end;
$$;

create or replace function public.get_admin_coach_profile(requested_user_id uuid)
returns table (
  user_id uuid,
  full_name text,
  bio text,
  credentials text,
  specialties text[],
  profile_image_url text,
  is_active boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;

  return query
  select p.id, p.full_name, c.bio, c.credentials, c.specialties, c.profile_image_url, c.is_active
  from public.coaches c join public.profiles p on p.id = c.profile_id
  where c.profile_id = requested_user_id;
end;
$$;

create or replace function public.admin_update_coach_profile(
  requested_user_id uuid,
  requested_full_name text,
  requested_bio text,
  requested_credentials text,
  requested_specialties text[],
  requested_profile_image_url text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;
  if requested_full_name is null or length(trim(requested_full_name)) = 0 then
    raise exception 'Coach name is required.' using errcode = '23514';
  end if;
  if not exists (select 1 from public.coaches where profile_id = requested_user_id) then
    raise exception 'Coach profile not found.' using errcode = 'P0002';
  end if;

  update public.profiles set full_name = trim(requested_full_name), updated_at = now()
    where id = requested_user_id;
  update public.coaches set
    bio = nullif(trim(requested_bio), ''),
    credentials = nullif(trim(requested_credentials), ''),
    specialties = coalesce(requested_specialties, '{}'),
    profile_image_url = nullif(trim(requested_profile_image_url), ''),
    updated_at = now()
  where profile_id = requested_user_id;
end;
$$;

create or replace function public.admin_set_coach_role(
  requested_user_id uuid,
  requested_active boolean,
  requested_service_action text default 'keep',
  requested_transfer_to uuid default null
)
returns table (deleted_services integer, preserved_services integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  service_row record;
  deleted_count integer := 0;
  preserved_count integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = requested_user_id) then
    raise exception 'User not found.' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.admin_users where profile_id = requested_user_id) then
    raise exception 'Administrator coach roles cannot be changed here.' using errcode = '42501';
  end if;

  if requested_active then
    insert into public.coaches(profile_id, is_active)
      values (requested_user_id, true)
      on conflict (profile_id) do update set is_active = true, updated_at = now();
    return query select 0, 0;
    return;
  end if;

  if requested_service_action not in ('keep', 'transfer', 'delete') then
    raise exception 'Choose what to do with the coach services.' using errcode = '23514';
  end if;
  if not exists (select 1 from public.coaches where profile_id = requested_user_id) then
    raise exception 'User does not have a coach role.' using errcode = 'P0002';
  end if;
  if requested_service_action = 'transfer' and (
    requested_transfer_to is null or requested_transfer_to = requested_user_id
    or not exists (select 1 from public.coaches where profile_id = requested_transfer_to and is_active)
  ) then
    raise exception 'Choose a different active coach to receive these services.' using errcode = '23514';
  end if;

  if requested_service_action = 'keep' then
    update public.services set is_active = false, updated_at = now()
      where coach_id = requested_user_id;
    get diagnostics preserved_count = row_count;
  elsif requested_service_action = 'transfer' then
    update public.services set coach_id = requested_transfer_to, updated_at = now()
      where coach_id = requested_user_id;
    get diagnostics preserved_count = row_count;
  else
    for service_row in select id from public.services where coach_id = requested_user_id loop
      if exists (
        select 1 from public.sessions s join public.bookings b on b.session_id = s.id
        where s.service_id = service_row.id
      ) then
        update public.services set is_active = false, is_published = false, updated_at = now()
          where id = service_row.id;
        update public.sessions set status = 'cancelled', updated_at = now()
          where service_id = service_row.id and starts_at > now() and status = 'open'
            and not exists (select 1 from public.bookings b where b.session_id = sessions.id and b.status in ('confirmed', 'pending_payment'));
        preserved_count := preserved_count + 1;
      else
        delete from storage.objects where bucket_id = 'service-images' and name like service_row.id::text || '/%';
        delete from public.sessions where service_id = service_row.id;
        delete from public.services where id = service_row.id;
        deleted_count := deleted_count + 1;
      end if;
    end loop;
  end if;

  update public.coaches set is_active = false, updated_at = now()
    where profile_id = requested_user_id;
  return query select deleted_count, preserved_count;
end;
$$;

revoke all on function public.log_account_registration() from public, anon, authenticated;
revoke all on function public.log_account_deletion() from public, anon, authenticated;
revoke all on function public.get_admin_dashboard_metrics() from public, anon;
revoke all on function public.get_admin_monthly_revenue() from public, anon;
revoke all on function public.get_admin_pending_payments() from public, anon;
revoke all on function public.get_admin_user_roles() from public, anon;
revoke all on function public.get_admin_coach_profile(uuid) from public, anon;
revoke all on function public.admin_update_coach_profile(uuid, text, text, text, text[], text) from public, anon;
revoke all on function public.admin_set_coach_role(uuid, boolean, text, uuid) from public, anon;
grant execute on function public.get_admin_dashboard_metrics() to authenticated;
grant execute on function public.get_admin_monthly_revenue() to authenticated;
grant execute on function public.get_admin_pending_payments() to authenticated;
grant execute on function public.get_admin_user_roles() to authenticated;
grant execute on function public.get_admin_coach_profile(uuid) to authenticated;
grant execute on function public.admin_update_coach_profile(uuid, text, text, text, text[], text) to authenticated;
grant execute on function public.admin_set_coach_role(uuid, boolean, text, uuid) to authenticated;

-- Administrators may manage services, but attendee names and opted-in contact
-- details remain available only to the assigned active coach.
create or replace function public.get_managed_session_bookings(requested_coach_id uuid)
returns table (
  session_id uuid,
  service_name text,
  starts_at timestamptz,
  ends_at timestamptz,
  location text,
  booking_count integer,
  booking_id uuid,
  customer_name text,
  contact_email text,
  contact_phone text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if requested_coach_id is null or not exists (
    select 1 from public.coaches c
    where c.profile_id = requested_coach_id
      and c.profile_id = (select auth.uid())
      and c.is_active
  ) then
    raise exception 'Only the assigned active coach can view attendee details.' using errcode = '42501';
  end if;

  return query
  with eligible_sessions as (
    select s.id as eligible_session_id,
      svc.name as eligible_service_name,
      s.starts_at as eligible_starts_at,
      s.ends_at as eligible_ends_at,
      s.location as eligible_location,
      count(b.id)::integer as eligible_booking_count
    from public.sessions s
    join public.services svc on svc.id = s.service_id
    join public.bookings b on b.session_id = s.id and b.status <> 'cancelled'
    where svc.coach_id = requested_coach_id
      and svc.is_active
      and svc.is_published
      and s.status = 'open'
      and s.starts_at > now()
    group by s.id, svc.name, s.starts_at, s.ends_at, s.location
    having count(b.id) > 1
  )
  select eligible.eligible_session_id,
    eligible.eligible_service_name,
    eligible.eligible_starts_at,
    eligible.eligible_ends_at,
    eligible.eligible_location,
    eligible.eligible_booking_count,
    b.id,
    coalesce(p.full_name, 'Former member'),
    case when b.notification_channel = 'email' then u.email::text else null::text end,
    case when b.notification_channel = 'sms' then p.phone else null end
  from eligible_sessions eligible
  join public.bookings b on b.session_id = eligible.eligible_session_id and b.status <> 'cancelled'
  left join public.profiles p on p.id = b.customer_id
  left join auth.users u on u.id = b.customer_id
  order by eligible.eligible_starts_at, p.full_name nulls last, b.created_at;
end;
$$;

revoke all on function public.get_managed_session_bookings(uuid) from public, anon;
grant execute on function public.get_managed_session_bookings(uuid) to authenticated;
