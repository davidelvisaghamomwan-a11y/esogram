/**
 * Bright create flow: keep the screen at maximum brightness while the picker,
 * crop, filter/edit, editor and caption pages are open.
 *
 * Android: `setBrightnessAsync` changes only this app's window brightness. The
 * phone's system setting is never written. Leaving the create flow calls
 * `restoreSystemBrightnessAsync`, so the user's own brightness returns exactly.
 * iOS: the original level is read once and written back on release.
 * Minimising and returning re-applies the boost while a hold is active.
 */
import * as Brightness from 'expo-brightness';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

let holds = 0;
let applied = false;
let session = 0;
let iosOriginal: number | null = null;
let listenerBound = false;

function bindAppState() {
  if (listenerBound || Platform.OS === 'web') return;
  listenerBound = true;
  AppState.addEventListener('change', (state) => {
    if (state === 'active' && holds > 0) void applyMax();
  });
}

async function applyMax() {
  if (Platform.OS === 'web') return;
  try {
    if (!(await Brightness.isAvailableAsync())) return;
    if (holds <= 0) return;
    await Brightness.setBrightnessAsync(1);
    applied = true;
  } catch { /* Brightness is optional; editing still works. */ }
}

async function acquire(isFirst: boolean) {
  bindAppState();
  const mySession = ++session;
  if (isFirst && Platform.OS === 'ios' && iosOriginal === null) {
    try { iosOriginal = await Brightness.getBrightnessAsync(); } catch { /* Keep the default restore value. */ }
  }
  if (session !== mySession || holds === 0) return;
  await applyMax();
}

async function release() {
  if (Platform.OS === 'web') return;
  session += 1;
  if (!applied) return;
  applied = false;
  try {
    if (Platform.OS === 'android') {
      // Drops the window override; the system brightness was never changed.
      await Brightness.restoreSystemBrightnessAsync();
    } else {
      const original = iosOriginal;
      iosOriginal = null;
      await Brightness.setBrightnessAsync(original ?? 0.5);
    }
  } catch { /* Nothing else to restore. */ }
}

/** Hold maximum brightness for one mounted create-flow screen. Idempotent release. */
export function acquireCreateFlowBrightness(): () => void {
  if (Platform.OS === 'web') return () => {};
  holds += 1;
  const isFirst = holds === 1;
  void acquire(isFirst);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds = Math.max(0, holds - 1);
    if (holds === 0) void release();
  };
}

/** React hook form: boost on mount, restore when the last create screen closes. */
export function useCreateFlowBrightness(): void {
  useEffect(() => acquireCreateFlowBrightness(), []);
}
