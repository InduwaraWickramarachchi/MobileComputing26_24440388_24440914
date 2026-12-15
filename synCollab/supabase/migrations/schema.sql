-- synCollab schema (offline-first)
-- Run in the Supabase SQL Editor, or with `npx supabase db push` if you use the Supabase CLI.
--
-- Sync design:
--   * ids are UUIDs generated on the phone, so rows can be created offline.
--   * client_updated_at = when the user edited the row (phone clock) -> conflict resolution.
--   * updated_at        = when the server stored it (server clock, set by trigger) -> incremental pull
--                         ("give me everything with updated_at > my last sync").
--   * deleted           = soft delete, so deletions sync to other devices like any other update.
--
-- Must stay column-compatible with the local SQLite schema in src/db/migrate.ts.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'priority_level') then
    create type public.priority_level as enum ('low', 'medium', 'high');
  end if;
  if not exists (select 1 from pg_type where typname = 'task_status') then
    create type public.task_status as enum ('pending', 'in_progress', 'completed');
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Auto-create a public.users row when someone signs up
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.users (id, email, name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'name');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Tables (created in dependency order: users -> tasks -> comments)
-- ---------------------------------------------------------------------------

-- Profile row per auth user. id matches auth.users.id.
create table if not exists public.users (
  id         uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  name       text,
  email      text
);

create table if not exists public.tasks (
  id                uuid primary key,
  title             text not null,
  description       text,
  priority          public.priority_level not null default 'medium',
  status            public.task_status   not null default 'pending',
  creator_id        uuid default auth.uid() references public.users (id) on delete set null,
  assignee_id       uuid references public.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  client_updated_at timestamptz not null,
  updated_at        timestamptz not null default now(),
  deleted           boolean not null default false
);

create table if not exists public.comments (
  id                uuid primary key,
  task_id           uuid not null references public.tasks (id) on delete cascade,
  creator_id        uuid default auth.uid() references public.users (id) on delete set null,
  content           text not null,
  created_at        timestamptz not null default now(),
  client_updated_at timestamptz not null,
  updated_at        timestamptz not null default now(),
  deleted           boolean not null default false
);

-- Indexes on foreign keys (Postgres does not create these automatically)
create index if not exists tasks_creator_id_idx    on public.tasks (creator_id);
create index if not exists tasks_assignee_id_idx   on public.tasks (assignee_id);
create index if not exists comments_task_id_idx    on public.comments (task_id);
create index if not exists comments_creator_id_idx on public.comments (creator_id);

-- Incremental pull: "where updated_at > :lastSyncedAt"
create index if not exists tasks_updated_at_idx    on public.tasks (updated_at);
create index if not exists comments_updated_at_idx on public.comments (updated_at);

-- ---------------------------------------------------------------------------
-- Server-controlled columns on every write
--   * updated_at always comes from the server clock (the phone can't fake it)
--   * created_at / creator_id can't be changed after insert
-- ---------------------------------------------------------------------------
create or replace function public.set_sync_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if TG_OP = 'UPDATE' and new.client_updated_at < old.client_updated_at then  -- last write wins
    return old;   -- ignore the stale write
  end if;
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
    new.creator_id := old.creator_id;
  end if;
  return new;
end;
$$;

drop trigger if exists tasks_set_sync_columns on public.tasks;
create trigger tasks_set_sync_columns
  before insert or update on public.tasks
  for each row execute function public.set_sync_columns();

drop trigger if exists comments_set_sync_columns on public.comments;
create trigger comments_set_sync_columns
  before insert or update on public.comments
  for each row execute function public.set_sync_columns();

-- Only the creator may soft-delete a task (assignees can still edit it).
create or replace function public.check_task_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.deleted and not old.deleted and (select auth.uid()) is distinct from old.creator_id then
    raise exception 'Only the task creator can delete this task';
  end if;
  return new;
end;
$$;

drop trigger if exists tasks_check_delete on public.tasks;
create trigger tasks_check_delete
  before update on public.tasks
  for each row execute function public.check_task_delete();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- Deletes are soft (deleted = true), i.e. UPDATEs, so there are no DELETE
-- policies: hard deletes from the app are denied.
-- ---------------------------------------------------------------------------
alter table public.users    enable row level security;
alter table public.tasks    enable row level security;
alter table public.comments enable row level security;

-- users: any signed-in user can see profiles (needed to pick assignees);
-- you can only edit your own.
drop policy if exists "users: read for authenticated" on public.users;
create policy "users: read for authenticated"
  on public.users for select to authenticated using (true);
drop policy if exists "users: update own" on public.users;
create policy "users: update own"
  on public.users for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- tasks: signed-in users can read all tasks; create as yourself;
-- creator or assignee can update (soft delete restricted to creator by trigger).
drop policy if exists "tasks: read for authenticated" on public.tasks;
create policy "tasks: read for authenticated"
  on public.tasks for select to authenticated using (true);
drop policy if exists "tasks: insert as self" on public.tasks;
create policy "tasks: insert as self"
  on public.tasks for insert to authenticated
  with check ((select auth.uid()) = creator_id);
drop policy if exists "tasks: update by creator or assignee" on public.tasks;
create policy "tasks: update by creator or assignee"
  on public.tasks for update to authenticated
  using ((select auth.uid()) in (creator_id, assignee_id));
drop policy if exists "tasks: delete by creator" on public.tasks;

-- comments: signed-in users can read all; write/edit/soft-delete only your own.
drop policy if exists "comments: read for authenticated" on public.comments;
create policy "comments: read for authenticated"
  on public.comments for select to authenticated using (true);
drop policy if exists "comments: insert as self" on public.comments;
create policy "comments: insert as self"
  on public.comments for insert to authenticated
  with check ((select auth.uid()) = creator_id);
drop policy if exists "comments: update own" on public.comments;
create policy "comments: update own"
  on public.comments for update to authenticated
  using ((select auth.uid()) = creator_id);
drop policy if exists "comments: delete own" on public.comments;

-- ---------------------------------------------------------------------------
-- Realtime: broadcast changes to tasks and comments (for updateMode = 'realtime')
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tasks'
  ) then
    alter publication supabase_realtime add table public.tasks;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'comments'
  ) then
    alter publication supabase_realtime add table public.comments;
  end if;
end
$$;
