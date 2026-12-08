-- Expose bookable appointment starts without exposing a coach's full weekly
-- schedule, and reserve an appointment atomically through the existing session
-- and booking rules.
create or replace function public.get_public_appointment_availability(
  requested_service_id uuid,
  requested_start_date date,
  requested_end_date date
)
returns table (
  local_date date,
  starts_at timestamptz,
  ends_at timestamptz,
  time_zone text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if requested_service_id is null or requested_start_date is null or requested_end_date is null
     or requested_end_date < requested_start_date
     or requested_end_date - requested_start_date > 62 then
    raise exception 'Choose a valid date range of up to 63 days.' using errcode = '22023';
  end if;

  return query
  with target_service as (
    select svc.id, svc.coach_id, svc.duration_minutes
    from public.services svc
    join public.coaches c on c.profile_id = svc.coach_id and c.is_active
    where svc.id = requested_service_id
      and svc.service_type = 'appointment'
      and svc.is_published
      and svc.is_active
  ), dates as (
    select generated_days.day_value::date as service_date
    from generate_series(requested_start_date::timestamp, requested_end_date::timestamp, interval '1 day') as generated_days(day_value)
  ), windows as (
    select target_service.coach_id,
      dates.service_date,
      weekly.time_zone,
      weekly.start_local_time,
      weekly.end_local_time
    from target_service
    cross join dates
    join public.coach_weekly_availability weekly
      on weekly.coach_id = target_service.coach_id
      and weekly.is_active
      and weekly.day_of_week = extract(dow from dates.service_date)::smallint
      and dates.service_date >= weekly.effective_from
      and (weekly.effective_until is null or dates.service_date <= weekly.effective_until)
    where not exists (
      select 1 from public.coach_availability_overrides off_day
      where off_day.coach_id = target_service.coach_id
        and off_day.local_date = dates.service_date
        and off_day.override_type in ('day_off', 'replace_day')
    )
    union all
    select target_service.coach_id,
      dates.service_date,
      coalesce((
        select weekly.time_zone
        from public.coach_weekly_availability weekly
        where weekly.coach_id = target_service.coach_id
          and weekly.is_active
          and weekly.day_of_week = extract(dow from dates.service_date)::smallint
          and dates.service_date >= weekly.effective_from
          and (weekly.effective_until is null or dates.service_date <= weekly.effective_until)
        order by weekly.effective_from desc
        limit 1
      ), 'America/Denver') as time_zone,
      override.start_local_time,
      override.end_local_time
    from target_service
    cross join dates
    join public.coach_availability_overrides override
      on override.coach_id = target_service.coach_id
      and override.local_date = dates.service_date
      and override.override_type in ('add_time', 'replace_day')
    where not exists (
      select 1 from public.coach_availability_overrides off_day
      where off_day.coach_id = target_service.coach_id
        and off_day.local_date = dates.service_date
        and off_day.override_type = 'day_off'
    )
  ), candidates as (
    select windows.service_date,
      windows.time_zone,
      (candidate.local_start at time zone windows.time_zone) as slot_start,
      ((candidate.local_start + make_interval(mins => target_service.duration_minutes)) at time zone windows.time_zone) as slot_end,
      candidate.local_start
    from windows
    join target_service on target_service.coach_id = windows.coach_id
    cross join lateral generate_series(
      windows.service_date + windows.start_local_time,
      windows.service_date + windows.end_local_time - make_interval(mins => target_service.duration_minutes),
      interval '15 minutes'
    ) candidate(local_start)
  )
  select distinct candidates.service_date, candidates.slot_start, candidates.slot_end, candidates.time_zone
  from candidates
  join target_service on true
  where candidates.slot_start > now()
    and not exists (
      select 1 from public.coach_availability_overrides removed
      where removed.coach_id = target_service.coach_id
        and removed.local_date = candidates.service_date
        and removed.override_type = 'remove_time'
        and candidates.local_start < candidates.service_date + removed.end_local_time
        and candidates.local_start + make_interval(mins => target_service.duration_minutes)
          > candidates.service_date + removed.start_local_time
    )
    and not exists (
      select 1
      from public.sessions occupied
      join public.services occupied_service on occupied_service.id = occupied.service_id
      where occupied_service.coach_id = target_service.coach_id
        and occupied.status = 'open'
        and occupied.starts_at < candidates.slot_end
        and occupied.ends_at > candidates.slot_start
    )
  order by candidates.service_date, candidates.slot_start;
end;
$$;

revoke all on function public.get_public_appointment_availability(uuid, date, date) from public;
grant execute on function public.get_public_appointment_availability(uuid, date, date) to anon, authenticated;

create or replace function public.reserve_appointment(
  requested_service_id uuid,
  requested_local_date date,
  requested_starts_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_coach_id uuid;
  selected_duration integer;
  appointment_session_id uuid;
  appointment_booking_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in before booking an appointment.' using errcode = '28000';
  end if;

  select svc.coach_id, svc.duration_minutes
    into selected_coach_id, selected_duration
  from public.services svc
  join public.coaches c on c.profile_id = svc.coach_id and c.is_active
  where svc.id = requested_service_id
    and svc.service_type = 'appointment'
    and svc.is_published
    and svc.is_active;
  if not found then
    raise exception 'This one-on-one service is no longer available.' using errcode = '23514';
  end if;

  -- Serialize appointment reservations with every other session insert for the coach.
  perform 1 from public.coaches c where c.profile_id = selected_coach_id for update;

  if not exists (
    select 1
    from public.get_public_appointment_availability(
      requested_service_id, requested_local_date, requested_local_date
    ) available
    where available.starts_at = requested_starts_at
  ) then
    raise exception 'That appointment time is no longer available. Choose another time.' using errcode = '23P01';
  end if;

  insert into public.sessions(service_id, starts_at, ends_at, location, capacity, status)
  values (
    requested_service_id,
    requested_starts_at,
    requested_starts_at + make_interval(mins => selected_duration),
    null,
    1,
    'open'
  ) returning id into appointment_session_id;

  select public.reserve_booking(appointment_session_id, 0, 'cash') into appointment_booking_id;
  return appointment_booking_id;
end;
$$;

revoke all on function public.reserve_appointment(uuid, date, timestamptz) from public, anon;
grant execute on function public.reserve_appointment(uuid, date, timestamptz) to authenticated;
