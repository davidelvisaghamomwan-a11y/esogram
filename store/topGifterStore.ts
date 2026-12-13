/**
 * The "Top Gifter" badge (Zustand + AsyncStorage).
 *
 * When a live ends, the person who sent the most coins in it keeps a badge for
 * 24 hours: "Top Gifter of @host Live". Anyone who opens their profile sees it
 * until it expires. The map is `username -> { creator, expiresAt }`; an expired
 * row is ignored and dropped on the next write.
 *
 * One device holds the rows, like the other gift records in this build.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

export const TOP_GIFTER_HOURS = 24;

export type TopGifterBadge = {
  /** The host of the live the badge was won in. */
  creator: string;
  /** ISO time, 24 hours after the live ended. */
  expiresAt: string;
};

type TopGifterState = {
  badges: Record<string, TopGifterBadge>;
  /** Gives the badge to `username` for a live of `creator`. */
  award: (username: string, creator: string) => void;
  /** The badge when it is still in its 24 hours, otherwise null. */
  badgeFor: (username: string) => TopGifterBadge | null;
  clear: () => void;
};

const STORAGE_KEY = 'esogram.topgifter.v1';

const isLive = (badge: TopGifterBadge | undefined): badge is TopGifterBadge =>
  Boolean(badge) && new Date(badge!.expiresAt).getTime() > Date.now();

export const useTopGifterStore = create<TopGifterState>((set, get) => ({
  badges: {},

  award: (username, creator) => {
    if (!username || !creator) return;
    const expiresAt = new Date(Date.now() + TOP_GIFTER_HOURS * 60 * 60 * 1000).toISOString();
    set((state) => {
      // Old rows go with the new one, so the map cannot grow for ever.
      const kept = Object.fromEntries(
        Object.entries(state.badges).filter(([, badge]) => isLive(badge))
      );
      return { badges: { ...kept, [username]: { creator, expiresAt } } };
    });
  },

  badgeFor: (username) => {
    const badge = get().badges[username];
    return isLive(badge) ? badge : null;
  },

  clear: () => set({ badges: {} }),
}));

/* AsyncStorage */

let hydrated = false;

async function hydrateTopGifters() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Record<string, TopGifterBadge>;
      const live = Object.fromEntries(
        Object.entries(saved).filter(([, badge]) => isLive(badge))
      );
      useTopGifterStore.setState({ badges: live });
    }
  } catch {
    // A broken record starts empty.
  } finally {
    hydrated = true;
  }
}

if (typeof window !== 'undefined') {
  void hydrateTopGifters();
  useTopGifterStore.subscribe((state) => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state.badges)).catch(() => {});
  });
}
