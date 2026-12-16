import { supabase } from '../lib/supabase';
import { db, getMeta, setMeta } from './client';

// Shared SQLite helpers for syncing tasks and comments with Supabase.

export type SyncTable = 'tasks' | 'comments';
export type SyncEntity = 'task' | 'comment';

// outbox.entity <-> Supabase table name
export const tableFor = (entity: string): SyncTable => (entity === 'task' ? 'tasks' : 'comments');
const entityFor = (table: SyncTable): SyncEntity => (table === 'tasks' ? 'task' : 'comment');

// Queue a local change to be pushed. Call it inside the same transaction as the local write.
export async function addToOutbox(entity: SyncEntity, id: string, payload: object): Promise<void> {
  await db.runAsync(
    'INSERT INTO outbox (entity, entity_id, payload, created_at) VALUES (?, ?, ?, ?)',
    [entity, id, JSON.stringify(payload), new Date().toISOString()],
  );
}

// Save a row that came from Supabase into SQLite (Postgres boolean -> 0/1).
// Used by both pull and push, so a server row is always stored the same way.
export async function writeServerRow(table: SyncTable, r: any): Promise<void> {
  if (table === 'tasks') {
    await db.runAsync(
      `INSERT OR REPLACE INTO tasks (id, title, description, status, priority, creator_id,
         assignee_id, created_at, client_updated_at, updated_at, deleted)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        r.id,
        r.title,
        r.description,
        r.status,
        r.priority,
        r.creator_id,
        r.assignee_id,
        r.created_at,
        r.client_updated_at,
        r.updated_at,
        r.deleted ? 1 : 0,
      ],
    );
  } else {
    await db.runAsync(
      `INSERT OR REPLACE INTO comments (id, task_id, creator_id, content, created_at,
         client_updated_at, updated_at, deleted)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        r.id,
        r.task_id,
        r.creator_id,
        r.content,
        r.created_at,
        r.client_updated_at,
        r.updated_at,
        r.deleted ? 1 : 0,
      ],
    );
  }
}

// Pull rows changed on the server since the last pull. Returns how many were applied locally.
export async function pullChanges(table: SyncTable): Promise<number> {
  const metaKey = `${table}_pulled_at`; // tasks_pulled_at / comments_pulled_at
  const since = (await getMeta(metaKey)) ?? '1970-01-01T00:00:00Z';

  const { data, error } = await supabase
    .from(table)
    .select('*')
    .gt('updated_at', since)
    .order('updated_at');
  if (error) throw error;

  let applied = 0;
  await db.withTransactionAsync(async () => {
    for (const r of data) {
      // a local change is still waiting to be pushed -> don't overwrite it
      // (failed rows will never sync, so they must not block server updates)
      const pending = await db.getFirstAsync(
        'SELECT 1 FROM outbox WHERE entity = ? AND entity_id = ? AND failed = 0',
        [entityFor(table), r.id],
      );
      if (pending) continue;
      await writeServerRow(table, r);
      applied++;
    }
  });

  if (data.length) await setMeta(metaKey, data[data.length - 1].updated_at);
  return applied;
}
