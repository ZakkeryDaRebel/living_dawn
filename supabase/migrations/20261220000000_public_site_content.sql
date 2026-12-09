begin;

create table if not exists public.site_content (
  id uuid primary key default gen_random_uuid(),
  page_key text not null check (page_key in ('home', 'about')),
  content_key text not null,
  section_key text not null check (section_key in ('hero', 'calendar', 'quote', 'intro', 'company')),
  eyebrow text,
  accent_text text,
  title text not null check (length(trim(title)) > 0),
  body text not null check (length(trim(body)) > 0),
  sort_order integer not null default 0,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint site_content_page_key_unique unique (page_key, content_key)
);

create index if not exists site_content_published_page_order_idx
  on public.site_content(page_key, sort_order) where is_published;

drop trigger if exists site_content_set_updated_at on public.site_content;
create trigger site_content_set_updated_at before update on public.site_content
for each row execute function public.set_updated_at();

alter table public.site_content enable row level security;
drop policy if exists "Published site content is public" on public.site_content;
create policy "Published site content is public" on public.site_content
for select to anon, authenticated using (is_published);
drop policy if exists "Admins manage site content" on public.site_content;
create policy "Admins manage site content" on public.site_content
for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
grant select on public.site_content to anon, authenticated;
grant insert, update, delete on public.site_content to authenticated;

-- Seed only absent keys so edits made in Table Editor survive migration reruns.
insert into public.site_content (page_key, content_key, section_key, eyebrow, accent_text, title, body, sort_order)
values
  ('home', 'home-hero', 'hero', 'Make space for your next step', 'Wellness is personal,', 'not universal', 'Explore movement and health coaching, then try a small change that fits the life you want to live.', 10),
  ('home', 'home-calendar', 'calendar', 'Start where you are', null, 'Find a time that feels right.', 'Join a movement class or choose one-on-one coaching. Each is a chance to explore a small change at a pace that fits you.', 20),
  ('home', 'home-quote', 'quote', null, null, 'A small change can open the door to the bigger changes you want.', 'One personal experiment at a time.', 30),
  ('about', 'about-intro', 'intro', 'Our name, our approach', null, 'Wellness is personal, not universal.', 'Living Dawn is a health coaching and movement practice helping people find more joy through better health, behavior change, and personalized experimentation. We begin with what you have already lived and learned, then make room for new possibilities.', 10),
  ('about', 'about-new-dawn', 'company', null, null, 'A new dawn, carrying what you’ve learned', 'The name Living Dawn evokes a new dawn in your life. A fresh start can come at any age; each next chapter brings new possibilities, and you carry forward the experience you have already gained.', 20),
  ('about', 'about-wellness-personal', 'company', null, null, 'Wellness is personal, not universal', 'No single plan fits everyone. We work with your needs, strengths, circumstances, and your own definition of a joyful life.', 30),
  ('about', 'about-small-changes', 'company', null, null, 'Small changes can lead somewhere big', 'We help people build overall wellness through teaching, conversation, and small changes. A manageable step today can support the larger changes you want and the life you dream of living.', 40),
  ('about', 'about-guide', 'company', null, null, 'A guide for your own experiments', 'Our coaches draw on their experience, training, and research to offer support, accountability, ideas, knowledge, and a fresh perspective. Together, we create an action plan and explore behaviors that may be holding you back, then experiment and adjust in ways that feel useful to you.', 50),
  ('about', 'about-ways-to-grow', 'company', null, null, 'Ways to learn and grow', 'Current services include coach-led exercise and movement classes and one-on-one coaching that explores your needs more deeply. The podcast and journal offer more ways to learn. Our longer-term vision includes educational videos, a book, workshops, worksheets, and one day a studio with support for many aspects of wellness.', 60)
on conflict (page_key, content_key) do nothing;

alter table public.content_chunks
  drop constraint if exists content_chunks_source_type_check;
alter table public.content_chunks
  add constraint content_chunks_source_type_check
  check (source_type in ('service', 'session', 'blog', 'podcast', 'coach', 'site_page'));

drop policy if exists "Published content chunks are public" on public.content_chunks;
create policy "Published content chunks are public" on public.content_chunks
for select to anon, authenticated using (
  (source_type = 'blog' and exists (
    select 1 from public.blog_posts post
    where post.id::text = source_id and post.status = 'published' and post.published_at <= now()
  ))
  or (source_type = 'service' and exists (
    select 1 from public.services svc
    where svc.id::text = source_id and svc.is_published and svc.is_active
  ))
  or (source_type = 'session' and exists (
    select 1 from public.sessions sess
    join public.services svc on svc.id = sess.service_id
    where sess.id::text = source_id and sess.status = 'open'
      and sess.starts_at > now() and svc.is_published and svc.is_active
  ))
  or (source_type = 'podcast' and exists (
    select 1 from public.podcast_episodes ep
    where ep.id::text = source_id and ep.published_at is not null and ep.published_at <= now()
  ))
  or (source_type = 'coach' and exists (
    select 1 from public.public_coaches coach where coach.profile_id::text = source_id
  ))
  or (source_type = 'site_page' and exists (
    select 1 from public.site_content content where content.id::text = source_id and content.is_published
  ))
);

create or replace function public.match_public_living_dawn_content(
  query_embedding extensions.vector(1536),
  requested_limit integer default 16
)
returns table (
  source_type text,
  source_id text,
  source_title text,
  source_url text,
  content text,
  similarity double precision
)
language sql
stable
security definer
set search_path = ''
as $$
  select chunks.source_type,
    chunks.source_id,
    chunks.source_title,
    chunks.source_url,
    chunks.content,
    1 - (chunks.embedding OPERATOR(extensions.<=>) query_embedding) as similarity
  from public.content_chunks chunks
  where chunks.embedding is not null
    and (
      (chunks.source_type = 'blog' and exists (
        select 1 from public.blog_posts post
        where post.id::text = chunks.source_id and post.status = 'published' and post.published_at <= now()
      ))
      or (chunks.source_type = 'service' and exists (
        select 1 from public.services svc
        where svc.id::text = chunks.source_id and svc.is_published and svc.is_active
      ))
      or (chunks.source_type = 'session' and exists (
        select 1 from public.sessions sess
        join public.services svc on svc.id = sess.service_id
        where sess.id::text = chunks.source_id and sess.status = 'open'
          and sess.starts_at > now() and svc.is_published and svc.is_active
      ))
      or (chunks.source_type = 'podcast' and exists (
        select 1 from public.podcast_episodes ep
        where ep.id::text = chunks.source_id and ep.published_at is not null and ep.published_at <= now()
      ))
      or (chunks.source_type = 'coach' and exists (
        select 1 from public.public_coaches coach where coach.profile_id::text = chunks.source_id
      ))
      or (chunks.source_type = 'site_page' and exists (
        select 1 from public.site_content content where content.id::text = chunks.source_id and content.is_published
      ))
    )
  order by chunks.embedding OPERATOR(extensions.<=>) query_embedding
  limit greatest(1, least(coalesce(requested_limit, 16), 32));
$$;

revoke all on function public.match_public_living_dawn_content(extensions.vector, integer) from public;
grant execute on function public.match_public_living_dawn_content(extensions.vector, integer) to anon, authenticated, service_role;

commit;
