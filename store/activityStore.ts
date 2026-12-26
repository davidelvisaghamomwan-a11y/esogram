/**
 * Time spent, breaks and Quiet Mode.
 *
 * Preferences belong to the signed-in account. They are cached on this device
 * under a key that includes the Firebase UID, and saved to D1 through
 * PATCH /api/settings/activityPreferences, so a Quiet Mode schedule follows the
 * user to every device they sign in to.
 *
 * The store resets whenever the signed-in account changes (log out, log in,
 * switch account), then reloads that account's saved preferences. Only the
 * account's own choices are written to the server. The weekly minutes are a
 * placeholder estimate until the Worker has a usage route, so they stay local.
 *
 * Quiet Mode silences push and adds an auto-reply in DM. The schedule is stored
 * as two "HH:MM" strings and works across midnight (22:00 → 07:00).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { onAuthStateChanged } from 'firebase/auth';
import { create } from 'zustand';
import { auth } from '@/lib/firebase';
import { loadRemoteSettings, saveSetting } from '@/lib/settingsApi';

const STORAGE_KEY_PREFIX = 'instaclone.activity.v1:';

type WeekItem = { day: string; minutes: number };

export type ActivityState = {
  week: WeekItem[];
  reminderMinutes: number;
  breakEvery: number;
  quietEnabled: boolean;
  quietFrom: string;
  quietTo: string;
  status: 'idle' | 'ready';
  today: () => number;
  average: () => number;
  isQuietNow: (date?: Date) => boolean;
  setWeek: (week: WeekItem[]) => void;
  setReminder: (minutes: number) => void;
  setBreakEvery: (minutes: number) => void;
  setQuietEnabled: (value: boolean) => void;
  setQuietSchedule: (from: string, to: string) => void;
  hydrate: () => Promise<void>;
  reset: () => void;
};

type SavedPrefs = {
  reminderMinutes: number;
  breakEvery: number;
  quietEnabled: boolean;
  quietFrom: string;
  quietTo: string;
};

const DEFAULT_WEEK: WeekItem[] = [
  { day: 'M', minutes: 72 },
  { day: 'T', minutes: 95 },
  { day: 'W', minutes: 61 },
  { day: 'T', minutes: 110 },
  { day: 'F', minutes: 84 },
  { day: 'S', minutes: 45 },
  { day: 'S', minutes: 84 },
];

const DEFAULTS = {
  week: DEFAULT_WEEK,
  reminderMinutes: 0,
  breakEvery: 0,
  quietEnabled: false,
  quietFrom: '22:00',
  quietTo: '07:00',
  status: 'idle' as const,
};

/** The Firebase UID this store's data belongs to, or null when signed out. */
let hydratedUid: string | null = null;

function currentUid(): string | null {
  return auth?.currentUser?.uid ?? null;
}

function storageKey(uid: string) {
  return STORAGE_KEY_PREFIX + uid;
}

function prefsOf(state: ActivityState): SavedPrefs {
  return {
    reminderMinutes: state.reminderMinutes,
    breakEvery: state.breakEvery,
    quietEnabled: state.quietEnabled,
    quietFrom: state.quietFrom,
    quietTo: state.quietTo,
  };
}

function persist(state: ActivityState) {
  const uid = currentUid();
  // Never write before this account's saved preferences have loaded, or a
  // default would overwrite the account's real schedule.
  if (!uid || uid !== hydratedUid) return;
  const data = prefsOf(state);
  AsyncStorage.setItem(storageKey(uid), JSON.stringify(data)).catch(() => {});
  void saveSetting('activityPreferences', data).catch(() => {});
}

function toMinutes(value: string) {
  const [hour, minute] = value.split(':').map(Number);
  return (hour || 0) * 60 + (minute || 0);
}

function readPrefs(source: unknown): Partial<SavedPrefs> {
  return source && typeof source === 'object' ? (source as Partial<SavedPrefs>) : {};
}

export const useActivityStore = create<ActivityState>((set, get) => ({
  ...DEFAULTS,

  hydrate: async () => {
    const uid = currentUid();
    if (!uid) {
      hydratedUid = null;
      set({ ...DEFAULTS });
      return;
    }
    if (get().status === 'ready' && hydratedUid === uid) return;

    let local: Partial<SavedPrefs> = {};
    try {
      const raw = await AsyncStorage.getItem(storageKey(uid));
      if (raw) local = readPrefs(JSON.parse(raw));
    } catch {
      // Fall back to the defaults below.
    }
    const remote = await loadRemoteSettings();
    // The account may have changed while the requests were in flight.
    if (currentUid() !== uid) return;

    const savedRemote = remote?.activityPreferences;
    const hasRemote = savedRemote !== undefined && savedRemote !== null && typeof savedRemote === 'object';
    const source = readPrefs(hasRemote ? savedRemote : local);

    hydratedUid = uid;
    set({
      reminderMinutes: typeof source.reminderMinutes === 'number' ? source.reminderMinutes : 0,
      breakEvery: typeof source.breakEvery === 'number' ? source.breakEvery : 0,
      quietEnabled: source.quietEnabled === true,
      quietFrom: typeof source.quietFrom === 'string' ? source.quietFrom : '22:00',
      quietTo: typeof source.quietTo === 'string' ? source.quietTo : '07:00',
      status: 'ready',
    });
    // Copy a device-only schedule up once, so it is not lost on other devices.
    if (!hasRemote && Object.keys(local).length) persist(get());
  },

  reset: () => {
    hydratedUid = null;
    set({ ...DEFAULTS });
  },

  today: () => get().week[get().week.length - 1]?.minutes ?? 0,
  average: () =>
    Math.round(get().week.reduce((sum, item) => sum + item.minutes, 0) / Math.max(1, get().week.length)),

  isQuietNow: (date = new Date()) => {
    if (!get().quietEnabled) return false;
    const now = date.getHours() * 60 + date.getMinutes();
    const from = toMinutes(get().quietFrom);
    const to = toMinutes(get().quietTo);
    return from <= to ? now >= from && now < to : now >= from || now < to;
  },

  setWeek: (week) => {
    set({ week });
  },
  setReminder: (minutes) => {
    set({ reminderMinutes: minutes });
    persist(get());
  },
  setBreakEvery: (minutes) => {
    set({ breakEvery: minutes });
    persist(get());
  },
  setQuietEnabled: (value) => {
    set({ quietEnabled: value });
    persist(get());
  },
  setQuietSchedule: (from, to) => {
    set({ quietFrom: from, quietTo: to });
    persist(get());
  },
}));

// Firebase restores the session asynchronously. Reset on every account change,
// then load the new account's saved preferences from D1.
if (auth) {
  onAuthStateChanged(auth, (user) => {
    const uid = user?.uid ?? null;
    if (uid === hydratedUid && useActivityStore.getState().status === 'ready') return;
    useActivityStore.getState().reset();
    if (uid) setTimeout(() => void useActivityStore.getState().hydrate(), 0);
  });
}
