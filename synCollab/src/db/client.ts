import * as SQLite from 'expo-sqlite';

export const db = SQLite.openDatabaseSync('synCollab.db');

export async function getMeta(key: string): Promise<string | null> {
  const r = await db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', [
    key,
  ]);
  return r?.value ?? null;
}

export async function setMeta(key: string, value: string): Promise<void> {
  await db.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', [key, value]);
}

// for dev settings
export async function resetLocalData() {
  await db.execAsync(
    'DELETE FROM tasks; DELETE FROM comments; DELETE FROM users; DELETE FROM outbox; DELETE FROM meta; DELETE FROM metrics;',
  );
}
