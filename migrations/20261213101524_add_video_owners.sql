-- add video owners
--
-- A video belongs to a signed-in user (owner_id) or to a signed-out browser (guest_key_hash, the
-- SHA-256 of its gemcut_guest cookie), never both. Signing in moves a browser's guest videos to
-- the user. The server routes still connect as amplify_admin and check the owner themselves, so
-- RLS stays on with no grants or policies: the Data API reaches neither table.

-- Failed test uploads from before owners, which no one can own. Their segments cascade.
delete from public.videos;

alter table public.videos
  add column owner_id text references auth."user" (id) on delete cascade,
  add column guest_key_hash bytea check (octet_length(guest_key_hash) = 32),
  add constraint videos_one_owner check (num_nonnulls(owner_id, guest_key_hash) = 1);

-- Each owner's library, newest first. The owner_id one also serves the cascade from auth."user".
create index videos_owner_created_idx on public.videos (owner_id, created_at desc, id desc)
  where owner_id is not null;
create index videos_guest_created_idx on public.videos (guest_key_hash, created_at desc, id desc)
  where guest_key_hash is not null;

-- It served the one list of every video, which no longer exists.
drop index public.videos_created_at_idx;
