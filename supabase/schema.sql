-- Database for syncing the Chess Openings Trainer. Run once in the Supabase
-- SQL editor. One row per account holds that account's whole saved state.

create table if not exists public.user_state (
  user_id    uuid primary key references auth.users on delete cascade,
  rev        bigint not null default 0,  -- bumped on every write, to detect clashes
  data       jsonb  not null,
  updated_at timestamptz not null default now()
);

-- Each signed-in user can read and write only their own row. This rule is
-- what keeps the data private: the public key inside the app cannot get
-- around it.
alter table public.user_state enable row level security;

drop policy if exists "own row" on public.user_state;
create policy "own row" on public.user_state
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.user_state from anon;
grant select, insert, update, delete on public.user_state to authenticated;
