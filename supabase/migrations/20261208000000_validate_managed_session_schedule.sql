-- Enforce session scheduling rules in PostgreSQL as well as the Coach Studio form.
-- Locking the coach row serializes writes for that coach so concurrent session inserts
-- cannot both pass the overlap check.
create or replace function public.validate_managed_session_schedule()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  session_coach_id uuid;
  service_is_active boolean;
  is_new_session boolean := tg_op = 'INSERT';
begin
  select svc.coach_id, svc.is_active
    into session_coach_id, service_is_active
  from public.services as svc
  where svc.id = new.service_id
  for share;

  if not found then
    raise exception 'Choose an existing service for this session.' using errcode = '23503';
  end if;

  if new.capacity < 1 then
    raise exception 'Session capacity must be at least 1.' using errcode = '23514';
  end if;
  if new.ends_at <= new.starts_at then
    raise exception 'The session end time must be later than its start time.' using errcode = '23514';
  end if;

  if (is_new_session or new.service_id is distinct from old.service_id or new.status = 'open')
     and not service_is_active then
    raise exception 'Sessions can only be scheduled for active services.' using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.services as svc
    where svc.id = new.service_id
      and svc.service_type = 'appointment'
  ) and new.capacity <> 1 then
    raise exception 'Appointment sessions must have capacity 1.' using errcode = '23514';
  end if;

  if new.status = 'open' then
    if new.starts_at <= now() then
      raise exception 'Open sessions must be scheduled for a future date and time.' using errcode = '23514';
    end if;

    perform 1
    from public.coaches as c
    where c.profile_id = session_coach_id
    for update;

    if exists (
      select 1
      from public.sessions as existing
      join public.services as existing_service on existing_service.id = existing.service_id
      where existing_service.coach_id = session_coach_id
        and existing.status = 'open'
        and existing.id is distinct from new.id
        and existing.starts_at < new.ends_at
        and existing.ends_at > new.starts_at
    ) then
      raise exception 'This coach already has an open session scheduled during that time.' using errcode = '23P01';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists sessions_validate_managed_capacity on public.sessions;
drop trigger if exists sessions_validate_managed_schedule on public.sessions;
create trigger sessions_validate_managed_schedule
before insert or update of service_id, starts_at, ends_at, status, capacity
on public.sessions
for each row execute function public.validate_managed_session_schedule();
