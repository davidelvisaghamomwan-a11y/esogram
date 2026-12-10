/**
 * Tab bar state (Zustand).
 *
 * One store for the five bottom tabs, because four things need the same
 * answers:
 *   - which tab is on screen (so the right icon is filled);
 *   - the two badge numbers (notifications on Home, messages in the feed
 *     header) and the new-reels dot;
 *   - a "scroll to top" pulse, so a second tap on the active tab scrolls the
 *     list to the top instead of pushing the same screen again;
 *   - the Create sheet, which is not a tab but a sheet over the current tab.
 *
 * No AsyncStorage: a badge is a live number, not a preference. The feed
 * preference switches are session state too, so a restart shows the normal
 * feed. That is the honest behaviour until the Worker stores them.
 */
import { create } from 'zustand';

export type TabKey = 'home' | 'explore' | 'reels' | 'profile';

export type FeedPrefs = {
  /** Show suggested posts between the people you follow. */
  suggested: boolean;
  /** Hide recommendations for 30 days. */
  snooze: boolean;
};

type TabState = {
  activeTab: TabKey;
  /** Unread notifications: the red badge on Home. */
  unreadNotifications: number;
  /** Unread messages: shown in the feed header, not on a tab. */
  unreadDMs: number;
  /** A dot on Reels until the tab is opened once. */
  reelsDot: boolean;
  /** A tap on the active tab increments its counter; the screen listens. */
  scrollTicks: Record<TabKey, number>;
  createSheetOpen: boolean;
  feedPrefs: FeedPrefs;

  setActiveTab: (tab: TabKey) => void;
  setBadge: (badge: 'notifications' | 'dms', value: number) => void;
  markReelsSeen: () => void;
  /** Second tap on the active tab: scroll its list to the top. */
  bumpScroll: (tab: TabKey) => void;
  openCreateSheet: () => void;
  closeCreateSheet: () => void;
  setFeedPref: <K extends keyof FeedPrefs>(key: K, value: FeedPrefs[K]) => void;
  reset: () => void;
};

const initialState = () => ({
  activeTab: 'home' as TabKey,
  unreadNotifications: 0,
  unreadDMs: 0,
  reelsDot: true,
  scrollTicks: { home: 0, explore: 0, reels: 0, profile: 0 } as Record<TabKey, number>,
  createSheetOpen: false,
  feedPrefs: { suggested: true, snooze: false } as FeedPrefs,
});

export const useTabStore = create<TabState>((set) => ({
  ...initialState(),

  setActiveTab: (tab) => set({ activeTab: tab }),

  setBadge: (badge, value) => {
    const count = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
    if (badge === 'notifications') set({ unreadNotifications: count });
    else set({ unreadDMs: count });
  },

  markReelsSeen: () => set({ reelsDot: false }),

  bumpScroll: (tab) =>
    set((state) => ({
      scrollTicks: { ...state.scrollTicks, [tab]: state.scrollTicks[tab] + 1 },
    })),

  openCreateSheet: () => set({ createSheetOpen: true }),
  closeCreateSheet: () => set({ createSheetOpen: false }),

  setFeedPref: (key, value) =>
    set((state) => ({ feedPrefs: { ...state.feedPrefs, [key]: value } })),

  reset: () => set(initialState()),
}));
