import { db } from '../db/client';
import { SyncTable, writeServerRow } from '../db/serverRows';
import { pullTasks } from '../db/tasks';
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
    again = true; // don't lose a request made mid-sync
    return;
  }

  running = true;
  store.dispatch(setSyncing(true));
  try {
    const pushed = await pushOutBox(); // local changes -> supabase
    const pulled = await pullTasks(); // supabase changes -> local
    store.dispatch(setLastSyncedAt(new Date().toISOString()));
    // only make screens reload when something actually changed
    if (pushed > 0 || pulled > 0) store.dispatch(bumpDataVersion());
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

// Pushes outbox rows in order. Returns how many were pushed.
async function pushOutBox(): Promise<number> {
  const PERMANENT = new Set(['42501', '23503', '23505', '23502', '22P02', 'P0001']);
  const MAX_ATTEMPTS = 5;

  // skip rows that were already rejected for good
  const rows = await db.getAllAsync<OutBoxRow>(
    'SELECT * FROM outbox WHERE failed = 0 ORDER BY op_id',
  );
  for (const row of rows) {
    const table: SyncTable = row.entity === 'task' ? 'tasks' : 'comments';
    // the server sets updated_at itself, so don't send it
    const { updated_at: _ignored, ...body } = JSON.parse(row.payload);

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

// Retry with backoff: 2s, 4s, 8s ... up to 60s. Reset after a successful sync.
const FIRST_DELAY = 2000;
const MAX_DELAY = 60000;
let retryDelay = FIRST_DELAY;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleRetry() {
  if (retryTimer) return; // one retry already waiting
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
