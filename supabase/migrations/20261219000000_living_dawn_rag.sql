begin;

alter table public.content_chunks
  add column if not exists source_title text;

update public.content_chunks chunks
set source_title = post.title,
    source_url = '/#blog/' || post.slug
from public.blog_posts post
where chunks.source_type = 'blog'
  and chunks.source_id = post.id::text
  and chunks.source_title is null;

update public.content_chunks chunks
set source_title = service.name,
    source_url = '/#offerings'
from public.services service
where chunks.source_type = 'service'
  and chunks.source_id = service.id::text
  and chunks.source_title is null;

update public.content_chunks chunks
set source_title = coalesce(chunks.source_title, service.name || ' · ' || to_char(session.starts_at at time zone 'UTC', 'Mon DD, YYYY HH24:MI') || ' UTC'),
    source_url = '/#services'
from public.sessions session
join public.services service on service.id = session.service_id
where chunks.source_type = 'session'
  and chunks.source_id = session.id::text
  and chunks.source_title is null;

update public.content_chunks chunks
set source_title = coalesce(chunks.source_title, episode.title),
    source_url = '/#podcasts'
from public.podcast_episodes episode
where chunks.source_type = 'podcast'
  and chunks.source_id = episode.id::text
  and chunks.source_title is null;

alter table public.content_chunks
  drop constraint if exists content_chunks_source_type_check;
alter table public.content_chunks
  add constraint content_chunks_source_type_check
  check (source_type in ('service', 'session', 'blog', 'podcast'));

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
    )
  order by chunks.embedding OPERATOR(extensions.<=>) query_embedding
  limit greatest(1, least(coalesce(requested_limit, 16), 32));
$$;

revoke all on function public.match_public_living_dawn_content(extensions.vector, integer) from public;
grant execute on function public.match_public_living_dawn_content(extensions.vector, integer) to anon, authenticated, service_role;

create table if not exists public.living_dawn_rag_rate_limits (
  fingerprint text primary key check (fingerprint ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0)
);
alter table public.living_dawn_rag_rate_limits enable row level security;
revoke all on public.living_dawn_rag_rate_limits from public, anon, authenticated;

create or replace function public.consume_living_dawn_rag_limit(requested_fingerprint text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_count integer;
begin
  if requested_fingerprint !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid request fingerprint.' using errcode = '22023';
  end if;

  insert into public.living_dawn_rag_rate_limits as limits (fingerprint, window_started_at, request_count)
  values (requested_fingerprint, now(), 1)
  on conflict (fingerprint) do update set
    window_started_at = case
      when limits.window_started_at <= now() - interval '1 hour' then now()
      else limits.window_started_at
    end,
    request_count = case
      when limits.window_started_at <= now() - interval '1 hour' then 1
      else limits.request_count + 1
    end
  returning request_count into updated_count;

  return updated_count <= 12;
end;
$$;

revoke all on function public.consume_living_dawn_rag_limit(text) from public, anon, authenticated;
grant execute on function public.consume_living_dawn_rag_limit(text) to service_role;

commit;
