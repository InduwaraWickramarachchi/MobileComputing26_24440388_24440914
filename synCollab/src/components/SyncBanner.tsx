import { useHeaderHeight } from 'expo-router/react-navigation';
import {
  CheckCircleIcon,
  CloudArrowUpIcon,
  CloudSlashIcon,
  WifiHighIcon,
} from 'phosphor-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Platform, Pressable, StyleSheet, Text } from 'react-native';
import { theme } from '../constants/theme';
import { useAppSelector } from '../store';
import { syncNow } from '../sync/syncEngine';

type Kind = 'offline' | 'syncing' | 'pending' | 'synced' | 'backOnline';

const FLASH_MS = 2000; // how long the "done" message stays up
const plural = (n: number) => `${n} change${n === 1 ? '' : 's'}`;

const COLORS: Record<Kind, string> = {
  offline: theme.colors.rose,
  syncing: theme.colors.primary,
  pending: theme.statusColors.priority.medium,
  synced: theme.statusColors.priority.low,
  backOnline: theme.statusColors.priority.low,
};

export function SyncBanner() {
  const { isOnline, isSyncing, pendingCount, dataMode } = useAppSelector(s => s.sync);
  const headerHeight = useHeaderHeight();

  // The "live" state. Background polls with nothing to push don't show anything.
  let live: Kind | null = null;
  if (!isOnline) live = 'offline';
  else if (dataMode === 'offline-first' && pendingCount > 0)
    live = isSyncing ? 'syncing' : 'pending';

  // When the live state clears, flash a short success message.
  const [prevLive, setPrevLive] = useState<Kind | null>(live);
  const [flash, setFlash] = useState<Kind | null>(null);
  if (live !== prevLive) {
    setPrevLive(live);
    if (live) setFlash(null);
    else setFlash(prevLive === 'offline' ? 'backOnline' : 'synced');
  }

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(t);
  }, [flash]);

  const wanted = live ?? flash;

  // Keep showing the last message while the banner slides out.
  const [shown, setShown] = useState<Kind | null>(wanted);
  if (wanted && wanted !== shown) setShown(wanted);

  const [anim] = useState(() => new Animated.Value(wanted ? 1 : 0));
  const [translateY] = useState(() =>
    anim.interpolate({ inputRange: [0, 1], outputRange: [-20, 0] }),
  );
  useEffect(() => {
    if (wanted) {
      Animated.spring(anim, { toValue: 1, useNativeDriver: true, bounciness: 6 }).start();
    } else {
      Animated.timing(anim, { toValue: 0, duration: 200, useNativeDriver: true }).start(
        ({ finished }) => finished && setShown(null),
      );
    }
  }, [wanted, anim]);

  if (!shown) return null;

  // On iOS the screen extends under the navigation header; on Android it starts below it.
  const top = (Platform.OS === 'ios' ? headerHeight : 0) + 8;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          top,
          opacity: anim,
          transform: [{ translateY }],
        },
      ]}
    >
      <Pressable
        disabled={shown !== 'pending'}
        onPress={() => syncNow()}
        style={({ pressed }) => [
          styles.banner,
          { backgroundColor: COLORS[shown] },
          pressed && { opacity: 0.85 },
        ]}
        accessibilityRole={shown === 'pending' ? 'button' : 'text'}
        accessibilityLiveRegion="polite"
      >
        <Icon kind={shown} />
        <Text style={styles.text} numberOfLines={2}>
          {message(shown, pendingCount)}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

function message(kind: Kind, pending: number) {
  switch (kind) {
    case 'offline':
      return pending > 0
        ? `You're offline · ${plural(pending)} waiting`
        : "You're offline · changes save on this phone";
    case 'syncing':
      return `Syncing ${plural(pending)}…`;
    case 'pending':
      return `${plural(pending)} waiting to sync · Tap to retry`;
    case 'synced':
      return 'All changes synced';
    case 'backOnline':
      return 'Back online';
  }
}

function Icon({ kind }: { kind: Kind }) {
  const props = { size: 18, color: theme.colors.textWhite, weight: 'bold' as const };
  switch (kind) {
    case 'offline':
      return <CloudSlashIcon {...props} />;
    case 'syncing':
      return <ActivityIndicator size="small" color={theme.colors.textWhite} />;
    case 'pending':
      return <CloudArrowUpIcon {...props} />;
    case 'synced':
      return <CheckCircleIcon {...props} />;
    case 'backOnline':
      return <WifiHighIcon {...props} />;
  }
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 100,
    elevation: 6, // Android: draw above the list
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: theme.radius.md,
    // floating shadow
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  text: {
    flex: 1,
    color: theme.colors.textWhite,
    fontSize: theme.fonts.size.caption,
    fontWeight: theme.fonts.weight.semibold,
  },
});
