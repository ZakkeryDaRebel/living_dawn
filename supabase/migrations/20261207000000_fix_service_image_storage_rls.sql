-- Re-evaluate service image permissions directly from the service UUID that
-- prefixes each object path. This avoids depending on a separate services
-- SELECT policy when Storage evaluates its object policies.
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
