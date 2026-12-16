
import { Stack, router } from 'expo-router';
import { Pressable } from 'react-native';
import { Gear } from 'phosphor-react-native';

export default function AppLayout() {
  return (
    <Stack>
      <Stack.Screen
        name="tasks"
        options={{
          title: 'SynCollab Tasks',
          headerRight: () => (
            <Pressable
              onPress={() => router.push('/settings')}
              hitSlop={10}
              style={{ padding: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Open settings"
            >
              <Gear size={24} color="#000000" weight="regular" />
            </Pressable>
          ),
        }}
      />

      <Stack.Screen name="task/new" options={{ title: 'New Task' }} />
      <Stack.Screen name="task/[id]" options={{ title: 'Task' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      <Stack.Screen name="(comment)/comment" options={{ title: 'Comments' }} />
    </Stack>
  );
}
