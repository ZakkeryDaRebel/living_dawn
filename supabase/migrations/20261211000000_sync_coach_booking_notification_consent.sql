-- Keep existing future bookings in sync when a customer changes notification consent.
create or replace function public.sync_booking_notification_consent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.booking_notifications_enabled then
    update public.bookings as b
    set notification_channel = 'email'
    from public.sessions as s
    where b.session_id = s.id
      and b.customer_id = new.id
      and b.status <> 'cancelled'
      and s.starts_at > now();
  else
    update public.bookings as b
    set notification_channel = 'none'
    from public.sessions as s
    where b.session_id = s.id
      and b.customer_id = new.id
      and b.status <> 'cancelled'
      and b.notification_channel = 'email'
      and s.starts_at > now();
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_sync_booking_notification_consent on public.profiles;
create trigger profiles_sync_booking_notification_consent
after update of booking_notifications_enabled on public.profiles
for each row execute function public.sync_booking_notification_consent();

-- Contact access follows the customer's current opt-in, including bookings made
-- before they enabled notifications. Opting out hides email again immediately.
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
  if requested_coach_id is null or not public.can_manage_coach(requested_coach_id) then
    raise exception 'You do not have permission to view these bookings.' using errcode = '42501';
  end if;

  return query
  with eligible_sessions as (
    select s.id as eligible_session_id,
      svc.name as eligible_service_name,
      s.starts_at as eligible_starts_at,
      s.ends_at as eligible_ends_at,
      s.location as eligible_location,
      count(b.id)::integer as eligible_booking_count
    from public.sessions as s
    join public.services as svc on svc.id = s.service_id
    join public.bookings as b on b.session_id = s.id and b.status <> 'cancelled'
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
    case when coalesce(p.booking_notifications_enabled, false) then u.email::text else null::text end,
    case when coalesce(p.booking_notifications_enabled, false) then p.phone else null end
  from eligible_sessions as eligible
  join public.bookings as b on b.session_id = eligible.eligible_session_id and b.status <> 'cancelled'
  left join public.profiles as p on p.id = b.customer_id
  left join auth.users as u on u.id = b.customer_id
  order by eligible.eligible_starts_at, p.full_name nulls last, b.created_at;
end;
$$;

revoke all on function public.get_managed_session_bookings(uuid) from public, anon;
grant execute on function public.get_managed_session_bookings(uuid) to authenticated;
