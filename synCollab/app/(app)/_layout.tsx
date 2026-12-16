
import { Stack, router } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { UserCircle, Gear, SignOut } from 'phosphor-react-native';
import { signOut } from '../../src/auth/AuthProvider';
import { syncNow } from '../../src/sync/syncEngine';
import { store } from '../../src/store';
import { resetLocalData } from '../../src/db/client';
import {
  bumpDataVersion,
  setPendingCount,
} from '../../src/store/syncSlice';

export default function AppLayout() {
  const [menuVisible, setMenuVisible] = useState(false);

  const completeSignOut = async () => {
    const { error } = await signOut();

    if (error) {
      Alert.alert('Sign out failed', error);
      return;
    }

    try {
      await resetLocalData();
      store.dispatch(setPendingCount(0));
      store.dispatch(bumpDataVersion());
    } catch (error) {
      Alert.alert(
        'Local data cleanup failed',
        error instanceof Error ? error.message : 'Could not clear local data.',
      );
    }
  };

  const handleSignOut = async () => {
    setMenuVisible(false);

    await syncNow();

    const { pendingCount } = store.getState().sync;

    if (pendingCount > 0) {
      Alert.alert(
        'Sign out',
        `${pendingCount} changes haven't synced and will be lost. Sign out anyway?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Sign out',
            style: 'destructive',
            onPress: completeSignOut,
          },
        ],
      );
    } else {
      await completeSignOut();
    }
  };

  return (
    <>
      <Stack>
        <Stack.Screen
          name="tasks"
          options={{
            title: 'SynCollab Tasks',
            headerRight: () => (
              <Pressable
                onPress={() => setMenuVisible(true)}
                hitSlop={10}
                style={{ padding: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Open profile menu"
              >
                <UserCircle size={26} color="#000000" weight="regular" />
              </Pressable>
            ),
          }}
        />

        <Stack.Screen name="task/new" options={{ title: 'New Task' }} />
        <Stack.Screen name="task/[id]" options={{ title: 'Task' }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        <Stack.Screen name="(comment)/comment" options={{ title: 'Comments' }} />
      </Stack>

      <Modal
        visible={menuVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuVisible(false)}
      >
        <Pressable
          style={styles.overlay}
          onPress={() => setMenuVisible(false)}
        >
          <View style={styles.menu}>
            <Pressable
              style={styles.menuItem}
              onPress={() => {
                setMenuVisible(false);
                router.push('/settings');
              }}
            >
              <Gear size={20} color="#333333" />
              <Text style={styles.menuText}>Settings</Text>
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              style={styles.menuItem}
              onPress={handleSignOut}
            >
              <SignOut size={20} color="#D32F2F" />
              <Text style={[styles.menuText, styles.signOutText]}>
                Sign out
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.08)',
  },
  menu: {
    position: 'absolute',
    top: 55,
    right: 12,
    width: 180,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingVertical: 6,
    elevation: 6,
    shadowColor: '#000000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 15,
    gap: 12,
  },
  menuText: {
    fontSize: 15,
    color: '#333333',
    fontWeight: '500',
  },
  signOutText: {
    color: '#D32F2F',
  },
  divider: {
    height: 1,
    backgroundColor: '#EEEEEE',
    marginHorizontal: 12,
  },
});
