/**
 * Followers / following actions and preferences.
 *
 * This store never owns a second follow graph. It reads and writes the one
 * graph in `profileStore.following` and the one request queue in
 * `privateStore.requested`. It adds the extra facts this feature needs:
 * preferences, the time a new follow started and best-effort API calls.
 *
 * Flow:
 *   Public account  -> flowUser() follows now.
 *   Private account -> flowUser() sends a request; the button becomes Requested.
 *   Unfollow        -> removes only my edge; the other person keeps theirs.
 *   Remove follower -> removes only their edge; they are not notified.
 *   Block           -> blockedStore removes both edges and adds the block row.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { Alert } from 'react-native';
import { create } from 'zustand';
import {
  DEFAULT_FOLLOW_PREFERENCES,
  type FollowPreferences,
} from '@/data/mockFollowers';
import {
  acceptFollowRequestRemote,
  declineFollowRequestRemote,
  followRemote,
  removeFollowerRemote,
  unfollowRemote,
} from '@/lib/followApi';
import { useBlockedStore } from '@/store/blockedStore';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { usePrivateStore } from '@/store/privateStore';
import { useProfileStore } from '@/store/profileStore';

const STORAGE_KEY = 'instaclone.follow.v1';

type Persisted = {
  preferences: FollowPreferences;
  followedAt: Record<string, string>;
};

type FollowState = {
  preferences: FollowPreferences;
  /** New follows on this device. Seeded rows use data/mockFollowers.ts. */
  followedAt: Record<string, string>;
  hydrated: boolean;

  hydrate: () => Promise<void>;
  followUser: (username: string) => 'following' | 'requested' | 'none';
  unfollowUser: (username: string) => void;
  removeFollower: (username: string) => void;
  acceptRequest: (id: string) => void;
  declineRequest: (id: string) => void;
  acceptAll: () => void;
  blockUser: (username: string) => void;
  muteUser: (username: string) => void;
  setPreference: <K extends keyof FollowPreferences>(
    key: K,
    value: FollowPreferences[K]
  ) => void;
  followedAtFor: (username: string) => string | undefined;
  reset: () => void;
};

function haptic(style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light) {
  Haptics.impactAsync(style).catch(() => {});
}

function save(state: Pick<FollowState, 'preferences' | 'followedAt'>) {
  const data: Persisted = {
    preferences: state.preferences,
    followedAt: state.followedAt,
  };
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
}

export const useFollowStore = create<FollowState>((set, get) => ({
  preferences: DEFAULT_FOLLOW_PREFERENCES,
  followedAt: {},
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    let preferences = DEFAULT_FOLLOW_PREFERENCES;
    let followedAt: Record<string, string> = {};
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Persisted>;
        preferences = { ...DEFAULT_FOLLOW_PREFERENCES, ...(saved.preferences ?? {}) };
        if (saved.followedAt && typeof saved.followedAt === 'object') {
          followedAt = saved.followedAt;
        }
      }
    } catch {
      // A broken record keeps the defaults.
    }
    set({ preferences, followedAt, hydrated: true });
  },

  followUser: (username) => {
    const profile = useProfileStore.getState();
    const me = profile.me;
    const user = profile.users[username];
    if (username === me) return 'none';
    if (useBlockedStore.getState().isBlocked(username)) return 'none';
    // Feed authors may not have been opened as profiles yet. Let the Worker
    // decide public-vs-private, then hydrate the matching local follow state.
    if (!user) {
      void followRemote(username).then((result) => {
        if (!result) return;
        if (result.requested) {
          usePrivateStore.setState((state) => ({
            requested: state.requested.includes(username)
              ? state.requested
              : [...state.requested, username],
          }));
        }
        if (result.following) {
          useProfileStore.setState((state) => {
            const current = state.following[state.me] ?? [];
            return current.includes(username)
              ? {}
              : { following: { ...state.following, [state.me]: [...current, username] } };
          });
        }
      });
      return 'none';
    }
    if ((profile.following[me] ?? []).includes(username)) return 'following';
    if (usePrivateStore.getState().requested.includes(username)) return 'requested';

    const followedAt = { ...get().followedAt, [username]: new Date().toISOString() };
    set({ followedAt });
    save(get());

    if (user.isPrivate) {
      void usePrivateStore.getState().sendFollowRequest(username);
      haptic();
      return 'requested';
    }

    profile.toggleFollow(username);
    // POST /follow/:username. A missing route keeps the optimistic result.
    void followRemote(username).then((result) => {
      if (!result.ok) {
        const currentProfile = useProfileStore.getState();
        if ((currentProfile.following[currentProfile.me] ?? []).includes(username)) {
          currentProfile.toggleFollow(username);
        }
        const nextFollowedAt = { ...get().followedAt };
        delete nextFollowedAt[username];
        set({ followedAt: nextFollowedAt });
        save(get());
        Alert.alert(
          result.offline ? 'Connection lost' : 'Could not follow',
          result.offline
            ? 'Your internet connection was lost or the request timed out. Reconnect and try again.'
            : 'Esogram could not complete this follow request. Please try again.'
        );
      }
    });
    haptic(Haptics.ImpactFeedbackStyle.Medium);
    return 'following';
  },

  unfollowUser: (username) => {
    const profile = useProfileStore.getState();
    const me = profile.me;
    if (!(profile.following[me] ?? []).includes(username)) return;
    profile.toggleFollow(username);
    // DELETE /follow/:username
    void unfollowRemote(username);
    const next = { ...get().followedAt };
    delete next[username];
    set({ followedAt: next });
    save(get());
    haptic();
  },

  removeFollower: (username) => {
    const profile = useProfileStore.getState();
    if (username === profile.me) return;
    profile.removeFollower(username);
    // DELETE /followers/:username/remove. The other person is not told.
    void removeFollowerRemote(username);
    haptic();
  },

  acceptRequest: (id) => {
    // privateStore owns the queue and adds the new follower edge.
    usePrivateStore.getState().acceptRequest(id);
    void acceptFollowRequestRemote(id);
    haptic(Haptics.ImpactFeedbackStyle.Medium);
  },

  declineRequest: (id) => {
    usePrivateStore.getState().declineRequest(id);
    void declineFollowRequestRemote(id);
    haptic();
  },

  acceptAll: () => {
    usePrivateStore.getState().acceptAll();
    haptic(Haptics.ImpactFeedbackStyle.Medium);
  },

  blockUser: (username) => {
    // blockedStore removes both edges, records the row and fires POST /block.
    useBlockedStore.getState().blockUser(username, {
      reason: 'Other',
      alsoUnfollow: true,
    });
    void usePrivateStore.getState().cancelRequest(username);
    haptic(Haptics.ImpactFeedbackStyle.Medium);
  },

  muteUser: (username) => {
    useBlockMuteStore.getState().muteUser(username);
    haptic();
  },

  setPreference: (key, value) => {
    const preferences = { ...get().preferences, [key]: value };
    set({ preferences });
    save(get());
  },

  followedAtFor: (username) => get().followedAt[username],

  reset: () => {
    set({
      preferences: DEFAULT_FOLLOW_PREFERENCES,
      followedAt: {},
      hydrated: false,
    });
    AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
}));
