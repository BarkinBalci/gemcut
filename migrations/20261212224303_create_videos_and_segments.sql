-- create videos and segments
--
-- No grants or policies yet: with RLS on, the Data API can reach neither table.
-- The server routes connect as amplify_admin, the owner, which RLS doesn't filter.
-- With sign-in, a later migration adds an owner column, grants and policies.

create extension if not exists "vector" with schema extensions cascade;

create table public.videos (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null check (length(name) between 1 and 255),
  s3_key              text not null,
  content_type        text not null,
  size_bytes          bigint not null check (size_bytes > 0),
  duration_sec        numeric not null check (duration_sec > 0),
  status              text not null default 'uploading'
                      check (status in ('uploading', 'processing', 'ready', 'failed')),
  upload_id           text,
  nova_invocation_arn text,
  nova_output_prefix  text,
  -- When a request last asked Bedrock about the embedding job.
  checked_at          timestamptz,
  -- Claimed by the request collecting the job's results, so no two do it at once.
  collecting_at       timestamptz,
  error               text,
  created_at          timestamptz not null default now()
);

create index videos_created_at_idx on public.videos (created_at desc, id desc);
create index videos_processing_checked_idx on public.videos (checked_at)
  where status = 'processing';

alter table public.videos enable row level security;

create table public.video_segments (
  video_id      uuid not null references public.videos (id) on delete cascade,
  segment_index integer not null check (segment_index >= 0),
  start_sec     double precision not null check (start_sec >= 0),
  end_sec       double precision not null,
  embedding     extensions.vector(1024) not null,
  primary key (video_id, segment_index),
  check (end_sec >= start_sec)
);

-- No separate index on video_id: the primary key starts with it and serves the foreign key.

create index video_segments_embedding_idx on public.video_segments
  using hnsw (embedding extensions.vector_cosine_ops);

alter table public.video_segments enable row level security;
