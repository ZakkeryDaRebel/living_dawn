alter table public.profiles
  add column if not exists booking_notifications_enabled boolean not null default false,
  add column if not exists email_list_enabled boolean not null default false;

create or replace function public.update_my_account_settings(
  requested_full_name text,
  requested_phone text,
  requested_booking_notifications_enabled boolean,
  requested_email_list_enabled boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  account_email text;
begin
  if current_user_id is null then
    raise exception 'Sign in to update your account.' using errcode = '28000';
  end if;
  if nullif(trim(requested_full_name), '') is null then
    raise exception 'Enter your name.' using errcode = '23514';
  end if;

  update public.profiles
  set full_name = trim(requested_full_name),
      phone = nullif(trim(coalesce(requested_phone, '')), ''),
      booking_notifications_enabled = coalesce(requested_booking_notifications_enabled, false),
      email_list_enabled = coalesce(requested_email_list_enabled, false)
  where id = current_user_id;
  if not found then
    raise exception 'Your profile could not be found.' using errcode = 'P0002';
  end if;

  select lower(u.email) into account_email from auth.users as u where u.id = current_user_id;
  if account_email is null then
    raise exception 'Your account email could not be found.' using errcode = 'P0002';
  end if;

  if coalesce(requested_email_list_enabled, false) then
    insert into public.newsletter_subscribers as current_subscription (email, status, unsubscribed_at, signup_source)
    values (account_email, 'subscribed', null, 'account_preferences')
    on conflict (email) do update
      set status = 'subscribed',
          subscribed_at = case
            when current_subscription.status = 'unsubscribed' then now()
            else current_subscription.subscribed_at
          end,
          unsubscribed_at = null,
          signup_source = 'account_preferences';
  else
    update public.newsletter_subscribers
    set status = 'unsubscribed', unsubscribed_at = now()
    where email = account_email and status = 'subscribed';
  end if;
end;
$$;

revoke all on function public.update_my_account_settings(text, text, boolean, boolean) from public, anon;
grant execute on function public.update_my_account_settings(text, text, boolean, boolean) to authenticated;

-- Record the account's email notification choice on each new booking.
create or replace function public.apply_booking_notification_preference()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  wants_email boolean := false;
begin
  if new.customer_id is not null then
    select p.booking_notifications_enabled into wants_email
    from public.profiles as p where p.id = new.customer_id;
  end if;
  new.notification_channel := case when coalesce(wants_email, false) then 'email' else 'none' end;
  return new;
end;
$$;

drop trigger if exists bookings_apply_notification_preference on public.bookings;
create trigger bookings_apply_notification_preference
before insert on public.bookings
for each row execute function public.apply_booking_notification_preference();

create or replace function public.update_my_coach_profile_photo(requested_photo_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Sign in to update your coach profile photo.' using errcode = '28000';
  end if;
  update public.coaches
  set profile_image_url = nullif(trim(coalesce(requested_photo_url, '')), '')
  where profile_id = current_user_id;
  if not found then
    raise exception 'Only coaches can change a coach profile photo.' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.update_my_coach_profile_photo(text) from public, anon;
grant execute on function public.update_my_coach_profile_photo(text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('coach-portraits', 'coach-portraits', true, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = true,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Coaches upload own portrait" on storage.objects;
create policy "Coaches upload own portrait" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'coach-portraits'
  and split_part(name, '/', 1) = (select auth.uid())::text
  and exists (select 1 from public.coaches as c where c.profile_id = (select auth.uid()))
);

drop policy if exists "Coaches delete own portrait" on storage.objects;
create policy "Coaches delete own portrait" on storage.objects
for delete to authenticated
using (
  bucket_id = 'coach-portraits'
  and split_part(name, '/', 1) = (select auth.uid())::text
  and exists (select 1 from public.coaches as c where c.profile_id = (select auth.uid()))
);
