import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { CloudCheckIcon, CloudSlashIcon } from 'phosphor-react-native';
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
import {
  CommentWithAuthor,
  getCommentsWithAuthorsByTaskId,
  getUserName,
} from '../../../src/db/comments';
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

const formatDate = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—');

export default function TaskScreen() {
  const [task, setTask] = useState<Task | null | undefined>(undefined);
  const [comments, setComments] = useState<CommentWithAuthor[]>([]);
  const [creatorName, setCreatorName] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const { id } = useLocalSearchParams<{ id: string }>();
  const dataVersion = useAppSelector(s => s.sync.dataVersion);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      getTaskById(id)
        .then(async result => {
          const name = result?.creator_id ? await getUserName(result.creator_id) : null;
          if (!active) return;
          setTask(result);
          setCreatorName(name);
        })
        .catch(() => {
          if (active) setTask(null);
        });

      getCommentsWithAuthorsByTaskId(id)
        .then(result => {
          if (active) setComments(result);
        })
        .catch(error => {
          console.error('Could not load comments:', error);
          if (active) setComments([]);
        });

      return () => {
        active = false;
      };
      // dataVersion: reload when a sync brings in changes
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id, dataVersion]),
  );

  // Android back button: cancel editing instead of leaving the screen.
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
    return <ActivityIndicator style={{ flex: 1 }} size="large" color={theme.colors.primary} />;
  }

  if (!task || task.deleted) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Not found' }} />
        <Text style={styles.muted}>This task doesn&apos;t exist or was deleted.</Text>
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

          {isUnsynced(task) ? (
            <View style={[styles.badge, styles.unsyncedBadge]}>
              <CloudSlashIcon size={12} color={theme.colors.rose} />
              <Text style={[styles.badgeText, { color: theme.colors.rose }]}>Not synced</Text>
            </View>
          ) : (
            <View style={[styles.badge, styles.syncedBadge]}>
              <CloudCheckIcon size={12} color={theme.statusColors.priority.low} />
            </View>
          )}
        </View>

        <Text style={styles.sectionLabel}>Title</Text>
        <Text style={styles.body}>{task.title}</Text>
        <Text style={styles.sectionLabel}>Description</Text>
        <Text style={task.description ? styles.body : styles.muted}>
          {task.description || 'No description.'}
        </Text>

        <Text style={styles.sectionLabel}>Details</Text>

        <View>
          <Row label="Created by" value={creatorName ?? 'Unknown user'} />
          <Row label="Created" value={formatDate(task.created_at)} />
          <Row label="Last edited" value={formatDate(task.client_updated_at)} />
          <Row label="Last synced" value={formatDate(task.updated_at)} />
        </View>

        {/* Comments section */}
        <Text style={styles.sectionLabel}>Comments</Text>

        {comments.length === 0 ? (
          <Text style={styles.muted}>No comments yet.</Text>
        ) : (
          <View style={styles.commentsList}>
            {comments.map(comment => (
              <View key={comment.id} style={styles.commentItem}>
                <View style={styles.commentHeader}>
                  <Text style={styles.authorName}>{comment.author_name}</Text>

                  <Text style={styles.commentDate}>{formatDate(comment.created_at)}</Text>
                </View>

                <Text style={styles.commentContent}>{comment.content}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Action buttons */}
        <View style={styles.buttonContainer}>
          <Pressable
            style={styles.commentsButton}
            onPress={() =>
              router.push({
                pathname: '/(app)/(comment)/comment',
                params: { taskId: task.id },
              })
            }
          >
            <Text style={styles.commentsButtonText}>Add Comments</Text>
          </Pressable>

          <Pressable style={styles.editButton} onPress={() => setEditing(true)}>
            <Text style={styles.editButtonText}>Edit Task</Text>
          </Pressable>

          <Pressable style={styles.deleteButton} onPress={handleDelete}>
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
  syncedBadge: {
    backgroundColor: theme.statusColors.priority.low + '22',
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
  commentsList: {
    gap: 12,
  },
  commentItem: {
    backgroundColor: theme.backgrounds.lightGray,
    padding: 12,
    borderRadius: theme.radius.xxs,
  },
  commentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 4,
    marginBottom: 8,
  },
  authorName: {
    fontSize: theme.fonts.size.caption,
    fontWeight: theme.fonts.weight.semibold,
    color: theme.colors.text,
  },
  commentDate: {
    fontSize: theme.fonts.size.small,
    color: theme.colors.textLight,
  },
  commentContent: {
    fontSize: theme.fonts.size.body,
    color: theme.colors.text,
    lineHeight: 21,
  },
  buttonContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 24,
  },
  commentsButton: {
    flex: 1,
    backgroundColor: theme.colors.primary + '15',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: theme.radius.xxs,
    alignItems: 'center',
  },
  commentsButtonText: {
    color: theme.colors.primary,
    fontSize: 11,
    fontWeight: theme.fonts.weight.semibold,
    textAlign: 'center',
  },
  editButton: {
    flex: 1,
    backgroundColor: theme.colors.primary,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: theme.radius.xxs,
    alignItems: 'center',
  },
  editButtonText: {
    color: theme.colors.textWhite,
    fontSize: 11,
    fontWeight: theme.fonts.weight.semibold,
  },
  deleteButton: {
    flex: 1,
    backgroundColor: theme.colors.rose,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: theme.radius.xxs,
    alignItems: 'center',
  },
  deleteButtonText: {
    color: theme.colors.textWhite,
    fontSize: 11,
    fontWeight: theme.fonts.weight.semibold,
  },
});
