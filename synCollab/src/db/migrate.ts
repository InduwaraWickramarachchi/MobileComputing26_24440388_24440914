import { db } from './client';

const LATEST_VERSION = 3;

export async function migrate(): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL;');
  await db.execAsync('PRAGMA foreign_keys = ON;');

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;

  if (version >= LATEST_VERSION) return;

  await db.withTransactionAsync(async () => {
    if (version < 2) {
      await db.execAsync(`
        DROP TABLE IF EXISTS users;
        DROP TABLE IF EXISTS tasks;
        DROP TABLE IF EXISTS comments;
        DROP TABLE IF EXISTS outbox;
        DROP TABLE IF EXISTS meta;
        DROP TABLE IF EXISTS metrics;

        -- Mirrors public.tasks on Supabase
        CREATE TABLE tasks (
          id                  TEXT PRIMARY KEY NOT NULL,
          title               TEXT NOT NULL,
          description         TEXT,
          status              TEXT NOT NULL DEFAULT 'pending',
          priority            TEXT NOT NULL DEFAULT 'medium',
          creator_id          TEXT,
          assignee_id         TEXT,
          created_at          TEXT NOT NULL,
          client_updated_at   TEXT NOT NULL,
          updated_at          TEXT,              -- NULL = never synced
          deleted             INTEGER NOT NULL DEFAULT 0
        );

        -- Mirrors public.comments on Supabase
        CREATE TABLE comments (
          id                  TEXT PRIMARY KEY NOT NULL,
          task_id             TEXT NOT NULL,
          creator_id          TEXT,
          content             TEXT NOT NULL,
          created_at          TEXT NOT NULL,
          client_updated_at   TEXT NOT NULL,
          updated_at          TEXT,              -- NULL = never synced
          deleted             INTEGER NOT NULL DEFAULT 0
        );

        -- Local-only: changes waiting to be pushed to Supabase
        CREATE TABLE outbox (
          op_id               INTEGER PRIMARY KEY AUTOINCREMENT,
          entity              TEXT NOT NULL,
          entity_id           TEXT NOT NULL,
          payload             TEXT NOT NULL,
          created_at          TEXT NOT NULL,
          attempts            INTEGER NOT NULL DEFAULT 0
        );

        -- Local-only: key/value settings (e.g. last sync time)
        CREATE TABLE meta (
          key                 TEXT PRIMARY KEY NOT NULL,
          value               TEXT
        );

        -- Local-only: performance measurements
        CREATE TABLE metrics (
          id                  INTEGER PRIMARY KEY AUTOINCREMENT,
          ts                  INTEGER NOT NULL,
          event               TEXT NOT NULL,
          entity_id           TEXT,
          data_model          TEXT,
          update_mode         TEXT,
          extra               TEXT
        );

        CREATE INDEX idx_tasks_client_updated ON tasks(client_updated_at);
        CREATE INDEX idx_comments_task ON comments(task_id);
        CREATE INDEX idx_outbox_entity ON outbox(entity, entity_id);
        CREATE INDEX idx_metrics_event ON metrics(event);
      `);
    }

    if (version < 3) {
      // outbox rows the server rejected for good (kept so the user can see why)
      await db.execAsync(`
        ALTER TABLE outbox ADD COLUMN failed INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE outbox ADD COLUMN last_error TEXT;
      `);
    }

    await db.execAsync(`PRAGMA user_version = ${LATEST_VERSION}`);
  });
}
