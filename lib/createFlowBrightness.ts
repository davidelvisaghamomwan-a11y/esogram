/**
 * Create-flow brightness with user control.
 *
 * The gallery picker and editor lift the screen only a little: the picker
 * starts at the user's brightness + 15%, capped at 55%. A user at 60% or more
 * gets no boost and keeps their own level. A remembered slider choice from an
 * earlier picker wins over the default lift.
 *
 * The user always wins. If the notification shade or Control Center opens, or
 * the system brightness changes while a create screen is open, Esogram drops
 * its override and follows the new brightness exactly. It does not snap back.
 *
 * Android: `setBrightnessAsync` changes only the Esogram window brightness.
 * The system setting is never written. iOS has no per-app brightness, so the
 * original level is read once and written back on exit.
 *
 * Leaving the flow restores the exact level from before the flow. If the user
 * changed brightness inside the flow, that level is kept instead.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Brightness from 'expo-brightness';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

export const PICKER_BRIGHTNESS_KEY = 'esogram.pickerBrightness';
export const PICKER_BRIGHTNESS_MIN = 0.2;
export const PICKER_BRIGHTNESS_MAX = 1;
/** Small lift for the picker and editor preview: user brightness + 15%. */
export const PICKER_BRIGHTNESS_BOOST = 0.15;
/** Highest automatic picker level. The user slider can still choose more. */
export const PICKER_BRIGHTNESS_CAP = 0.55;

let holds = 0;
let epoch = 0;
let listenerBound = false;
let savedPreference: number | null = null;
let preferenceLoaded = false;
let originalBrightness: number | null = null;
let systemAtOpen: number | null = null;
let targetLevel: number | null = null;
let currentLevel: number | null = null;
let lastApplied: number | null = null;
let userChangedInside = false;
let userUsedSystemSlider = false;
let yieldedToUser = false;
let suspended = false;
let removeBrightnessListener: { remove(): void } | null = null;
const levelListeners = new Set<(value: number) => void>();

function clampLevel(value: number): number {
  return Math.max(PICKER_BRIGHTNESS_MIN, Math.min(PICKER_BRIGHTNESS_MAX, value));
}

function emit(level: number) {
  currentLevel = level;
  for (const listener of levelListeners) {
    try { listener(level); } catch { /* A slider listener must not break brightness. */ }
  }
}

function rememberPreference(level: number) {
  savedPreference = clampLevel(level);
  preferenceLoaded = true;
  if (Platform.OS === 'web') return;
  AsyncStorage.setItem(PICKER_BRIGHTNESS_KEY, String(savedPreference)).catch(() => {});
}

async function readSystemBrightness(): Promise<number | null> {
  try {
    if (!(await Brightness.isAvailableAsync())) return null;
    if (Platform.OS === 'android' && typeof Brightness.getSystemBrightnessAsync === 'function') {
      return await Brightness.getSystemBrightnessAsync();
    }
    return await Brightness.getBrightnessAsync();
  } catch {
    return null;
  }
}

async function writeBrightness(level: number, token: number) {
  if (Platform.OS === 'web' || holds <= 0 || token !== epoch) return;
  try {
    if (!(await Brightness.isAvailableAsync())) return;
    if (holds <= 0 || token !== epoch) return;
    lastApplied = level;
    emit(level);
    await Brightness.setBrightnessAsync(level);
  } catch { /* Brightness is optional; editing still works. */ }
}

/**
 * Drop the app override so the phone's own brightness controls the screen.
 * Called when the notification shade / Control Center opens or the system
 * slider moves. Never re-applies the boost after this point.
 */
async function yieldToUser() {
  if (holds <= 0 || Platform.OS === 'web') return;
  epoch += 1;
  yieldedToUser = true;
  targetLevel = null;
  if (Platform.OS === 'android') {
    try { await Brightness.restoreSystemBrightnessAsync(); } catch { /* Already following system. */ }
  }
  const level = await readSystemBrightness();
  if (level !== null) {
    // Ignore the brightness callback caused by dropping our own override;
    // a later callback with a different value is the user's new choice.
    lastApplied = level;
    emit(level);
  }
}

/** The system brightness slider moved while a create screen is open. */
function onSystemBrightnessChanged(value: number) {
  if (holds <= 0 || suspended && !yieldedToUser) return;
  if (!Number.isFinite(value)) return;
  const level = clampLevel(value);
  if (lastApplied !== null && Math.abs(level - lastApplied) < 0.02) return;
  if (Math.abs(level - (currentLevel ?? -1)) < 0.02) return;
  epoch += 1;
  yieldedToUser = true;
  userChangedInside = true;
  userUsedSystemSlider = true;
  targetLevel = level;
  lastApplied = level;
  rememberPreference(level);
  emit(level);
  if (Platform.OS === 'android') {
    // The window override is dropped, so the screen follows the system level.
    Brightness.restoreSystemBrightnessAsync().catch(() => {});
  }
}

function bindListeners() {
  if (listenerBound || Platform.OS === 'web') return;
  listenerBound = true;
  AppState.addEventListener('change', (rawState) => {
    if (holds <= 0) return;
    // Android also reports 'blur' when the notification shade opens, though
    // the React Native type does not list it.
    const state = String(rawState);
    if (state === 'blur' || state === 'inactive') {
      // Notification shade / Control Center opened: give brightness to user.
      void yieldToUser();
      return;
    }
    if (state === 'background') {
      if (yieldedToUser) return;
      // Going home: keep no app override in the background. On return, only
      // re-apply if the system brightness did not change while away.
      suspended = true;
      epoch += 1;
          if (Platform.OS === 'android') {
        Brightness.restoreSystemBrightnessAsync().catch(() => {});
      }
      return;
    }
    if (state === 'active') {
      void resumeAfterForeground();
    }
  });
  try {
    const subscription = Brightness.addBrightnessListener?.((event) => {
      onSystemBrightnessChanged(Number(event?.brightness));
    });
    if (subscription) removeBrightnessListener = subscription;
  } catch { /* Older native builds have no listener; AppState still yields. */ }
}

async function resumeAfterForeground() {
  if (holds <= 0) return;
  if (yieldedToUser) {
    // Follow the phone's brightness exact. Never snap back to the boost.
    const level = await readSystemBrightness();
    if (level !== null) {
      lastApplied = level;
      emit(level);
    }
    return;
  }
  if (!suspended) return;
  suspended = false;
  const token = epoch;
  const level = await readSystemBrightness();
  if (token !== epoch || holds <= 0) return;
  if (systemAtOpen !== null && level !== null && Math.abs(level - systemAtOpen) > 0.02) {
    // The user changed brightness while the app was in the background.
    userChangedInside = true;
    userUsedSystemSlider = true;
    rememberPreference(level);
    await yieldToUser();
    return;
  }
  if (targetLevel !== null) await writeBrightness(targetLevel, token);
}

async function acquire() {
  bindListeners();
  holds += 1;
  if (holds > 1) return;
  epoch += 1;
  const token = epoch;
  yieldedToUser = false;
  suspended = false;
  userChangedInside = false;
  userUsedSystemSlider = false;
  const rawPreference = await Promise.resolve(readSavedPreferenceFromStorage()).catch(() => null);
  if (token !== epoch || holds <= 0) return;
  const systemNow = await readSystemBrightness();
  if (token !== epoch || holds <= 0) return;
  originalBrightness = systemNow;
  systemAtOpen = systemNow;
  const base = systemNow ?? 0.5;
  // Remembered user choice wins; otherwise user brightness + 15%, capped at 55%.
  // A phone already at 55% or more gets no boost and keeps its own level.
  const defaultLevel = base >= PICKER_BRIGHTNESS_CAP
    ? base
    : Math.round(Math.min(PICKER_BRIGHTNESS_CAP, base + PICKER_BRIGHTNESS_BOOST) * 100) / 100;
  targetLevel = rawPreference !== null ? rawPreference : defaultLevel;
  emit(targetLevel);
  await writeBrightness(targetLevel, token);
}

function readSavedPreferenceFromStorage(): Promise<number | null> {
  if (preferenceLoaded) return Promise.resolve(savedPreference);
  return AsyncStorage.getItem(PICKER_BRIGHTNESS_KEY)
    .then((raw) => {
      if (raw === null || raw === '') return null;
      const value = Number(raw);
      if (!Number.isFinite(value)) return null;
      savedPreference = clampLevel(value);
      return savedPreference;
    })
    .catch(() => null)
    .finally(() => { preferenceLoaded = true; });
}

async function release() {
  if (Platform.OS === 'web') return;
  epoch += 1;
  const keepUserLevel = userChangedInside && currentLevel !== null;
  const levelToKeep = currentLevel;
  const original = originalBrightness;
  const usedSystemSlider = userUsedSystemSlider;
  targetLevel = null;
  originalBrightness = null;
  systemAtOpen = null;
  suspended = false;
  yieldedToUser = false;
  userChangedInside = false;
  userUsedSystemSlider = false;
  lastApplied = null;
  try {
    if (keepUserLevel && levelToKeep !== null) {
      if (Platform.OS === 'android' && usedSystemSlider) {
        // The user moved the system slider themselves; keep the phone exact.
        await Brightness.restoreSystemBrightnessAsync();
      } else {
        // Keep the user's chosen level. Android only changes this app window.
        await Brightness.setBrightnessAsync(levelToKeep);
      }
    } else if (Platform.OS === 'android') {
      await Brightness.restoreSystemBrightnessAsync();
    } else {
      await Brightness.setBrightnessAsync(original ?? 0.5);
    }
  } catch { /* Nothing else to restore. */ }
}

/** Hold the moderate create-flow brightness for one mounted screen. */
export function acquireCreateFlowBrightness(): () => void {
  if (Platform.OS === 'web') return () => {};
  void acquire();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds = Math.max(0, holds - 1);
    if (holds === 0) void release();
  };
}

/** Boost on mount, restore on unmount. */
export function useCreateFlowBrightness(): void {
  useEffect(() => acquireCreateFlowBrightness(), []);
}

export function getPickerBrightnessLevel(): number {
  return currentLevel ?? savedPreference ?? PICKER_BRIGHTNESS_CAP;
}

export function subscribePickerBrightness(listener: (value: number) => void): () => void {
  levelListeners.add(listener);
  return () => { levelListeners.delete(listener); };
}

/**
 * The sun slider in the picker top. The level is applied at once, remembered
 * for the next picker open, and kept when the flow exits.
 */
export function setPickerBrightness(value: number): number {
  const level = clampLevel(value);
  // Cancel any pending automatic write so it cannot overwrite the drag.
  epoch += 1;
  userChangedInside = true;
  userUsedSystemSlider = false;
  yieldedToUser = false;
  targetLevel = level;
  lastApplied = level;
  rememberPreference(level);
  emit(level);
  if (Platform.OS !== 'web' && holds > 0) {
    Brightness.setBrightnessAsync(level).catch(() => {});
  }
  return level;
}

/** Test-only reset of the module state. */
export function __resetCreateFlowBrightnessForTests(): void {
  holds = 0;
  epoch = 0;
  savedPreference = null;
  preferenceLoaded = false;
  originalBrightness = null;
  systemAtOpen = null;
  targetLevel = null;
  currentLevel = null;
  lastApplied = null;
  userChangedInside = false;
  userUsedSystemSlider = false;
  yieldedToUser = false;
  suspended = false;
  levelListeners.clear();
  try { removeBrightnessListener?.remove(); } catch { /* ignore */ }
  removeBrightnessListener = null;
  listenerBound = false;
}
