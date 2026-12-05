-- Store public portrait URLs on coach records and expose them through the
-- intentionally limited public coach view.
alter table public.coaches
  add column if not exists profile_image_url text;

comment on column public.coaches.profile_image_url is
  'Public URL for the coach profile portrait, usually from the coach-portraits Supabase Storage bucket.';

insert into storage.buckets (id, name, public)
values ('coach-portraits', 'coach-portraits', true)
on conflict (id) do update set public = true;

create or replace view public.public_coaches as
select c.profile_id, p.full_name, c.bio, c.credentials, c.specialties, c.profile_image_url
from public.coaches as c
join public.profiles as p on p.id = c.profile_id
where c.is_active;

grant select on public.public_coaches to anon, authenticated;
