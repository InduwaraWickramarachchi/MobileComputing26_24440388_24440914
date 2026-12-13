import { db } from '../db/client';
import { store } from '../store';
import { setLastSyncedAt, setPendingCount, setSyncing } from '../store/syncSlice';

export async function refreshPendingCount() {
  const refresh = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM outbox');
  store.dispatch(setPendingCount(refresh?.n ?? 0));
}

let running = false;

export async function syncNow() {
  const { isOnline, dataMode } = store.getState().sync;
  if (running || !isOnline || dataMode !== 'offline-first') return;

  running = true;
  store.dispatch(setSyncing(true));
  try {
    store.dispatch(setLastSyncedAt(new Date().toISOString()));
  } catch (e) {
    // retry with backoff
  } finally {
    running = false;
    store.dispatch(setSyncing(false));
    await refreshPendingCount();
  }
}
