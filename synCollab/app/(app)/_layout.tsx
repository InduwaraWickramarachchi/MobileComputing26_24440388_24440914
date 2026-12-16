import { Stack } from 'expo-router';
import { Alert, Pressable, Text } from 'react-native';
import { signOut } from '../../src/auth/AuthProvider';
import { syncNow } from '../../src/sync/syncEngine';
import { store } from '../../src/store';
import { resetLocalData } from '../../src/db/client';
import { bumpDataVersion, setPendingCount } from '../../src/store/syncSlice';

const confirmSignOut = async () => {
  await syncNow();
  const { pendingCount } = store.getState().sync;

  const message =
    pendingCount > 0
      ? `${pendingCount} changes haven't synced and will be lost. Sign out anyway?`
      : 'Are you sure you want to sign out?';
  Alert.alert('Sign out', message, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Sign out',
      style: 'destructive',
      onPress: async () => {
        const { error } = await signOut();
        // still signed in -> keep the local data
        if (error) return Alert.alert('Sign out failed', error);
        await resetLocalData();
        store.dispatch(setPendingCount(0));
        store.dispatch(bumpDataVersion());
      },
    },
  ]);
};

export default function AppLayout() {
  return (
    <Stack>
      <Stack.Screen
        name="tasks"
        options={{
          title: 'SynCollab Tasks',
          headerRight: () => (
            <Pressable style={styles.button} onPress={confirmSignOut} hitSlop={8}>
              <Text style={styles.buttonText}>Sign out</Text>
            </Pressable>
          ),
        }}
      />
      <Stack.Screen name="task/new" options={{ title: 'New Task' }} />
      <Stack.Screen name="task/[id]" options={{ title: 'Task' }} />
      <Stack.Screen name="settings" options={{ title: 'Dev Settings' }} />
      <Stack.Screen name="(comment)/comment" options={{ title: 'Comments' }} />
    </Stack>
  );
}

const styles = {
  button: {
    backgroundColor: '#ff0000',
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: 10,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
  },
};
