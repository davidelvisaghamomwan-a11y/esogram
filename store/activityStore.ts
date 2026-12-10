/**
 * Time spent, breaks and Quiet Mode (Zustand + AsyncStorage).
 *
 * The graph is a seven-day list in minutes. Reminder and break timers are
 * settings, not background jobs: the app checks them while it is open, which is
 * how a foreground-only demo behaves.
 *
 * Quiet Mode silences push and adds an auto-reply in DM. The schedule is stored
 * as two "HH:MM" strings and works across midnight (22:00 → 07:00).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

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

function persist(state: ActivityState) {
  AsyncStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      week: state.week,
      reminderMinutes: state.reminderMinutes,
      breakEvery: state.breakEvery,
      quietEnabled: state.quietEnabled,
      quietFrom: state.quietFrom,
      quietTo: state.quietTo,
    })
  ).catch(() => {});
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
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<ActivityState>;
        set({
          week: saved.week ?? DEFAULT_WEEK,
          reminderMinutes: saved.reminderMinutes ?? 0,
          breakEvery: saved.breakEvery ?? 0,
          quietEnabled: saved.quietEnabled ?? false,
          quietFrom: saved.quietFrom ?? '22:00',
          quietTo: saved.quietTo ?? '07:00',
        });
      }
    } catch {
      // Keep the demo week.
    }
    set({ status: 'ready' });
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
