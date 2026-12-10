import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

export type LiveGift = {
  id: string;
  liveId: string;
  senderId: string;
  senderUsername: string;
  senderAvatarUrl?: string | null;
  giftId: string;
  giftName: string;
  giftEmoji: string;
  giftImageUrl?: string | null;
  coins: number;
  priceUSD?: number;
  createdAt: string;
  isCombo: boolean;
  comboCount: number;
};

export type Heart = {
  id: string;
  liveId: string;
  senderId: string;
  senderUsername: string;
  x: number;
  size: number;
  rotation: number;
  createdAt: string;
};

export type ModerationAction = {
  id: string;
  liveId: string;
  moderatorId: string;
  targetUserId: string;
  targetUsername: string;
  action: 'block' | 'mute' | 'unmute' | 'unblock' | 'pin' | 'unpin' | 'delete_comment' | 'make_moderator' | 'remove_moderator';
  createdAt: string;
};

export type Guest = {
  id: string;
  liveId: string;
  userId: string;
  username: string;
  avatarUrl?: string | null;
  status: 'pending' | 'accepted' | 'live' | 'left' | 'declined';
  joinedAt?: string | null;
  leftAt?: string | null;
};

export type Invite = {
  id: string;
  liveId: string;
  userId: string;
  username: string;
  avatarUrl?: string | null;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  createdAt: string;
};

export type ReplayComment = {
  id: string;
  username: string;
  avatarUrl?: string | null;
  text: string;
  timestamp: number;
  createdAt: string;
  isPinned?: boolean;
};

export type Replay = {
  id: string;
  liveId: string;
  title: string;
  thumbnailUrl?: string | null;
  videoUrl: string;
  duration: number;
  viewersCount: number;
  peakViewers: number;
  comments: ReplayComment[];
  createdAt: string;
  isSaved: boolean;
  expiresAt?: string | null;
};

export type LiveHistory = {
  id: string;
  liveId: string;
  title: string;
  thumbnailUrl?: string | null;
  duration: number;
  viewersCount: number;
  peakViewers: number;
  commentsCount: number;
  giftsCount: number;
  giftsCoins: number;
  newFollowers: number;
  createdAt: string;
  replayUrl?: string | null;
  isDeleted: boolean;
};

export type LiveUpgradePreferences = {
  allowGifts: boolean;
  allowHearts: boolean;
  showGiftBanner: boolean;
  heartSound: boolean;
  saveReplayByDefault: boolean;
  autoDeleteReplayAfterDays: 0 | 1 | 7;
};

type LiveUpgradeState = {
  gifts: LiveGift[];
  hearts: Heart[];
  moderators: string[];
  blocked: string[];
  muted: string[];
  guests: Guest[];
  pendingInvites: Invite[];
  replays: Replay[];
  history: LiveHistory[];
  preferences: LiveUpgradePreferences;
  addGift: (gift: Omit<LiveGift, 'isCombo' | 'comboCount'>) => LiveGift;
  addHeart: (heart: Omit<Heart, 'id' | 'createdAt' | 'size' | 'rotation'> & Partial<Pick<Heart, 'size' | 'rotation'>>) => Heart;
  clearHearts: (liveId: string) => void;
  setModerators: (ids: string[]) => void;
  setBlocked: (ids: string[]) => void;
  setMuted: (ids: string[]) => void;
  upsertGuest: (guest: Guest) => void;
  upsertInvite: (invite: Invite) => void;
  removeInvite: (inviteId: string) => void;
  upsertReplay: (replay: Replay) => void;
  upsertHistory: (entry: LiveHistory) => void;
  removeHistory: (id: string) => void;
  updatePreferences: (patch: Partial<LiveUpgradePreferences>) => void;
  resetLiveState: (liveId: string) => void;
};

const defaultPreferences: LiveUpgradePreferences = {
  allowGifts: true,
  allowHearts: true,
  showGiftBanner: true,
  heartSound: false,
  saveReplayByDefault: true,
  autoDeleteReplayAfterDays: 7,
};

export const useLiveUpgradeStore = create<LiveUpgradeState>()((set, get) => ({
      gifts: [],
      hearts: [],
      moderators: [],
      blocked: [],
      muted: [],
      guests: [],
      pendingInvites: [],
      replays: [],
      history: [],
      preferences: defaultPreferences,
      addGift: (gift) => {
        const current = get().gifts;
        const previous = [...current].reverse().find(
          (item) => item.liveId === gift.liveId
            && item.senderId === gift.senderId
            && item.giftId === gift.giftId
            && Date.now() - new Date(item.createdAt).getTime() <= 5000,
        );
        let nextGift: LiveGift;
        if (previous) {
          nextGift = {
            ...gift,
            isCombo: true,
            comboCount: previous.comboCount + 1,
            coins: gift.coins * (previous.comboCount + 1),
          };
          set({ gifts: current.map((item) => item.id === previous.id ? nextGift : item).slice(-200) });
        } else {
          nextGift = { ...gift, isCombo: false, comboCount: 1 };
          set({ gifts: [...current, nextGift].slice(-200) });
        }
        return nextGift;
      },
      addHeart: (heart) => {
        const next: Heart = {
          ...heart,
          id: `${heart.liveId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          createdAt: new Date().toISOString(),
          size: heart.size ?? 24 + Math.round(Math.random() * 24),
          rotation: heart.rotation ?? -20 + Math.round(Math.random() * 40),
        };
        set((state) => ({ hearts: [...state.hearts, next].slice(-20) }));
        return next;
      },
      clearHearts: (liveId) => set((state) => ({ hearts: state.hearts.filter((heart) => heart.liveId !== liveId) })),
      setModerators: (moderators) => set({ moderators: [...new Set(moderators)] }),
      setBlocked: (blocked) => set({ blocked: [...new Set(blocked)] }),
      setMuted: (muted) => set({ muted: [...new Set(muted)] }),
      upsertGuest: (guest) => set((state) => ({
        guests: [...state.guests.filter((item) => item.id !== guest.id), guest].slice(-3),
      })),
      upsertInvite: (invite) => set((state) => ({
        pendingInvites: [...state.pendingInvites.filter((item) => item.id !== invite.id), invite].slice(-100),
      })),
      removeInvite: (inviteId) => set((state) => ({
        pendingInvites: state.pendingInvites.filter((invite) => invite.id !== inviteId),
      })),
      upsertReplay: (replay) => set((state) => ({
        replays: [...state.replays.filter((item) => item.id !== replay.id), replay],
      })),
      upsertHistory: (entry) => set((state) => ({
        history: [...state.history.filter((item) => item.id !== entry.id), entry],
      })),
      removeHistory: (id) => set((state) => ({ history: state.history.filter((entry) => entry.id !== id) })),
      updatePreferences: (patch) => set((state) => ({ preferences: { ...state.preferences, ...patch } })),
      resetLiveState: (liveId) => set((state) => ({
        gifts: state.gifts.filter((gift) => gift.liveId !== liveId),
        hearts: state.hearts.filter((heart) => heart.liveId !== liveId),
        moderators: [],
        blocked: [],
        muted: [],
        guests: state.guests.filter((guest) => guest.liveId !== liveId),
        pendingInvites: state.pendingInvites.filter((invite) => invite.liveId !== liveId),
      })),
    })
);

/* -------------------------------------------------------------------------- */
/* AsyncStorage persistence                                                   */
/* -------------------------------------------------------------------------- */

// `zustand/middleware` ships `import.meta`, which is not valid in the classic
// script the Expo web dev server serves. Keep the same saved fields with a
// small manual subscription instead.
const STORAGE_KEY = 'esogram-live-upgrade-v1';

if (typeof window !== 'undefined') {
  AsyncStorage.getItem(STORAGE_KEY)
    .then((raw) => {
      if (!raw) return;
      const data = JSON.parse(raw);
      useLiveUpgradeStore.setState({
        preferences: { ...defaultPreferences, ...data.preferences },
        replays: Array.isArray(data.replays) ? data.replays : [],
        history: Array.isArray(data.history) ? data.history : [],
      });
    })
    .catch(() => {});

  useLiveUpgradeStore.subscribe((state) => {
    AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        preferences: state.preferences,
        replays: state.replays,
        history: state.history,
      }),
    ).catch(() => {});
  });
}

export function getReplayCommentsAt(comments: ReplayComment[], elapsedSeconds: number): ReplayComment[] {
  return comments
    .filter((comment) => comment.timestamp <= elapsedSeconds)
    .sort((a, b) => a.timestamp - b.timestamp);
}

export function getLiveHistoryTotals(entries: LiveHistory[]) {
  return entries.filter((entry) => !entry.isDeleted).reduce((totals, entry) => ({
    lives: totals.lives + 1,
    viewers: totals.viewers + entry.viewersCount,
    peakViewers: Math.max(totals.peakViewers, entry.peakViewers),
    comments: totals.comments + entry.commentsCount,
    gifts: totals.gifts + entry.giftsCount,
    coins: totals.coins + entry.giftsCoins,
    followers: totals.followers + entry.newFollowers,
  }), { lives: 0, viewers: 0, peakViewers: 0, comments: 0, gifts: 0, coins: 0, followers: 0 });
}
