import { StyleSheet, View, Text, Pressable, FlatList, Alert } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { TaskCard } from '../../src/components/TaskCard';
import { PlusIcon } from 'phosphor-react-native';
import { theme } from '../../src/constants/theme';
import { useCallback, useMemo, useState } from 'react';
import { Task, TaskStatus } from '../../src/types/types';
import { StatusFilter } from '../../src/components/StatusFilter';
import { SyncBanner } from '../../src/components/SyncBanner';
import { getAllTasks } from '../../src/db/tasks';
import { useAppSelector } from '../../src/store';
import { syncNow } from '../../src/sync/syncEngine';

export default function TasksScreen() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [status, setStatus] = useState<TaskStatus | undefined>(undefined);
  const dataVersion = useAppSelector(s => s.sync.dataVersion); // changes after a sync

  useFocusEffect(
    useCallback(() => {
      getAllTasks().then(setTasks).catch(console.error);
      // dataVersion: reload when a sync pushes or pulls changes
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dataVersion]),
  );

  const visibleTasks = useMemo(
    () => tasks.filter(t => !t.deleted && (!status || t.status === status)),
    [tasks, status],
  );

  const [refreshing, setRefreshing] = useState(false);
  const isOnline = useAppSelector(s => s.sync.isOnline);

  const onRefresh = async () => {
    if (!isOnline) {
      Alert.alert('Offline', 'You can refresh when you are back online.');
      return;
    }
    setRefreshing(true);
    try {
      await syncNow();
      setTasks(await getAllTasks()); // reload even if nothing changed
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <View style={styles.container}>
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={<StatusFilter value={status} onChange={setStatus} />}
        data={visibleTasks}
        keyExtractor={t => t.id}
        renderItem={({ item }) => (
          <TaskCard task={item} onPress={t => router.push(`/task/${t.id}`)} />
        )}
        ListEmptyComponent={<Text style={styles.empty}>No tasks in this status.</Text>}
        contentContainerStyle={styles.listContent}
        refreshing={refreshing}
        onRefresh={onRefresh}
      />
      <Pressable
        onPress={() => router.push('/task/new')}
        style={({ pressed }) => [styles.plusButton, pressed && { opacity: 0.8 }]}
        accessibilityRole="button"
        accessibilityLabel="Add task"
      >
        <PlusIcon size={24} color={theme.colors.textWhite} weight="bold" />
      </Pressable>
      <SyncBanner />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 16,
    backgroundColor: theme.backgrounds.lightGray,
  },
  listContent: {
    paddingTop: 4,
    paddingBottom: 120,
  },
  empty: {
    textAlign: 'center',
    marginTop: 40,
    color: theme.colors.textLight,
    fontSize: theme.fonts.size.caption,
  },
  testCommentsButton: {
    backgroundColor: theme.colors.primary,
    padding: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginVertical: 12,
  },

  testCommentsText: {
    color: theme.colors.textWhite,
    fontWeight: '600',
    fontSize: 14,
  },
  plusButton: {
    position: 'absolute',
    bottom: 80,
    right: 20,
    backgroundColor: theme.colors.primary,
    borderRadius: 100,
    padding: 16,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
});
