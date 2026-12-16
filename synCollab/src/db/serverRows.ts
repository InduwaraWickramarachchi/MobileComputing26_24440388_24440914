import { db } from './client';

export type SyncTable = 'tasks' | 'comments';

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
