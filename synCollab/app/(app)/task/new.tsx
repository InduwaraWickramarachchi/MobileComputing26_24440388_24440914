import * as Crypto from 'expo-crypto';
import { router, Stack } from 'expo-router';
import { useAuthentication } from '../../../src/auth/AuthProvider';
import { createTask } from '../../../src/db/tasks';
import { Task } from '../../../src/types/types';
import { TaskFormValues, EditTask } from '../../../src/components/EditTask';

export default function NewTaskScreen() {
  const { session } = useAuthentication();

  const handleCreate = async (values: TaskFormValues) => {
    const now = new Date().toISOString();
    const task: Task = {
      ...values,
      id: Crypto.randomUUID(),
      status: 'pending',
      creator_id: session?.user.id ?? null,
      assignee_id: null,
      created_at: now,
      client_updated_at: now,
      updated_at: null, // null = not synced yet
      deleted: false,
    };
    await createTask(task); // errors are shown by TaskForm
    router.back();
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Create New Task' }} />
      <EditTask submitLabel="Save Task" onSubmit={handleCreate} />
    </>
  );
}
