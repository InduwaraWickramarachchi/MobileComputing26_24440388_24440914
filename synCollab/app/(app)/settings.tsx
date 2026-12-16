
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useAuthentication, signOut } from '../../src/auth/AuthProvider';
import { db, resetLocalData } from '../../src/db/client';
import { syncNow } from '../../src/sync/syncEngine';
import {
  DataMode,
  UpdateMode,
  setDataMode,
  setUpdateMode,
  setPendingCount,
  bumpDataVersion,
} from '../../src/store/syncSlice';
import { store, useAppDispatch, useAppSelector } from '../../src/store';

const dataModes: { value: DataMode; label: string; description: string }[] = [
  {
    value: 'offline-first',
    label: 'Offline-first',
    description: 'Save changes locally and sync when online.',
  },
  {
    value: 'online-only',
    label: 'Online-only',
    description: 'Require an internet connection to work.',
  },
];

const updateModes: { value: UpdateMode; label: string }[] = [
  { value: 'realtime', label: 'Realtime' },
  { value: 'poll-5s', label: 'Every 5 seconds' },
  { value: 'poll-15s', label: 'Every 15 seconds' },
  { value: 'poll-30s', label: 'Every 30 seconds' },
];

export default function SettingsScreen() {
  const dispatch = useAppDispatch();
  const { session } = useAuthentication();

  const {
    dataMode,
    updateMode,
    lastSyncedAt,
    pendingCount,
    isSyncing,
  } = useAppSelector(state => state.sync);

  const [working, setWorking] = useState(false);

  const user = session?.user;
  const userName =
    user?.user_metadata?.name ||
    user?.user_metadata?.full_name ||
    'User';
  const email = user?.email || 'No email available';

  const handleSync = async () => {
    if (isSyncing || working) return;

    setWorking(true);
    try {
      await syncNow();
    } catch (error) {
      Alert.alert(
        'Sync failed',
        error instanceof Error ? error.message : 'Could not sync your changes.',
      );
    } finally {
      setWorking(false);
    }
  };

  const handleClearMetrics = () => {
    Alert.alert(
      'Clear metrics',
      'Are you sure you want to delete all locally stored performance metrics?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear metrics',
          style: 'destructive',
          onPress: async () => {
            try {
              await db.runAsync('DELETE FROM metrics');
              Alert.alert('Success', 'Metrics cleared successfully.');
            } catch (error) {
              Alert.alert(
                'Error',
                error instanceof Error ? error.message : 'Could not clear metrics.',
              );
            }
          },
        },
      ],
    );
  };

  const handleResetLocalData = () => {
    Alert.alert(
      'Reset local data',
      `This will permanently delete all locally stored tasks, comments, users, pending changes, metadata and metrics. ${
        pendingCount > 0
          ? `You currently have ${pendingCount} unsynced changes. They will be lost.`
          : 'This action cannot be undone.'
      }`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset data',
          style: 'destructive',
          onPress: async () => {
            try {
              await resetLocalData();
              dispatch(setPendingCount(0));
              dispatch(bumpDataVersion());
              Alert.alert('Success', 'Local data has been reset.');
            } catch (error) {
              Alert.alert(
                'Reset failed',
                error instanceof Error ? error.message : 'Could not reset local data.',
              );
            }
          },
        },
      ],
    );
  };

  const handleSignOut = async () => {
    if (working) return;

    setWorking(true);
    try {
      await syncNow();
    } catch {
      // Continue to the confirmation, showing any remaining pending changes.
    }

    const currentPendingCount = store.getState().sync.pendingCount;
    setWorking(false);

    Alert.alert(
      'Sign out',
      currentPendingCount > 0
        ? `${currentPendingCount} changes haven't synced and will be lost. Sign out anyway?`
        : 'Are you sure you want to sign out?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign out',
          style: 'destructive',
          onPress: async () => {
            const { error } = await signOut();

            if (error) {
              Alert.alert('Sign out failed', error);
              return;
            }

            await resetLocalData();
            dispatch(setPendingCount(0));
            dispatch(bumpDataVersion());
          },
        },
      ],
    );
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      <Text style={styles.subtitle}>
        Manage your app preferences and synchronization.
      </Text>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Data preferences</Text>

        {dataModes.map(mode => (
          <Pressable
            key={mode.value}
            style={[
              styles.option,
              dataMode === mode.value && styles.selectedOption,
            ]}
            onPress={() => dispatch(setDataMode(mode.value))}
          >
            <View style={styles.optionText}>
              <Text style={styles.optionTitle}>{mode.label}</Text>
              <Text style={styles.description}>{mode.description}</Text>
            </View>
            <View style={styles.radio}>
              {dataMode === mode.value && <View style={styles.radioSelected} />}
            </View>
          </Pressable>
        ))}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Update preferences</Text>

        {updateModes.map(mode => (
          <Pressable
            key={mode.value}
            style={[
              styles.option,
              updateMode === mode.value && styles.selectedOption,
            ]}
            onPress={() => dispatch(setUpdateMode(mode.value))}
          >
            <Text style={styles.optionTitle}>{mode.label}</Text>
            <View style={styles.radio}>
              {updateMode === mode.value && <View style={styles.radioSelected} />}
            </View>
          </Pressable>
        ))}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Synchronization</Text>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Last synced</Text>
          <Text style={styles.infoValue}>
            {lastSyncedAt
              ? new Date(lastSyncedAt).toLocaleString()
              : 'Not synced yet'}
          </Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Pending changes</Text>
          <Text style={styles.infoValue}>{pendingCount}</Text>
        </View>

        <Pressable
          style={[styles.primaryButton, (isSyncing || working) && styles.disabled]}
          onPress={handleSync}
          disabled={isSyncing || working}
        >
          {isSyncing || working ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.primaryButtonText}>Sync now</Text>
          )}
        </Pressable>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Developer tools</Text>

        <Pressable style={styles.dangerButton} onPress={handleResetLocalData}>
          <Text style={styles.dangerButtonText}>Reset local data</Text>
        </Pressable>

        <Pressable style={styles.secondaryButton} onPress={handleClearMetrics}>
          <Text style={styles.secondaryButtonText}>Clear metrics</Text>
        </Pressable>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Account</Text>

        <View style={styles.accountInfo}>
          <Text style={styles.infoLabel}>Name</Text>
          <Text style={styles.accountValue}>{userName}</Text>
        </View>

        <View style={styles.accountInfo}>
          <Text style={styles.infoLabel}>Email</Text>
          <Text style={styles.accountValue}>{email}</Text>
        </View>

        <Pressable style={styles.dangerButton} onPress={handleSignOut}>
          <Text style={styles.dangerButtonText}>Sign out</Text>
        </Pressable>
      </View>

      <Pressable style={styles.backButton} onPress={() => router.back()}>
        <Text style={styles.backButtonText}>Back to tasks</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F6FA',
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  subtitle: {
    color: '#777',
    fontSize: 14,
    marginBottom: 18,
  },
  section: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#222',
    marginBottom: 14,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 8,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#EEEEEE',
  },
  selectedOption: {
    borderColor: '#3975D7',
    backgroundColor: '#F0F5FF',
  },
  optionText: {
    flex: 1,
    marginRight: 12,
  },
  optionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#333',
  },
  description: {
    fontSize: 12,
    color: '#777',
    marginTop: 4,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#3975D7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#3975D7',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
    gap: 12,
  },
  infoLabel: {
    fontSize: 14,
    color: '#777',
  },
  infoValue: {
    fontSize: 14,
    color: '#333',
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'right',
  },
  primaryButton: {
    backgroundColor: '#3975D7',
    padding: 14,
    borderRadius: 9,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.6,
  },
  dangerButton: {
    backgroundColor: '#FFF0F0',
    padding: 13,
    borderRadius: 9,
    alignItems: 'center',
    marginTop: 8,
  },
  dangerButtonText: {
    color: '#D32F2F',
    fontSize: 14,
    fontWeight: '600',
  },
  secondaryButton: {
    backgroundColor: '#EEEEEE',
    padding: 13,
    borderRadius: 9,
    alignItems: 'center',
    marginTop: 10,
  },
  secondaryButtonText: {
    color: '#333',
    fontSize: 14,
    fontWeight: '600',
  },
  accountInfo: {
    marginBottom: 14,
  },
  accountValue: {
    color: '#333',
    fontSize: 15,
    fontWeight: '600',
    marginTop: 5,
  },
  backButton: {
    alignItems: 'center',
    padding: 14,
  },
  backButtonText: {
    color: '#3975D7',
    fontWeight: '600',
  },
});
