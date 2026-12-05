-- Expand service details for Coach Studio. Image files live in Storage; only
-- their object paths are stored on the service row.
alter table public.services
  add column if not exists category text not null default 'other',
  add column if not exists service_image_paths text[] not null default '{}';

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'services'
      and column_name = 'appointment_duration_minutes'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'services'
      and column_name = 'duration_minutes'
  ) then
    alter table public.services rename column appointment_duration_minutes to duration_minutes;
  end if;
end;
$$;

alter table public.services add column if not exists duration_minutes integer;

-- The legacy rule requires group-class durations to be null. Remove it before
-- filling the new general-purpose duration column for existing services.
alter table public.services drop constraint if exists services_appointment_duration_check;
alter table public.services drop constraint if exists services_duration_minutes_check;

update public.services set duration_minutes = 60 where duration_minutes is null;
alter table public.services alter column duration_minutes set not null;
alter table public.services alter column duration_minutes set default 60;

alter table public.services add constraint services_duration_minutes_check
  check (duration_minutes between 15 and 240 and duration_minutes % 15 = 0);

alter table public.services drop constraint if exists services_category_check;
alter table public.services add constraint services_category_check
  check (category in ('yoga_movement', 'health_coaching', 'workshops', 'nutrition_wellness', 'other'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('service-images', 'service-images', true, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = true,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Coaches and admins upload service images" on storage.objects;
create policy "Coaches and admins upload service images" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'service-images'
  and case
    when split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can_manage_service(split_part(name, '/', 1)::uuid)
    else false
  end
);

drop policy if exists "Coaches and admins read service image metadata" on storage.objects;
create policy "Coaches and admins read service image metadata" on storage.objects
for select to authenticated
using (
  bucket_id = 'service-images'
  and case
    when split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can_manage_service(split_part(name, '/', 1)::uuid)
    else false
  end
);

drop policy if exists "Coaches and admins delete service images" on storage.objects;
create policy "Coaches and admins delete service images" on storage.objects
for delete to authenticated
using (
  bucket_id = 'service-images'
  and case
    when split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can_manage_service(split_part(name, '/', 1)::uuid)
    else false
  end
);

comment on column public.services.service_image_paths is
  'Object paths in the public service-images bucket. The service row is authoritative for attached photos.';
