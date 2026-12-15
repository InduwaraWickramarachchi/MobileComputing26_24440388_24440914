import NetInfo from '@react-native-community/netinfo';
import { store } from '../store';
import { setOnline } from '../store/syncSlice';
import { syncNow } from './syncEngine';
import { AppState } from 'react-native';

export function startConnectivityTrigger() {
  const unsubNet = NetInfo.addEventListener(state => {
    const online = !!state.isConnected && state.isInternetReachable !== false;
    const wasOnline = store.getState().sync.isOnline;
    store.dispatch(setOnline(online));
    if (online && !wasOnline) syncNow();
  });

  const appSub = AppState.addEventListener('change', s => {
    if (s === 'active') syncNow();
  });

  return () => {
    unsubNet();
    appSub.remove();
  };
}
