-- Expose an aggregate seat count for public sessions without exposing booking rows.
alter table public.sessions
  add column if not exists availability_updated_at timestamptz not null default now();

create or replace function public.get_public_session_availability()
returns table (session_id uuid, reserved_seats integer)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id,
    coalesce(sum(1 + b.extra_attendees) filter (
      where b.status in ('pending_payment', 'confirmed')
        and (b.status <> 'pending_payment' or b.hold_expires_at is null or b.hold_expires_at > now())
    ), 0)::integer
  from public.sessions as s
  join public.services as svc on svc.id = s.service_id
  left join public.bookings as b on b.session_id = s.id
  where s.status = 'open'
    and s.starts_at > now()
    and svc.is_published
    and svc.is_active
  group by s.id;
$$;

revoke all on function public.get_public_session_availability() from public;
grant execute on function public.get_public_session_availability() to anon, authenticated;

-- Booking changes touch only a timestamp on the corresponding public session row.
-- Realtime subscribers then reload the aggregate count through the safe RPC above.
create or replace function public.signal_session_availability_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.sessions set availability_updated_at = now() where id = old.session_id;
    return old;
  end if;

  update public.sessions set availability_updated_at = now() where id = new.session_id;
  if tg_op = 'UPDATE' and old.session_id is distinct from new.session_id then
    update public.sessions set availability_updated_at = now() where id = old.session_id;
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_signal_session_availability on public.bookings;
create trigger bookings_signal_session_availability
after insert or delete or update of session_id, extra_attendees, status, hold_expires_at
on public.bookings
for each row execute function public.signal_session_availability_change();

-- Supabase Realtime reads session updates subject to the existing public-session RLS policy.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'sessions'
     ) then
    execute 'alter publication supabase_realtime add table public.sessions';
  end if;
end;
$$;
