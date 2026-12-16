import { db } from './client';

const LATEST_VERSION = 5;

// Migration numbers are shared by the whole team: one number = one change, on every branch.
// Never edit an old step; add a new "if (version < N)" step at the end instead.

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
          updated_at          TEXT,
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
          updated_at          TEXT,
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

        -- Local-only: key/value settings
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

    // Version 3 (comments branch): local cache for user names
    if (version < 3) {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS users (
          id                  TEXT PRIMARY KEY NOT NULL,
          name                TEXT,
          email               TEXT
        );
      `);
    }

    // Version 4: outbox rows the server rejected for good (kept so the user can see why).
    // Version 5 runs the same step again: an earlier build had steps 3 and 4 swapped, so some
    // phones reached version 4 without these columns. The step skips columns that already exist.
    if (version < 5) {
      await addColumnIfMissing('outbox', 'failed', 'INTEGER NOT NULL DEFAULT 0');
      await addColumnIfMissing('outbox', 'last_error', 'TEXT');
    }

    await db.execAsync(`PRAGMA user_version = ${LATEST_VERSION}`);
  });
}

async function addColumnIfMissing(table: string, column: string, definition: string) {
  const columns = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
  if (columns.some(c => c.name === column)) return;
  await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
}
