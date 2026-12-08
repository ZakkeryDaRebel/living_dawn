create table if not exists public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(trim(title)) between 1 and 180),
  excerpt text,
  body_markdown text not null check (length(trim(body_markdown)) > 0),
  cover_image_url text,
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  embedding_status text not null default 'pending' check (embedding_status in ('pending', 'processing', 'ready', 'failed')),
  embedding_error text,
  embeddings_updated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint blog_posts_published_at_check check (status <> 'published' or published_at is not null),
  constraint blog_posts_cover_image_url_check check (cover_image_url is null or cover_image_url ~ '^https://')
);

create index if not exists blog_posts_published_recent_idx
  on public.blog_posts(published_at desc) where status = 'published';

drop trigger if exists blog_posts_set_updated_at on public.blog_posts;
create trigger blog_posts_set_updated_at before update on public.blog_posts
for each row execute function public.set_updated_at();

alter table public.blog_posts enable row level security;
revoke all on public.blog_posts from anon, authenticated;
grant select (id, slug, title, excerpt, body_markdown, cover_image_url, status, published_at, created_at, updated_at)
  on public.blog_posts to anon;
grant select (id, slug, title, excerpt, body_markdown, cover_image_url, status, published_at, embedding_status, created_at, updated_at)
  on public.blog_posts to authenticated;

drop policy if exists "Published blog posts are public" on public.blog_posts;
create policy "Published blog posts are public" on public.blog_posts
for select to anon, authenticated
using (status = 'published' and published_at <= now());

drop policy if exists "Admins can read all blog posts" on public.blog_posts;
create policy "Admins can read all blog posts" on public.blog_posts
for select to authenticated using ((select public.is_admin()));

create or replace function public.admin_save_blog_post(
  requested_post_id uuid,
  requested_title text,
  requested_slug text,
  requested_excerpt text,
  requested_body_markdown text,
  requested_cover_image_url text,
  requested_status text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Admin access required.' using errcode = '42501';
  end if;
  if nullif(trim(requested_title), '') is null or length(trim(requested_title)) > 180 then
    raise exception 'Enter a title up to 180 characters.' using errcode = '23514';
  end if;
  if requested_slug is null or requested_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'Use a URL slug with lowercase letters, numbers, and single hyphens.' using errcode = '23514';
  end if;
  if nullif(trim(requested_body_markdown), '') is null then
    raise exception 'Add the blog post content before saving.' using errcode = '23514';
  end if;
  if requested_status not in ('draft', 'published') then
    raise exception 'Choose draft or published status.' using errcode = '23514';
  end if;
  if nullif(trim(requested_cover_image_url), '') is not null and trim(requested_cover_image_url) !~ '^https://' then
    raise exception 'Cover image URLs must use HTTPS.' using errcode = '23514';
  end if;

  if requested_post_id is null then
    insert into public.blog_posts (
      slug, title, excerpt, body_markdown, cover_image_url, status,
      published_at, created_by, embedding_status, embedding_error
    ) values (
      trim(requested_slug), trim(requested_title), nullif(trim(requested_excerpt), ''),
      trim(requested_body_markdown), nullif(trim(requested_cover_image_url), ''), requested_status,
      case when requested_status = 'published' then now() else null end,
      (select auth.uid()), 'pending', null
    ) returning id into saved_id;
  else
    update public.blog_posts set
      slug = trim(requested_slug),
      title = trim(requested_title),
      excerpt = nullif(trim(requested_excerpt), ''),
      body_markdown = trim(requested_body_markdown),
      cover_image_url = nullif(trim(requested_cover_image_url), ''),
      status = requested_status,
      published_at = case
        when requested_status = 'draft' then null
        else coalesce(published_at, now())
      end,
      embedding_status = 'pending',
      embedding_error = null
    where id = requested_post_id
    returning id into saved_id;
    if saved_id is null then
      raise exception 'Blog post not found.' using errcode = 'P0002';
    end if;
  end if;
  return saved_id;
end;
$$;

revoke all on function public.admin_save_blog_post(uuid, text, text, text, text, text, text) from public, anon;
grant execute on function public.admin_save_blog_post(uuid, text, text, text, text, text, text) to authenticated;

-- Blog chunks are public only when their source post is published. Other
-- existing source types keep their original published-content rules.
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
  or (source_type = 'podcast' and exists (
    select 1 from public.podcast_episodes ep
    where ep.id::text = source_id and ep.published_at is not null and ep.published_at <= now()
  ))
);
