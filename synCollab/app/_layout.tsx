import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { AuthProvider, useAuthentication } from '../src/auth/AuthProvider';
import { migrate } from '../src/db/migrate';
import { Provider } from 'react-redux';
import { store, useAppSelector } from '../src/store';
import { startConnectivityTrigger } from '../src/sync/connectivity';
import { syncNow } from '../src/sync/syncEngine';
import { startUpdates } from '../src/sync/updates';

export default function RootLayout() {
  const [dbReady, setDbReady] = useState(false);
  useEffect(() => {
    migrate().then(() => setDbReady(true));
  }, []);
  if (!dbReady) return <Loading />;

  return (
    <Provider store={store}>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </Provider>
  );
}

function RootNavigator() {
  const { session, loading } = useAuthentication();

  useEffect(() => {
    if (!session) return;
    const stop = startConnectivityTrigger();
    syncNow(); // sync in when app starts
    return stop; // stop when signs out
  }, [session]);

  const updateMode = useAppSelector(s => s.sync.updateMode);
  useEffect(() => {
    if (!session) return;
    return startUpdates(updateMode);
  }, [session, updateMode]);

  if (loading) return <Loading />;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Protected guard={!session}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}

const Loading = () => (
  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
    <ActivityIndicator size="large" />
  </View>
);
