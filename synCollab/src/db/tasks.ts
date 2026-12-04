import { Task } from '../types/types';
import { db } from './client';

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

export async function listTasks(): Promise<Task[]> {
  const rows = await db.getAllAsync<TaskRow>(
    `SELECT * FROM tasks WHERE deleted = 0 ORDER BY client_updated_at DESC`,
  );
  return rows.map(fromRow);
}
