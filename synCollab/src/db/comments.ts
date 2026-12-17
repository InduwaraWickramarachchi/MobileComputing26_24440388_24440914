import { supabase } from '../lib/supabase';
import { Comment } from '../types/types';
import { db } from './client';
import { addToOutbox } from './syncHelpers';

type CommentRow = Omit<Comment, 'deleted'> & { deleted: number };

export type CommentWithAuthor = Comment & {
  author_name: string;
};

type UserRow = {
  id: string;
  name: string | null;
  email: string | null;
};

const toRow = (comment: Comment) => ({
  ...comment,
  deleted: comment.deleted ? 1 : 0,
});

const fromRow = (row: CommentRow): Comment => ({
  ...row,
  deleted: row.deleted === 1,
});

// Only the real comment columns. Screens pass CommentWithAuthor, and Supabase
// rejects unknown fields like author_name, so never put extra fields in the outbox.
const toPayload = (c: Comment): Comment => ({
  id: c.id,
  task_id: c.task_id,
  creator_id: c.creator_id,
  content: c.content,
  created_at: c.created_at,
  client_updated_at: c.client_updated_at,
  updated_at: c.updated_at,
  deleted: c.deleted,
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

    await addToOutbox('comment', comment.id, toPayload(comment));
  });
}

// Get comments with their authors' names
export async function getCommentsWithAuthorsByTaskId(taskId: string): Promise<CommentWithAuthor[]> {
  const rows = await db.getAllAsync<CommentRow & { author_name: string | null }>(
    `SELECT
       comments.*,
       COALESCE(NULLIF(users.name, ''), users.email, 'Unknown user') AS author_name
     FROM comments
     LEFT JOIN users ON users.id = comments.creator_id
     WHERE comments.task_id = ? AND comments.deleted = 0
     ORDER BY comments.created_at ASC`,
    [taskId],
  );

  return rows.map(row => ({
    ...fromRow(row),
    author_name: row.author_name ?? 'Unknown user',
  }));
}

// Save a user's details in the local SQLite cache
export async function saveUserLocally(user: UserRow): Promise<void> {
  await db.runAsync(
    `INSERT OR REPLACE INTO users (id, name, email)
     VALUES (?, ?, ?)`,
    [user.id, user.name, user.email],
  );
}

// Display name of a user from the local cache (name, else email)
export async function getUserName(userId: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ display_name: string | null }>(
    `SELECT COALESCE(NULLIF(name, ''), email) AS display_name FROM users WHERE id = ?`,
    [userId],
  );
  return row?.display_name ?? null;
}

// Update an existing comment
export async function updateComment(comment: Comment): Promise<void> {
  const row = toRow(comment);

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE comments
       SET content = ?, client_updated_at = ?, updated_at = ?
       WHERE id = ?`,
      [row.content, row.client_updated_at, row.updated_at, row.id],
    );

    await addToOutbox('comment', comment.id, toPayload(comment));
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

    await addToOutbox('comment', deletedComment.id, toPayload(deletedComment));
  });
}

// Pull user names from Supabase into local SQLite. Returns how many changed.
export async function pullUsers(): Promise<number> {
  const { data, error } = await supabase.from('users').select('id, name, email');

  if (error) throw error;

  let changed = 0;

  await db.withTransactionAsync(async () => {
    for (const user of data ?? []) {
      const existing = await db.getFirstAsync<UserRow>(
        `SELECT id, name, email FROM users WHERE id = ?`,
        [user.id],
      );

      if (!existing || existing.name !== user.name || existing.email !== user.email) {
        await saveUserLocally(user);
        changed++;
      }
    }
  });

  return changed;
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
