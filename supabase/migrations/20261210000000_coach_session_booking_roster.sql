-- Return only booking names to the manager, and expose contact fields only for
-- notification channels that the customer selected for that booking.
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
    case when b.notification_channel = 'email' then u.email::text else null::text end,
    case when b.notification_channel = 'sms' then p.phone else null end
  from eligible_sessions as eligible
  join public.bookings as b on b.session_id = eligible.eligible_session_id and b.status <> 'cancelled'
  left join public.profiles as p on p.id = b.customer_id
  left join auth.users as u on u.id = b.customer_id
  order by eligible.eligible_starts_at, p.full_name nulls last, b.created_at;
end;
$$;

revoke all on function public.get_managed_session_bookings(uuid) from public, anon;
grant execute on function public.get_managed_session_bookings(uuid) to authenticated;
