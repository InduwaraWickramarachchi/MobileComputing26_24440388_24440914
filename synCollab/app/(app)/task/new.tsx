import * as Crypto from 'expo-crypto';
import { router, Stack } from 'expo-router';
import {
  Alert,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { theme } from '../../../src/constants/theme';
import PrimaryTextInput from '../../../src/components/PrimaryTextInput';
import { useState } from 'react';
import { Task, TaskPriority } from '../../../src/types/types';
import { useAuthentication } from '../../../src/auth/AuthProvider';
import { useHeaderHeight } from 'expo-router/build/react-navigation/index.js';
import { createTask } from '../../../src/db/tasks';

const PRIORITIES: { label: string; value: TaskPriority }[] = [
  { label: 'Low', value: 'low' },
  { label: 'Medium', value: 'medium' },
  { label: 'High', value: 'high' },
];

export default function NewTaskScreen() {
  const { session } = useAuthentication();
  const headerHeight = useHeaderHeight();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!title.trim()) {
      Alert.alert('Missing Title', 'Please enter a title for the task.');
      return;
    }

    const now = new Date().toISOString();
    const task: Task = {
      id: Crypto.randomUUID(),
      title: title.trim(),
      description: description.trim() || null,
      priority,
      status: 'pending',
      creator_id: session?.user.id ?? null,
      assignee_id: null,
      created_at: now,
      client_updated_at: now,
      updated_at: null, // null = not synced yet; the server sets it on upload
      deleted: false,
    };
    setSaving(true);

    try {
      await createTask(task);
      router.back();
    } catch (e) {
      console.error('Error saving task:', e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
    >
      <Stack.Screen options={{ title: 'Create New Task' }} />

      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Text style={styles.label}>Title</Text>
        <PrimaryTextInput value={title} onChangeText={setTitle} placeholder="Task Title" />
        <Text style={styles.label}>Description</Text>
        <PrimaryTextInput
          value={description}
          onChangeText={setDescription}
          placeholder="Task Description"
          multiline
        />
        <Text style={styles.label}>Priority</Text>
        <View style={styles.chips}>
          {PRIORITIES.map(p => {
            const selected = priority === p.value;
            const color = theme.statusColors.priority[p.value];
            return (
              <Pressable
                key={p.value}
                onPress={() => setPriority(p.value)}
                style={[
                  styles.chip,
                  { borderColor: color },
                  selected && { backgroundColor: color },
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Text
                  style={[styles.chipText, { color: selected ? theme.colors.textWhite : color }]}
                >
                  {p.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={handleSave}
          disabled={saving}
          style={({ pressed }) => [styles.saveButton, (pressed || saving) && { opacity: 0.6 }]}
        >
          <Text style={styles.saveText}>Save Task</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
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
    marginBottom: 24,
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
});
