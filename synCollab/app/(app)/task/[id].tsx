
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { CloudSlashIcon } from 'phosphor-react-native';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { isUnsynced } from '../../../src/components/TaskCard';
import { theme } from '../../../src/constants/theme';
import { Task, TaskPriority, TaskStatus } from '../../../src/types/types';
import { useCallback, useEffect, useState } from 'react';
import { deleteTask, getTaskById, updateTask } from '../../../src/db/tasks';
import { TaskFormValues, EditTask } from '../../../src/components/EditTask';
import { syncAfterLocalWrite } from '../../../src/sync/syncEngine';
import { useAppSelector } from '../../../src/store';

const PRIORITY_LABEL: Record<TaskPriority, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

const STATUS_LABEL: Record<TaskStatus, string> = {
  pending: 'Pending',
  in_progress: 'In Progress',
  completed: 'Completed',
};

const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString() : '—';

export default function TaskScreen() {
  const [task, setTask] = useState<Task | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const { id } = useLocalSearchParams<{ id: string }>();
  const dataVersion = useAppSelector(s => s.sync.dataVersion); // changes after a sync

  useFocusEffect(
    useCallback(() => {
      getTaskById(id)
        .then(setTask)
        .catch(() => setTask(null));
      // dataVersion: reload when a sync brings in changes (e.g. a teammate edited this task)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id, dataVersion]),
  );

  // Android back button: while editing, cancel the edit instead of leaving the screen.
  useEffect(() => {
    if (!editing) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setEditing(false);
      return true;
    });
    return () => sub.remove();
  }, [editing]);

  const handleSave = async (values: TaskFormValues) => {
    if (!task) return;
    const updated = await updateTask(task, values);
    syncAfterLocalWrite();
    setTask(updated);
    setEditing(false);
  };

  const handleDelete = async () => {
    Alert.alert('Delete Task', 'Are you sure you want to delete this task?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            if (!task) return;
            await deleteTask(task);
            syncAfterLocalWrite();
            router.back();
          } catch (error) {
            Alert.alert(
              'Could not delete task',
              error instanceof Error ? error.message : 'Something went wrong',
            );
          }
        },
      },
    ]);
  };

  if (task === undefined) {
    return (
      <ActivityIndicator
        style={{ flex: 1 }}
        size="large"
        color={theme.colors.primary}
      />
    );
  }

  if (!task || task.deleted) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Not found' }} />
        <Text style={styles.muted}>
          This task doesn't exist or was deleted.
        </Text>
      </View>
    );
  }

  if (editing) {
    return (
      <>
        <Stack.Screen options={{ title: 'Edit Task' }} />
        <EditTask
          initial={task}
          showStatus
          submitLabel="Save changes"
          onSubmit={handleSave}
          onCancel={() => setEditing(false)}
        />
      </>
    );
  }

  const priorityColor = theme.statusColors.priority[task.priority];
  const statusColor = theme.statusColors.taskStatus[task.status];

  return (
    <ScrollView
  style={styles.screen}
  contentContainerStyle={styles.content}
  contentInsetAdjustmentBehavior="automatic"
>
      <Stack.Screen options={{ title: task.title }} />

      <View style={styles.card}>
        <View style={styles.badges}>
          <View style={[styles.badge, { backgroundColor: statusColor + '22' }]}>
            <Text style={[styles.badgeText, { color: statusColor }]}>
              {STATUS_LABEL[task.status]}
            </Text>
          </View>

          <View style={[styles.badge, { backgroundColor: priorityColor + '22' }]}>
            <Text style={[styles.badgeText, { color: priorityColor }]}>
              {PRIORITY_LABEL[task.priority]} priority
            </Text>
          </View>

          {isUnsynced(task) && (
            <View style={[styles.badge, styles.unsyncedBadge]}>
              <CloudSlashIcon size={12} color={theme.colors.rose} />
              <Text style={[styles.badgeText, { color: theme.colors.rose }]}>
                Not synced
              </Text>
            </View>
          )}
        </View>

        <Text style={styles.sectionLabel}>Description</Text>
        <Text style={task.description ? styles.body : styles.muted}>
          {task.description || 'No description.'}
        </Text>

        <Text style={styles.sectionLabel}>Details</Text>

        <View>
          <Row label="Created by" value={task.creator_id ?? '—'} />
          <Row label="Created" value={formatDate(task.created_at)} />
          <Row label="Last edited" value={formatDate(task.client_updated_at)} />
          <Row label="Last synced" value={formatDate(task.updated_at)} />
        </View>

        {/* View Comments button */}
        <Pressable
          style={styles.commentsButton}
          onPress={() =>
            router.push({
              pathname: '/(app)/(comment)/comment',
              params: { taskId: task.id },
            })
          }
        >
          <Text style={styles.commentsButtonText}>View Comments</Text>
        </Pressable>

        {/* Edit and Delete buttons */}
        <View style={styles.buttonContainer}>
          <Pressable
            style={styles.editButton}
            onPress={() => setEditing(true)}
          >
            <Text style={styles.editButtonText}>Edit Task</Text>
          </Pressable>

          <Pressable
            style={styles.deleteButton}
            onPress={handleDelete}
          >
            <Text style={styles.deleteButtonText}>Delete Task</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.backgrounds.lightGray,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: theme.backgrounds.white,
    borderRadius: theme.radius.md,
    padding: 16,
    paddingBottom: 24,
    shadowColor: theme.colors.dark,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  title: {
    fontSize: theme.fonts.size.title,
    fontWeight: theme.fonts.weight.bold,
    color: theme.colors.text,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  unsyncedBadge: {
    backgroundColor: theme.colors.rose + '22',
  },
  badgeText: {
    fontSize: theme.fonts.size.small,
    fontWeight: theme.fonts.weight.semibold,
  },
  sectionLabel: {
    marginTop: 24,
    marginBottom: 8,
    fontSize: theme.fonts.size.small,
    fontWeight: theme.fonts.weight.semibold,
    color: theme.colors.textLight,
    textTransform: 'uppercase',
  },
  body: {
    fontSize: theme.fonts.size.body,
    color: theme.colors.text,
    lineHeight: 22,
  },
  muted: {
    fontSize: theme.fonts.size.body,
    color: theme.colors.textLight,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.gray,
  },
  rowLabel: {
    fontSize: theme.fonts.size.caption,
    color: theme.colors.darkLight,
  },
  rowValue: {
    fontSize: theme.fonts.size.caption,
    color: theme.colors.text,
  },
  editButton: {
    backgroundColor: theme.colors.primary,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: theme.radius.xxs,
  },
  editButtonText: {
    color: theme.colors.textWhite,
    fontSize: theme.fonts.size.caption,
    fontWeight: theme.fonts.weight.semibold,
  },
  deleteButton: {
    backgroundColor: theme.colors.rose,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: theme.radius.xxs,
  },
  deleteButtonText: {
    color: theme.colors.textWhite,
    fontSize: theme.fonts.size.caption,
    fontWeight: theme.fonts.weight.semibold,
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 24,
  },
  commentsButton: {
    backgroundColor: theme.colors.primary + '15',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: theme.radius.xxs,
    alignItems: 'center',
    marginTop: 24,
    width: '100%',
  },
  commentsButtonText: {
    color: theme.colors.primary,
    fontSize: theme.fonts.size.caption,
    fontWeight: theme.fonts.weight.semibold,
  },
});
