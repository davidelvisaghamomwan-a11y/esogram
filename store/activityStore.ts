/**
 * Time spent, breaks and Quiet Mode.
 *
 * Preferences are written to this device for offline use and to the account
 * in D1 through PATCH /api/settings/activityPreferences, so a Quiet Mode
 * schedule follows the user to every device they sign in to.
 *
 * Quiet Mode silences push and adds an auto-reply in DM. The schedule is stored
 * as two "HH:MM" strings and works across midnight (22:00 → 07:00).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { loadRemoteSettings, saveSetting } from '@/lib/settingsApi';

const STORAGE_KEY = 'instaclone.activity.v1';

export type ActivityState = {
  week: { day: string; minutes: number }[];
  reminderMinutes: number;
  breakEvery: number;
  quietEnabled: boolean;
  quietFrom: string;
  quietTo: string;
  status: 'idle' | 'ready';
  today: () => number;
  average: () => number;
  isQuietNow: (date?: Date) => boolean;
  setWeek: (week: { day: string; minutes: number }[]) => void;
  setReminder: (minutes: number) => void;
  setBreakEvery: (minutes: number) => void;
  setQuietEnabled: (value: boolean) => void;
  setQuietSchedule: (from: string, to: string) => void;
  hydrate: () => Promise<void>;
};

const DEFAULT_WEEK = [
  { day: 'M', minutes: 72 },
  { day: 'T', minutes: 95 },
  { day: 'W', minutes: 61 },
  { day: 'T', minutes: 110 },
  { day: 'F', minutes: 84 },
  { day: 'S', minutes: 45 },
  { day: 'S', minutes: 84 },
];

function snapshot(state: ActivityState) {
  return {
    week: state.week,
    reminderMinutes: state.reminderMinutes,
    breakEvery: state.breakEvery,
    quietEnabled: state.quietEnabled,
    quietFrom: state.quietFrom,
    quietTo: state.quietTo,
  };
}

function persist(state: ActivityState) {
  const data = snapshot(state);
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
  void saveSetting('activityPreferences', data).catch(() => {});
}

function toMinutes(value: string) {
  const [hour, minute] = value.split(':').map(Number);
  return (hour || 0) * 60 + (minute || 0);
}

export const useActivityStore = create<ActivityState>((set, get) => ({
  week: DEFAULT_WEEK,
  reminderMinutes: 0,
  breakEvery: 0,
  quietEnabled: false,
  quietFrom: '22:00',
  quietTo: '07:00',
  status: 'idle',

  hydrate: async () => {
    if (get().status === 'ready') return;
    let local: Partial<ReturnType<typeof snapshot>> = {};
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) local = JSON.parse(raw) as Partial<ReturnType<typeof snapshot>>;
    } catch {
      // Keep the default week.
    }
    const remote = await loadRemoteSettings();
    const savedRemote = remote?.activityPreferences;
    const source: Partial<ReturnType<typeof snapshot>> =
      savedRemote && typeof savedRemote === 'object'
        ? (savedRemote as Partial<ReturnType<typeof snapshot>>)
        : local;
    set({
      week: Array.isArray(source.week) && source.week.length ? source.week : DEFAULT_WEEK,
      reminderMinutes: typeof source.reminderMinutes === 'number' ? source.reminderMinutes : 0,
      breakEvery: typeof source.breakEvery === 'number' ? source.breakEvery : 0,
      quietEnabled: source.quietEnabled === true,
      quietFrom: typeof source.quietFrom === 'string' ? source.quietFrom : '22:00',
      quietTo: typeof source.quietTo === 'string' ? source.quietTo : '07:00',
      status: 'ready',
    });
    if (!savedRemote) persist(get());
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
    persist(get());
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
