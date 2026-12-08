-- Show upcoming public sessions once they have one confirmed booking.
-- This includes appointments created by reserve_appointment, which are stored
-- as capacity-one open sessions and receive a confirmed booking through the
-- existing reserve_booking function.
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
    join public.bookings b on b.session_id = s.id and b.status = 'confirmed'
    where svc.coach_id = requested_coach_id
      and svc.is_active
      and svc.is_published
      and s.status = 'open'
      and s.starts_at > now()
    group by s.id, svc.name, s.starts_at, s.ends_at, s.location
    having count(b.id) >= 1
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
    case when coalesce(p.booking_notifications_enabled, false) then p.phone else null::text end
  from eligible_sessions eligible
  join public.bookings b on b.session_id = eligible.eligible_session_id and b.status = 'confirmed'
  left join public.profiles p on p.id = b.customer_id
  left join auth.users u on u.id = b.customer_id
  order by eligible.eligible_starts_at, p.full_name nulls last, b.created_at;
end;
$$;

revoke all on function public.get_managed_session_bookings(uuid) from public, anon;
grant execute on function public.get_managed_session_bookings(uuid) to authenticated;
