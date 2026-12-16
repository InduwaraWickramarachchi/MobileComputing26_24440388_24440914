
import { supabase } from '../lib/supabase';
import { Comment } from '../types/types';
import { db, getMeta, setMeta } from './client';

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

// Get comments with their authors' names
export async function getCommentsWithAuthorsByTaskId(
  taskId: string,
): Promise<CommentWithAuthor[]> {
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

  return rows.map((row) => ({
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
      ['comment', deletedComment.id, JSON.stringify(deletedComment), new Date().toISOString()],
    );
  });
}

// Pull comments from Supabase into local SQLite
export async function pullComments(): Promise<number> {
  const since =
    (await getMeta('comments_pulled_at')) ?? '1970-01-01T00:00:00Z';

  const { data, error } = await supabase
    .from('comments')
    .select('*')
    .gt('updated_at', since)
    .order('updated_at');

  if (error) throw error;

  let applied = 0;

  await db.withTransactionAsync(async () => {
    for (const comment of data ?? []) {
      const pending = await db.getFirstAsync<{ found: number }>(
        `SELECT 1 AS found FROM outbox
         WHERE entity = ? AND entity_id = ?`,
        ['comment', comment.id],
      );

      if (pending) continue;

      const row = toRow(comment as Comment);

      await db.runAsync(
        `INSERT OR REPLACE INTO comments (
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

      applied++;
    }
  });

  if (data && data.length > 0) {
    await setMeta(
      'comments_pulled_at',
      data[data.length - 1].updated_at,
    );
  }

  return applied;
}

// Pull user names from Supabase into local SQLite
export async function pullUsers(): Promise<number> {
  const { data, error } = await supabase
    .from('users')
    .select('id, name, email');

  if (error) throw error;

  let changed = 0;

  for (const user of data ?? []) {
    const existing = await db.getFirstAsync<UserRow>(
      `SELECT id, name, email FROM users WHERE id = ?`,
      [user.id],
    );

    if (
      !existing ||
      existing.name !== user.name ||
      existing.email !== user.email
    ) {
      await saveUserLocally({
        id: user.id,
        name: user.name,
        email: user.email,
      });

      changed++;
    }
  }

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

// Delete all local comments and pending comment sync records
export async function clearAllLocalComments(): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync(`DELETE FROM outbox WHERE entity = 'comment'`);
    await db.runAsync(`DELETE FROM comments`);
  });
}
