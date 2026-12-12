import { useSyncExternalStore } from 'react';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';

type NetworkSnapshot = { offline: boolean; checked: boolean };
const listeners = new Set<() => void>();
let snapshot: NetworkSnapshot = { offline: false, checked: false };
let started = false;

function publish(state: NetInfoState) {
  snapshot = {
    offline: state.isConnected === false || state.isInternetReachable === false,
    checked: true,
  };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    // Initial status check plus one shared live listener for the whole app.
    NetInfo.fetch().then(publish).catch(() => {
      snapshot = { ...snapshot, checked: true };
      listeners.forEach((notify) => notify());
    });
    NetInfo.addEventListener(publish);
  }
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return snapshot;
}

/** One shared NetInfo listener keeps feed and Reels status in sync. */
export function useNetworkStatus() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
