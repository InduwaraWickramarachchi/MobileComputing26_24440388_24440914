
import { supabase } from '../lib/supabase';
import { UpdateMode } from '../store/syncSlice';
import { syncNow } from './syncEngine';

export function startUpdates(mode: UpdateMode) {
  if (mode === 'realtime') {
    const ch = supabase
      .channel('tasks-and-comments-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tasks' },
        () => syncNow(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'comments' },
        () => syncNow(),
      )
      .subscribe();

    return () => supabase.removeChannel(ch);
  }

  const ms = { 'poll-5s': 5000, 'poll-15s': 15000, 'poll-30s': 30000 }[mode];
  const id = setInterval(syncNow, ms);

  return () => clearInterval(id);
}
