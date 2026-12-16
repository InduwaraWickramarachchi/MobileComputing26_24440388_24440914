import { useHeaderHeight } from 'expo-router/react-navigation';
import { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { theme } from '../constants/theme';
import { TaskPriority, TaskStatus } from '../types/types';
import PrimaryTextInput from './PrimaryTextInput';

export type TaskFormValues = {
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: TaskStatus;
};

type TaskFormProps = {
  initial?: Partial<TaskFormValues>;
  submitLabel: string;
  showStatus?: boolean;
  onSubmit: (values: TaskFormValues) => Promise<void>;
  onCancel?: () => void;
};

const PRIORITIES: { label: string; value: TaskPriority }[] = [
  { label: 'Low', value: 'low' },
  { label: 'Medium', value: 'medium' },
  { label: 'High', value: 'high' },
];

const STATUSES: { label: string; value: TaskStatus }[] = [
  { label: 'Pending', value: 'pending' },
  { label: 'In Progress', value: 'in_progress' },
  { label: 'Completed', value: 'completed' },
];

export function EditTask({ initial, submitLabel, showStatus, onSubmit, onCancel }: TaskFormProps) {
  const headerHeight = useHeaderHeight();

  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [priority, setPriority] = useState<TaskPriority>(initial?.priority ?? 'medium');
  const [status, setStatus] = useState<TaskStatus>(initial?.status ?? 'pending');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    if (!title.trim()) {
      Alert.alert('Missing title', 'Please enter a title for the task.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim() || null,
        priority,
        status,
      });
    } catch (e) {
      Alert.alert('Could not save task', e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setSaving(false);
    }
  };

  return (
    // Keyboard handling differs per platform:
    // - iOS: the ScrollView itself adds room for the keyboard (automaticallyAdjustKeyboardInsets),
    //   so the layout doesn't shrink and the top fields stay reachable.
    // - Android (edge-to-edge): the window doesn't resize, so KeyboardAvoidingView adds padding.
    <KeyboardAvoidingView
      style={styles.screen}
      behavior="padding"
      enabled={Platform.OS === 'android'}
      keyboardVerticalOffset={headerHeight}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="interactive"
      >
        <Text style={styles.label}>Title</Text>
        <PrimaryTextInput value={title} onChangeText={setTitle} placeholder="What needs doing?" />

        <Text style={styles.label}>Description</Text>
        <PrimaryTextInput
          value={description}
          onChangeText={setDescription}
          placeholder="Add more detail (optional)"
          multiline
        />

        <Text style={styles.label}>Priority</Text>
        <View style={styles.chips}>
          {PRIORITIES.map(p => (
            <Chip
              key={p.value}
              label={p.label}
              color={theme.statusColors.priority[p.value]}
              selected={priority === p.value}
              onPress={() => setPriority(p.value)}
            />
          ))}
        </View>

        {showStatus && (
          <>
            <Text style={styles.label}>Status</Text>
            <View style={styles.chips}>
              {STATUSES.map(s => (
                <Chip
                  key={s.value}
                  label={s.label}
                  color={theme.statusColors.taskStatus[s.value]}
                  selected={status === s.value}
                  onPress={() => setStatus(s.value)}
                />
              ))}
            </View>
          </>
        )}

        <Pressable
          onPress={handleSubmit}
          disabled={saving}
          style={({ pressed }) => [styles.saveButton, (pressed || saving) && { opacity: 0.6 }]}
        >
          <Text style={styles.saveText}>{saving ? 'Saving…' : submitLabel}</Text>
        </Pressable>

        {onCancel && (
          <Pressable onPress={onCancel} disabled={saving} style={styles.cancelButton}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Chip({
  label,
  color,
  selected,
  onPress,
}: {
  label: string;
  color: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, { borderColor: color }, selected && { backgroundColor: color }]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      <Text style={[styles.chipText, { color: selected ? theme.colors.textWhite : color }]}>
        {label}
      </Text>
    </Pressable>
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
  label: {
    marginBottom: 6,
    marginTop: 8,
    fontSize: theme.fonts.size.small,
    fontWeight: theme.fonts.weight.semibold,
    color: theme.colors.darkLight,
    textTransform: 'uppercase',
  },
  chips: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  chip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: theme.radius.xs,
    borderWidth: 1.5,
    backgroundColor: theme.backgrounds.white,
  },
  chipText: {
    fontSize: theme.fonts.size.caption,
    fontWeight: theme.fonts.weight.semibold,
  },
  saveButton: {
    marginTop: 8,
    backgroundColor: theme.colors.primary,
    paddingVertical: 14,
    borderRadius: theme.radius.sm,
    alignItems: 'center',
  },
  saveText: {
    color: theme.colors.textWhite,
    fontSize: theme.fonts.size.body,
    fontWeight: theme.fonts.weight.semibold,
  },
  cancelButton: {
    marginTop: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  cancelText: {
    color: theme.colors.darkLight,
    fontSize: theme.fonts.size.body,
  },
});
