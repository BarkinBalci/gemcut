-- add media previews
--
-- Each upload also gets one MediaConvert job, which writes an H.264 playback copy, frame captures
-- and a small audio file under media/<id>/. A video stays processing until its segments are stored
-- (embedded_at) and, if it has a job, the job's outputs are recorded (previews_at). Videos from
-- before this have no job, so they need only their segments and play without previews.
--
-- No new table: RLS stays on with no grants or policies, and the server routes check the owner.

alter table public.videos
  add column embedded_at         timestamptz,
  add column mediaconvert_job_id text,
  -- Seconds between frame captures; frame i shows the video at i times this.
  add column frame_interval_sec  double precision check (frame_interval_sec > 0),
  add column previews_at         timestamptz,
  add column playback_key        text,
  add column audio_key           text,
  -- In capture order.
  add column frame_keys          text[],
  add constraint videos_previews_whole check (
    previews_at is null
    or (playback_key is not null and audio_key is not null and cardinality(frame_keys) > 0)
  );
