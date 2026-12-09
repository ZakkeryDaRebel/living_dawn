begin;

create table if not exists public.edge_action_rate_limits (
  action text not null check (action in ('blog_embedding')),
  subject_id uuid not null,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0),
  primary key (action, subject_id)
);

alter table public.edge_action_rate_limits enable row level security;
revoke all on public.edge_action_rate_limits from public, anon, authenticated;

create or replace function public.consume_edge_action_limit(
  requested_action text,
  requested_subject uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  maximum_requests integer;
  updated_count integer;
begin
  if requested_action <> 'blog_embedding' or requested_subject is null then
    raise exception 'Invalid rate limit request.' using errcode = '22023';
  end if;

  maximum_requests := 20;
  insert into public.edge_action_rate_limits as limits (
    action, subject_id, window_started_at, request_count
  ) values (
    requested_action, requested_subject, now(), 1
  ) on conflict (action, subject_id) do update set
    window_started_at = case
      when limits.window_started_at <= now() - interval '1 hour' then now()
      else limits.window_started_at
    end,
    request_count = case
      when limits.window_started_at <= now() - interval '1 hour' then 1
      else limits.request_count + 1
    end
  returning request_count into updated_count;

  return updated_count <= maximum_requests;
end;
$$;

revoke all on function public.consume_edge_action_limit(text, uuid) from public, anon, authenticated;
grant execute on function public.consume_edge_action_limit(text, uuid) to service_role;

commit;
