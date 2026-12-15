import { db } from '../db/client';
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
  const refresh = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM outbox');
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
  const rows = await db.getAllAsync<OutBoxRow>('SELECT * FROM outbox ORDER BY op_id');
  for (const row of rows) {
    const table = row.entity === 'task' ? 'tasks' : 'comments';
    // the server sets updated_at itself, so don't send it
    const { updated_at: _ignored, ...body } = JSON.parse(row.payload);

    const { data, error } = await supabase.from(table).upsert(body).select('updated_at').single();

    if (error) {
      await db.runAsync('UPDATE outbox SET attempts = attempts + 1 WHERE op_id = ?', [row.op_id]);
      throw error; // stop so changes stay in order
    }

    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM outbox WHERE op_id = ?', [row.op_id]);
      // only mark synced if the user hasn't edited it again meanwhile
      await db.runAsync(
        `UPDATE ${table} SET updated_at = ? WHERE id = ? AND client_updated_at = ?`,
        [data.updated_at, body.id, body.client_updated_at],
      );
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
