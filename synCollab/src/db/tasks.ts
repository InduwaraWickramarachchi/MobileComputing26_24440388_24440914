import { supabase } from '../lib/supabase';
import { Task } from '../types/types';
import { db, getMeta, setMeta } from './client';

type TaskRow = Omit<Task, 'deleted'> & { deleted: number };

const toRow = (task: Task) => ({ ...task, deleted: task.deleted ? 1 : 0 });
const fromRow = (row: TaskRow): Task => ({ ...row, deleted: row.deleted === 1 });

export async function createTask(task: Task): Promise<void> {
  const row = toRow(task);
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO tasks (id, title, description, status, priority, creator_id,
             assignee_id, created_at, client_updated_at, updated_at, deleted)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id,
        row.title,
        row.description,
        row.status,
        row.priority,
        row.creator_id,
        row.assignee_id,
        row.created_at,
        row.client_updated_at,
        row.updated_at,
        row.deleted,
      ],
    );
    await db.runAsync(
      `INSERT INTO outbox (entity, entity_id, payload, created_at) VALUES (?, ?, ?, ?)`,
      ['task', task.id, JSON.stringify(task), new Date().toISOString()],
    );
  });
}

type TaskChanges = Partial<
  Pick<Task, 'title' | 'description' | 'priority' | 'status' | 'assignee_id'>
>;

export async function updateTask(task: Task, changes: TaskChanges): Promise<Task> {
  const updated: Task = { ...task, ...changes, client_updated_at: new Date().toISOString() };
  const row = toRow(updated);

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE tasks
          SET title = ?, description = ?, priority = ?, status = ?, assignee_id = ?,
              client_updated_at = ?, deleted = ?
        WHERE id = ?`,
      [
        row.title,
        row.description,
        row.priority,
        row.status,
        row.assignee_id,
        row.client_updated_at,
        row.deleted,
        row.id,
      ],
    );
    await db.runAsync(
      `INSERT INTO outbox (entity, entity_id, payload, created_at) VALUES (?, ?, ?, ?)`,
      ['task', updated.id, JSON.stringify(updated), new Date().toISOString()],
    );
  });

  return updated;
}

export async function deleteTask(task: Task): Promise<void> {
  const deleted: Task = { ...task, deleted: true, client_updated_at: new Date().toISOString() };

  await db.withTransactionAsync(async () => {
    await db.runAsync(`UPDATE tasks SET deleted = 1, client_updated_at = ? WHERE id = ?`, [
      deleted.client_updated_at,
      deleted.id,
    ]);
    await db.runAsync(
      `INSERT INTO outbox (entity, entity_id, payload, created_at) VALUES (?, ?, ?, ?)`,
      ['task', deleted.id, JSON.stringify(deleted), new Date().toISOString()],
    );
  });
}

export async function getAllTasks(): Promise<Task[]> {
  const rows = await db.getAllAsync<TaskRow>(
    `SELECT * FROM tasks WHERE deleted = 0 ORDER BY client_updated_at DESC`,
  );
  return rows.map(fromRow);
}

export async function getTaskById(id: string): Promise<Task | null> {
  const row = await db.getFirstAsync<TaskRow>(`SELECT * FROM tasks WHERE id = ? AND deleted = 0`, [
    id,
  ]);
  return row ? fromRow(row) : null;
}

// Pulls server changes into SQLite. Returns how many rows were applied locally.
export async function pullTasks(): Promise<number> {
  const since = (await getMeta('tasks_pulled_at')) ?? '1970-01-01T00:00:00Z';
  const { data, error } = await supabase
    .from('tasks')
    .select('*')
    .gt('updated_at', since)
    .order('updated_at');
  if (error) throw error;

  let applied = 0;
  await db.withTransactionAsync(async () => {
    for (const t of data) {
      const pending = await db.getFirstAsync(
        'SELECT 1 FROM outbox WHERE entity = ? AND entity_id = ?',
        ['task', t.id],
      );
      if (pending) continue;
      await db.runAsync(
        `INSERT OR REPLACE INTO tasks (id, title, description, status, priority, creator_id,
           assignee_id, created_at, client_updated_at, updated_at, deleted)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          t.id,
          t.title,
          t.description,
          t.status,
          t.priority,
          t.creator_id,
          t.assignee_id,
          t.created_at,
          t.client_updated_at,
          t.updated_at,
          t.deleted ? 1 : 0,
        ],
      );
      applied++;
    }
  });
  if (data.length) await setMeta('tasks_pulled_at', data[data.length - 1].updated_at);
  return applied;
}
