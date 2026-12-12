
import { Comment } from '../types/types';
import { db } from './client';

type CommentRow = Omit<Comment, 'deleted'> & { deleted: number };

const toRow = (comment: Comment) => ({
  ...comment,
  deleted: comment.deleted ? 1 : 0,
});

const fromRow = (row: CommentRow): Comment => ({
  ...row,
  deleted: row.deleted === 1,
});

// Add a new comment
export async function createComment(comment: Comment): Promise<void> {
  const row = toRow(comment);

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO comments (
        id, task_id, creator_id, content, created_at,
        client_updated_at, updated_at, deleted
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id,
        row.task_id,
        row.creator_id,
        row.content,
        row.created_at,
        row.client_updated_at,
        row.updated_at,
        row.deleted,
      ],
    );

    await db.runAsync(
      `INSERT INTO outbox (entity, entity_id, payload, created_at)
       VALUES (?, ?, ?, ?)`,
      ['comment', comment.id, JSON.stringify(comment), new Date().toISOString()],
    );
  });
}

// Get comments belonging to a task
export async function getCommentsByTaskId(taskId: string): Promise<Comment[]> {
  const rows = await db.getAllAsync<CommentRow>(
    `SELECT * FROM comments
     WHERE task_id = ? AND deleted = 0
     ORDER BY created_at ASC`,
    [taskId],
  );

  return rows.map(fromRow);
}
