-- Role membership is represented by coaches/admin_users rows; clients cannot write either table.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users as a
    where a.profile_id = (select auth.uid())
  );
$$;

create or replace function public.can_manage_coach(target_coach_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or exists (
    select 1 from public.coaches as c
    where c.profile_id = target_coach_id
      and c.profile_id = (select auth.uid())
      and c.is_active
  );
$$;

create or replace function public.can_manage_service(target_service_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or exists (
    select 1
    from public.services as svc
    join public.coaches as c on c.profile_id = svc.coach_id
    where svc.id = target_service_id
      and svc.coach_id = (select auth.uid())
      and c.is_active
  );
$$;

revoke all on function public.is_admin() from public;
revoke all on function public.can_manage_coach(uuid) from public;
revoke all on function public.can_manage_service(uuid) from public;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.can_manage_coach(uuid) to authenticated;
grant execute on function public.can_manage_service(uuid) to authenticated;

create or replace function public.list_managed_coaches()
returns table (
  profile_id uuid,
  full_name text,
  bio text,
  credentials text,
  specialties text[],
  is_active boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.profile_id, p.full_name, c.bio, c.credentials, c.specialties, c.is_active
  from public.coaches as c
  join public.profiles as p on p.id = c.profile_id
  where public.is_admin()
  order by p.full_name;
$$;

revoke all on function public.list_managed_coaches() from public;
grant execute on function public.list_managed_coaches() to authenticated;

create or replace function public.validate_managed_session()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  session_type text;
begin
  select svc.service_type into session_type
  from public.services as svc
  where svc.id = new.service_id;

  if session_type = 'appointment' and new.capacity <> 1 then
    raise exception 'Appointment sessions must have capacity 1' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists sessions_validate_managed_capacity on public.sessions;
create trigger sessions_validate_managed_capacity
before insert or update of service_id, capacity on public.sessions
for each row execute function public.validate_managed_session();

create or replace function public.prevent_capacity_below_reservations()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  reserved_seats integer;
begin
  if new.capacity < old.capacity then
    select coalesce(sum(1 + b.extra_attendees), 0)::integer into reserved_seats
    from public.bookings as b
    where b.session_id = old.id
      and b.status in ('pending_payment', 'confirmed')
      and (b.status <> 'pending_payment' or b.hold_expires_at is null or b.hold_expires_at > now());

    if reserved_seats > new.capacity then
      raise exception 'Capacity cannot be lower than seats already reserved' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists sessions_prevent_capacity_below_reservations on public.sessions;
create trigger sessions_prevent_capacity_below_reservations
before update of capacity on public.sessions
for each row execute function public.prevent_capacity_below_reservations();

drop policy if exists "Users can read their admin membership" on public.admin_users;
create policy "Users can read their admin membership" on public.admin_users
for select to authenticated using (profile_id = (select auth.uid()));

drop policy if exists "Admins can read all coaches" on public.coaches;
create policy "Admins can read all coaches" on public.coaches
for select to authenticated using ((select public.is_admin()));

drop policy if exists "Coaches and admins manage services" on public.services;
create policy "Coaches and admins manage services" on public.services
for all to authenticated
using ((select public.can_manage_coach(coach_id)))
with check ((select public.can_manage_coach(coach_id)));

drop policy if exists "Coaches and admins manage sessions" on public.sessions;
create policy "Coaches and admins manage sessions" on public.sessions
for all to authenticated
using ((select public.can_manage_service(service_id)))
with check ((select public.can_manage_service(service_id)));

drop policy if exists "Coaches and admins manage weekly availability" on public.coach_weekly_availability;
create policy "Coaches and admins manage weekly availability" on public.coach_weekly_availability
for all to authenticated
using ((select public.can_manage_coach(coach_id)))
with check ((select public.can_manage_coach(coach_id)));

drop policy if exists "Coaches and admins manage availability overrides" on public.coach_availability_overrides;
create policy "Coaches and admins manage availability overrides" on public.coach_availability_overrides
for all to authenticated
using ((select public.can_manage_coach(coach_id)))
with check ((select public.can_manage_coach(coach_id)));
