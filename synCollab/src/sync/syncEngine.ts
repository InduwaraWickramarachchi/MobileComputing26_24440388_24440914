
import { db } from '../db/client';
import { pullTasks } from '../db/tasks';
import { pullComments, pullUsers } from '../db/comments';
import { supabase } from '../lib/supabase';
import { store } from '../store';
import {
  bumpDataVersion,
  setLastSyncedAt,
  setPendingCount,
  setSyncing,
} from '../store/syncSlice';

type OutBoxRow = {
  op_id: number;
  entity: string;
  entity_id: string;
  payload: string;
  attempts: number;
};

const LEGACY_COMMENT_IDS = [
  '7370dffa-e227-4b2d-a9c9-6519c799310a',
  '5cf4941a-6bc2-443f-824f-ae350bdbf55a',
];

export async function refreshPendingCount() {
  const refresh = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM outbox',
  );

  store.dispatch(setPendingCount(refresh?.n ?? 0));
}

export function syncAfterLocalWrite() {
  refreshPendingCount().catch(console.error);
  syncNow();
}

let running = false;
let again = false;

export async function syncNow() {
  const { isOnline, dataMode } = store.getState().sync;

  if (!isOnline || dataMode !== 'offline-first') return;

  if (running) {
    again = true;
    return;
  }

  running = true;
  store.dispatch(setSyncing(true));

  try {
    const pushed = await pushOutBox();

    const pulledTasks = await pullTasks();
    const pulledComments = await pullComments();
    const pulledUsers = await pullUsers();

    const totalPulled = pulledTasks + pulledComments + pulledUsers;

    store.dispatch(setLastSyncedAt(new Date().toISOString()));

    if (pushed > 0 || totalPulled > 0) {
      store.dispatch(bumpDataVersion());
    }

    resetRetry();
  } catch (e) {
    console.warn('Sync failed, will retry:', e);
    scheduleRetry();
  } finally {
    running = false;
    store.dispatch(setSyncing(false));

    await refreshPendingCount();

    if (again) {
      again = false;
      syncNow();
    }
  }
}

async function pushOutBox(): Promise<number> {
  const rows = await db.getAllAsync<OutBoxRow>(
    'SELECT * FROM outbox ORDER BY op_id',
  );

  for (const row of rows) {
    const table = row.entity === 'task' ? 'tasks' : 'comments';

    const parsedPayload = JSON.parse(row.payload);
    const { updated_at: _ignored, ...originalBody } = parsedPayload;

    let body = { ...originalBody };

    // Repair only the confirmed old comments created by the current user.
    if (
      row.entity === 'comment' &&
      LEGACY_COMMENT_IDS.includes(row.entity_id) &&
      !body.creator_id
    ) {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      const userId = sessionData.session?.user.id;

      if (!userId) {
        throw new Error('Please sign in before syncing comments.');
      }

      body = {
        ...body,
        creator_id: userId,
      };

      const repairedPayload = {
        ...parsedPayload,
        creator_id: userId,
      };

      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `UPDATE comments
           SET creator_id = ?
           WHERE id = ?`,
          [userId, row.entity_id],
        );

        await db.runAsync(
          `UPDATE outbox
           SET payload = ?
           WHERE op_id = ?`,
          [JSON.stringify(repairedPayload), row.op_id],
        );
      });

      console.log('Repaired old comment creator_id:', userId);
    }

    const { data, error } = await supabase
      .from(table)
      .upsert(body)
      .select('updated_at')
      .single();

    if (error) {
      const { data: sessionData } = await supabase.auth.getSession();

      console.log('SYNC DIAGNOSTIC:', {
        entity: row.entity,
        entity_id: row.entity_id,
        content: body.content,
        creator_id: body.creator_id,
        loggedInUserId: sessionData.session?.user.id ?? null,
        error: error.message,
      });

      await db.runAsync(
        'UPDATE outbox SET attempts = attempts + 1 WHERE op_id = ?',
        [row.op_id],
      );

      throw error;
    }

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        'DELETE FROM outbox WHERE op_id = ?',
        [row.op_id],
      );

      await db.runAsync(
        `UPDATE ${table}
         SET updated_at = ?
         WHERE id = ? AND client_updated_at = ?`,
        [data.updated_at, body.id, body.client_updated_at],
      );
    });
  }

  return rows.length;
}

const FIRST_DELAY = 2000;
const MAX_DELAY = 60000;

let retryDelay = FIRST_DELAY;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleRetry() {
  if (retryTimer) return;

  retryTimer = setTimeout(() => {
    retryTimer = null;
    syncNow();
  }, retryDelay);

  retryDelay = Math.min(retryDelay * 2, MAX_DELAY);
}

function resetRetry() {
  retryDelay = FIRST_DELAY;

  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}
