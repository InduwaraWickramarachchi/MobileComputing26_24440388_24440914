import { db } from '../db/client';
import { pullUsers } from '../db/comments';
import { pullChanges, SyncTable, tableFor, writeServerRow } from '../db/syncHelpers';
import { supabase } from '../lib/supabase';
import { store } from '../store';
import { bumpDataVersion, setLastSyncedAt, setPendingCount, setSyncing } from '../store/syncSlice';

type OutBoxRow = {
  op_id: number;
  entity: string;
  entity_id: string;
  payload: string;
  attempts: number;
};

export async function refreshPendingCount() {
  // failed rows will never sync, so they don't count as "waiting"
  const refresh = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM outbox WHERE failed = 0',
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

    const pulledTasks = await pullChanges('tasks'); // tasks first, so a comment's task exists
    const pulledComments = await pullChanges('comments');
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

    await refreshPendingCount().catch(console.error); // never throw from finally

    if (again) {
      again = false;
      syncNow();
    }
  }
}

async function pushOutBox(): Promise<number> {
  const PERMANENT = new Set(['42501', '23503', '23505', '23502', '22P02', 'P0001']);
  const MAX_ATTEMPTS = 5;

  // skip rows that were already rejected for good
  const rows = await db.getAllAsync<OutBoxRow>(
    'SELECT * FROM outbox WHERE failed = 0 ORDER BY op_id',
  );
  for (const row of rows) {
    const table = tableFor(row.entity);

    // the server sets updated_at itself, so don't send it
    const { updated_at: _ignored, ...body } = JSON.parse(row.payload);

    // Old comments were saved without an author, and the insert policy needs one.
    // Fill in the signed-in user; the next pull then fixes the local copy too.
    if (row.entity === 'comment' && !body.creator_id) {
      const { data: auth } = await supabase.auth.getSession();
      body.creator_id = auth.session?.user.id;
    }

    const { data, error } = await supabase.from(table).upsert(body).select('*').single();

    if (error) {
      // Network errors have no Postgres code -> always temporary, never give up on them.
      // Server errors: give up at once for known-permanent codes, or after MAX_ATTEMPTS.
      const isServerError = !!error.code;
      const permanent =
        PERMANENT.has(error.code) || (isServerError && row.attempts + 1 >= MAX_ATTEMPTS);
      if (!permanent) {
        await db.runAsync('UPDATE outbox SET attempts = attempts + 1 WHERE op_id = ?', [row.op_id]);
        throw error; // stop so changes stay in order
      }
      await db.runAsync('UPDATE outbox SET failed = 1, last_error = ? WHERE op_id = ?', [
        error.message,
        row.op_id,
      ]);
      console.warn(`Sync rejected ${row.entity} ${row.entity_id}:`, error.message);
      await restoreFromServer(table, body.id); // undo the rejected local change
      continue;
    }

    // Server ignored our edit because it already had a newer one (last write wins)
    const serverWon = Date.parse(data.client_updated_at) !== Date.parse(body.client_updated_at);

    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM outbox WHERE op_id = ?', [row.op_id]);
      if (serverWon) {
        await writeServerRow(table, data);
      }
      // only mark synced if the user hasn't edited it again meanwhile
      else {
        await db.runAsync(
          `UPDATE ${table} SET updated_at = ? WHERE id = ? AND client_updated_at = ?`,
          [data.updated_at, body.id, body.client_updated_at],
        );
      }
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

// Undo a rejected local change: take the server's version, or remove it if the server never had it
async function restoreFromServer(table: SyncTable, id: string) {
  const { data, error } = await supabase.from(table).select('*').eq('id', id).maybeSingle();
  if (error) return; // can't reach the server; leave it
  if (data) await writeServerRow(table, data);
  else await db.runAsync(`DELETE FROM ${table} WHERE id = ?`, [id]);
}
