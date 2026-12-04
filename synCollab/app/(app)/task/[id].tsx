import { Stack, useLocalSearchParams } from 'expo-router';
import { CloudSlashIcon } from 'phosphor-react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { isUnsynced } from '../../../src/components/TaskCard';
import { theme } from '../../../src/constants/theme';
import { SAMPLE_TASKS } from '../../../src/data/sampleTasks';
import { TaskPriority, TaskStatus } from '../../../src/types/types';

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
  const { id } = useLocalSearchParams<{ id: string }>();

  // TODO: load from SQLite instead of sample data.
  const task = SAMPLE_TASKS.find(t => t.id === id && !t.deleted);

  if (!task) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Not found' }} />
        <Text style={styles.muted}>This task doesn&apos;t exist or was deleted.</Text>
      </View>
    );
  }

  const priorityColor = theme.statusColors.priority[task.priority];
  const statusColor = theme.statusColors.taskStatus[task.status];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: task.title }} />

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
            <Text style={[styles.badgeText, { color: theme.colors.rose }]}>Not synced</Text>
          </View>
        )}
      </View>

      <Text style={styles.sectionLabel}>Description</Text>
      <Text style={task.description ? styles.body : styles.muted}>
        {task.description || 'No description.'}
      </Text>

      <Text style={styles.sectionLabel}>Details</Text>
      <View style={styles.card}>
        <Row label="Created by" value={task.creator_id ?? '—'} />
        <Row label="Created" value={formatDate(task.created_at)} />
        <Row label="Last edited" value={formatDate(task.client_updated_at)} />
        <Row label="Last synced" value={formatDate(task.updated_at)} />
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
  card: {
    backgroundColor: theme.backgrounds.white,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 14,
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
});
