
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

// Update an existing comment
export async function updateComment(comment: Comment): Promise<void> {
  const row = toRow(comment);

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE comments
       SET content = ?, client_updated_at = ?, updated_at = ?
       WHERE id = ?`,
      [
        row.content,
        row.client_updated_at,
        row.updated_at,
        row.id,
      ],
    );

    await db.runAsync(
      `INSERT INTO outbox (entity, entity_id, payload, created_at)
       VALUES (?, ?, ?, ?)`,
      ['comment', comment.id, JSON.stringify(comment), new Date().toISOString()],
    );
  });
}

// Delete a comment (soft delete)
export async function deleteComment(comment: Comment): Promise<void> {
  const deletedComment: Comment = {
    ...comment,
    deleted: true,
    client_updated_at: new Date().toISOString(),
    updated_at: null,
  };

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE comments
       SET deleted = 1, client_updated_at = ?, updated_at = NULL
       WHERE id = ?`,
      [deletedComment.client_updated_at, comment.id],
    );

    await db.runAsync(
      `INSERT INTO outbox (entity, entity_id, payload, created_at)
       VALUES (?, ?, ?, ?)`,
      [
        'comment',
        deletedComment.id,
        JSON.stringify(deletedComment),
        new Date().toISOString(),
      ],
    );
  });
}

// Remove comments with invalid UUID-format IDs
export async function removeInvalidLegacyComment(): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `DELETE FROM outbox
       WHERE entity = 'comment'
       AND (
         length(entity_id) != 36
         OR substr(entity_id, 9, 1) != '-'
         OR substr(entity_id, 14, 1) != '-'
         OR substr(entity_id, 19, 1) != '-'
         OR substr(entity_id, 24, 1) != '-'
       )`,
    );

    await db.runAsync(
      `DELETE FROM comments
       WHERE length(id) != 36
       OR substr(id, 9, 1) != '-'
       OR substr(id, 14, 1) != '-'
       OR substr(id, 19, 1) != '-'
       OR substr(id, 24, 1) != '-'`,
    );
  });
}

// Delete all local comments and pending comment sync records
export async function clearAllLocalComments(): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `DELETE FROM outbox WHERE entity = 'comment'`,
    );

    await db.runAsync(
      `DELETE FROM comments`,
    );
  });
}
