/**
 * Earn Free Coins — the daily numbers behind the ad page and the check-in page.
 *
 * One store holds:
 *   - how many ads this account watched today, and the day of the last ad;
 *   - the like and follow tasks;
 *   - the daily check-in: the streak, the last claimed day and the mystery gift.
 *
 * A reward is credited to the gift wallet (`store/giftStore.ts`), so coins from
 * an ad or a check-in are the coins a gift spends. Both pages show that wallet,
 * not a second balance.
 *
 * Days are the phone's calendar days. A check-in on the day after the last one
 * adds a day to the streak; an older date starts again at Day 1.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { loadRemoteSettings, saveSetting } from '@/lib/settingsApi';
import { AD_UNITS } from '@/config/ads';
import { claimAdReward } from '@/lib/adsApi';
import { isApiConfigured } from '@/lib/config';
import { useGiftStore } from '@/store/giftStore';
import { useProfileStore } from '@/store/profileStore';

const storageKey = () => `esogram.earn.v2:${auth?.currentUser?.uid ?? 'anonymous'}`;

/** The most ads one account can watch in a day. */
export const ADS_PER_DAY = 10;
/** Coins one full watched ad pays. */
export const AD_REWARD_COINS = 10;
export const FOLLOW_TASK_COINS = 5;
export const LIKE_TASK_COINS = 2;

/** Coins for Day 1 to Day 6. Day 7 is the mystery gift. */
export const CHECK_IN_REWARDS = [5, 8, 10, 15, 20, 30] as const;
export const CHECK_IN_DAYS = 7;

export type MysteryGift = {
  kind: 'coins' | 'rose';
  coins: number;
  label: string;
};

export type CheckInResult = {
  claimed: boolean;
  day: number;
  coins: number;
  mystery: MysteryGift | null;
};

/** The phone's calendar day, e.g. 2026-12-13. */
export function todayKey(date = new Date()): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

/** True when the check-in for `day` is already done. */
export function isClaimedToday(lastCheckInDay: string, day = todayKey()): boolean {
  return lastCheckInDay === day;
}

/** True when the last claim was not today and not yesterday, so the streak ends. */
export function streakBroken(lastCheckInDay: string, day = todayKey()): boolean {
  if (!lastCheckInDay) return true;
  if (lastCheckInDay === day) return false;
  const yesterday = todayKey(new Date(Date.now() - 24 * 60 * 60 * 1000));
  return lastCheckInDay !== yesterday;
}

/** The streak as it stands right now: 0 after a missed day. */
export function currentStreak(streakCount: number, lastCheckInDay: string): number {
  if (isClaimedToday(lastCheckInDay)) return streakCount;
  return streakBroken(lastCheckInDay) ? 0 : streakCount;
}

/**
 * The day number shown as Today: the next unclaimed day of the streak. After
 * Day 7, or after a missed day, the next claim starts again at Day 1.
 */
export function todayStreakDay(streakCount: number, lastCheckInDay: string): number {
  if (isClaimedToday(lastCheckInDay)) return Math.max(1, Math.min(CHECK_IN_DAYS, streakCount));
  const streak = currentStreak(streakCount, lastCheckInDay);
  return streak >= CHECK_IN_DAYS ? 1 : streak + 1;
}

/** The coins a day pays. Day 7 returns 0: its reward is the mystery gift. */
export function coinsForDay(day: number): number {
  return CHECK_IN_REWARDS[day - 1] ?? 0;
}

/** Hours until the next calendar day, for the "come back in" line. */
export function hoursUntilTomorrow(now = new Date()): number {
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  return Math.max(1, Math.ceil((midnight.getTime() - now.getTime()) / (60 * 60 * 1000)));
}

type EarnState = {
  watchedToday: number;
  lastWatchDate: string;
  likeDone: boolean;
  followDone: boolean;
  /** The real account chosen for the follow task, kept across screens. */
  followTaskUsername: string;
  /** Days in a row, 1 to 7. */
  streakCount: number;
  /** The day of the last check-in, or an empty string before the first one. */
  lastCheckInDay: string;
  /** The last mystery gift, so the page can show what it was. */
  lastMystery: MysteryGift | null;
  /** The last day the open-app prompt was shown, so it shows once a day. */
  promptDay: string;
  /** True only after the saved progress for this account has loaded. */
  hydrated: boolean;

  /** The ads watched on the current day, reset when the day changed. */
  watchedOn: (day?: string) => number;
  /** Called only when the full ad played. Returns the coins added. */
  finishAd: () => { granted: boolean; amount: number; watched: number };
  completeLike: () => boolean;
  completeFollow: () => boolean;
  setFollowTaskUsername: (username: string) => void;
  /** The daily check-in. It moves the streak and pays the day's reward. */
  claimCheckIn: () => CheckInResult;
  markPromptShown: () => void;
  reset: () => void;
};

function credit(amount: number) {
  if (amount <= 0) return;
  // The wallet keeps this on top of the server balance, so a later sync cannot
  // wipe a coin the person just earned.
  useGiftStore.getState().creditCoins(amount);
}

/**
 * A watched ad is paid by the Worker when the API is on. Once it pays, the
 * coins are in the server wallet, so they stop counting as pending.
 */
function claimServerAdCoins() {
  if (!isApiConfigured) return;
  void claimAdReward({
    adUnitId: AD_UNITS.rewardedCoins,
    placement: 'ai_studio',
    rewardType: 'COINS',
  })
    .then((claim) => {
      if (!claim?.granted) return;
      useGiftStore.getState().settlePending(claim.rewardAmount);
      return useGiftStore.getState().syncFromServer();
    })
    .catch(() => {});
}

/** A free Rose lands in the account's gift list, sent by Esogram. */
function addMysteryRose() {
  const me = useProfileStore.getState().me;
  const id = `gift-mystery-${Date.now()}`;
  useGiftStore.setState((state) => ({
    gifts: [
      {
        id,
        itemId: 'gift-rose',
        name: 'Rose',
        emoji: '🌹',
        priceCoins: 10,
        senderId: 'esogram',
        senderUsername: 'esogram',
        receiverId: me,
        message: 'Daily check-in mystery gift',
        createdAt: new Date().toISOString(),
        status: 'claimed',
        isPremium: false,
      },
      ...state.gifts,
    ],
  }));
}

/** Day 7: 50 coins, 100 coins or a free Rose. */
function rollMystery(): MysteryGift {
  const pick = Math.floor(Math.random() * 3);
  if (pick === 0) return { kind: 'coins', coins: 50, label: '50 coins' };
  if (pick === 1) return { kind: 'coins', coins: 100, label: '100 coins' };
  return { kind: 'rose', coins: 0, label: 'Free Rose' };
}

function persist(state: EarnState) {
  if (!auth?.currentUser?.uid) return;
  const data = {
      watchedToday: state.watchedToday,
      lastWatchDate: state.lastWatchDate,
      likeDone: state.likeDone,
      followDone: state.followDone,
      followTaskUsername: state.followTaskUsername,
      streakCount: state.streakCount,
      lastCheckInDay: state.lastCheckInDay,
      lastMystery: state.lastMystery,
      promptDay: state.promptDay,
  };
  AsyncStorage.setItem(storageKey(), JSON.stringify(data)).catch(() => {});
  void saveSetting('earnProgress', data).catch(() => {});
}

export const useEarnStore = create<EarnState>((set, get) => ({
  watchedToday: 0,
  lastWatchDate: '',
  likeDone: false,
  followDone: false,
  followTaskUsername: '',
  streakCount: 0,
  lastCheckInDay: '',
  lastMystery: null,
  promptDay: '',
  hydrated: false,

  watchedOn: (day = todayKey()) => (get().lastWatchDate === day ? get().watchedToday : 0),

  finishAd: () => {
    const day = todayKey();
    const watched = get().watchedOn(day);
    if (watched >= ADS_PER_DAY) {
      return { granted: false, amount: 0, watched };
    }
    set({ lastWatchDate: day, watchedToday: watched + 1 });
    credit(AD_REWARD_COINS);
    claimServerAdCoins();
    persist(get());
    return { granted: true, amount: AD_REWARD_COINS, watched: watched + 1 };
  },

  completeLike: () => {
    if (get().likeDone) return false;
    set({ likeDone: true });
    credit(LIKE_TASK_COINS);
    persist(get());
    return true;
  },

  completeFollow: () => {
    if (get().followDone) return false;
    set({ followDone: true });
    credit(FOLLOW_TASK_COINS);
    persist(get());
    return true;
  },

  setFollowTaskUsername: (username) => {
    const next = username.trim();
    if (!next || get().followTaskUsername === next) return;
    set({ followTaskUsername: next });
    persist(get());
  },

  claimCheckIn: () => {
    const day = todayKey();
    const state = get();
    if (state.lastCheckInDay === day) {
      return { claimed: false, day: todayStreakDay(state.streakCount, state.lastCheckInDay), coins: 0, mystery: null };
    }
    const yesterday = todayKey(new Date(Date.now() - 24 * 60 * 60 * 1000));
    // A finished 7-day streak starts again at Day 1 on the next day: only an
    // unfinished streak can add a day. Without this, Day 8 would land on Day 7
    // again and pay the mystery gift a second time.
    const continues = state.lastCheckInDay === yesterday && state.streakCount < CHECK_IN_DAYS;
    const streak = continues ? state.streakCount + 1 : 1;
    const dayNumber = Math.min(CHECK_IN_DAYS, Math.max(1, streak));

    let coins = 0;
    let mystery: MysteryGift | null = null;
    if (dayNumber === CHECK_IN_DAYS) {
      mystery = rollMystery();
      if (mystery.kind === 'coins') coins = mystery.coins;
      else addMysteryRose();
    } else {
      coins = coinsForDay(dayNumber);
    }

    // A claim also marks today's prompt as done, so the daily card cannot ask
    // again after the coins are in the wallet.
    set({ streakCount: dayNumber, lastCheckInDay: day, lastMystery: mystery, promptDay: day });
    credit(coins);
    persist(get());
    return { claimed: true, day: dayNumber, coins, mystery };
  },

  markPromptShown: () => {
    set({ promptDay: todayKey() });
    persist(get());
  },

  reset: () => {
    set({
      watchedToday: 0,
      lastWatchDate: '',
      likeDone: false,
      followDone: false,
      followTaskUsername: '',
      streakCount: 0,
      lastCheckInDay: '',
      lastMystery: null,
      promptDay: '',
      hydrated: true,
    });
    AsyncStorage.removeItem(storageKey()).catch(() => {});
  },
}));

/** Loads the saved numbers once. */
async function hydrateEarnStore(): Promise<void> {
  await auth?.authStateReady().catch(() => {});
  const uid = auth?.currentUser?.uid ?? null;
  if (!uid) {
    useEarnStore.setState({
      watchedToday: 0, lastWatchDate: '', likeDone: false, followDone: false, followTaskUsername: '',
      streakCount: 0, lastCheckInDay: '', lastMystery: null, promptDay: '', hydrated: true,
    });
    return;
  }
  let local: Partial<EarnState> & { lastCheckIn?: string | null } = {};
  try {
    const raw = await AsyncStorage.getItem(storageKey());
    if (raw) local = JSON.parse(raw) as typeof local;
  } catch {
    // A bad device cache is ignored; the account record is loaded below.
  }
  let remote: Awaited<ReturnType<typeof loadRemoteSettings>> = null;
  try {
    remote = await loadRemoteSettings();
  } catch {
    // Offline or a failed request: the device copy is enough to start.
  }
  if (auth?.currentUser?.uid !== uid) return;
  const remoteProgress = remote?.earnProgress;
  const saved = remoteProgress && typeof remoteProgress === 'object'
    ? remoteProgress as typeof local
    : local;
  useEarnStore.setState({
    watchedToday: Number(saved.watchedToday ?? 0),
    lastWatchDate: String(saved.lastWatchDate ?? ''),
    likeDone: Boolean(saved.likeDone),
    followDone: Boolean(saved.followDone),
    followTaskUsername: String(saved.followTaskUsername ?? ''),
    streakCount: Number(saved.streakCount ?? 0),
    lastCheckInDay: saved.lastCheckInDay
      ? String(saved.lastCheckInDay)
      : saved.lastCheckIn
        ? todayKey(new Date(saved.lastCheckIn))
        : '',
    lastMystery: (saved.lastMystery as MysteryGift | null) ?? null,
    promptDay: String(saved.promptDay ?? ''),
    hydrated: true,
  });
  if (!remoteProgress) persist(useEarnStore.getState());
}

if (typeof window !== 'undefined') {
  if (auth) {
    onAuthStateChanged(auth, (user) => {
      useEarnStore.setState({
        watchedToday: 0, lastWatchDate: '', likeDone: false, followDone: false, followTaskUsername: '',
        streakCount: 0, lastCheckInDay: '', lastMystery: null, promptDay: '', hydrated: false,
      });
      if (user) void hydrateEarnStore();
      else useEarnStore.setState({ hydrated: true });
    });
  } else {
    void hydrateEarnStore();
  }
}
