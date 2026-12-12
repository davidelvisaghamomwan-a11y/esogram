import { useEffect, useState } from 'react';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';

/**
 * Starts with an initial reachability check, then follows live connectivity
 * changes. Unknown reachability is not treated as offline until NetInfo says
 * the device is disconnected or the internet is unreachable.
 */
export function useNetworkStatus() {
  const [offline, setOffline] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let active = true;
    const apply = (state: NetInfoState) => {
      if (!active) return;
      setOffline(state.isConnected === false || state.isInternetReachable === false);
      setChecked(true);
    };

    NetInfo.fetch().then(apply).catch(() => {
      if (active) setChecked(true);
    });
    const unsubscribe = NetInfo.addEventListener(apply);

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return { offline, checked };
}
