/**
 * Private accounts and follow requests (Zustand + AsyncStorage).
 *
 * One source of truth per fact:
 *   - `profileStore.users[me].isPrivate` is the account flag.
 *   - `profileStore.following` is the follow graph. A follower is derived, so
 *     an accept shows up on both sides at once.
 *   - `notificationStore.followRequests` is the incoming queue. This store
 *     mirrors it for screens that only care about privacy, and its accept and
 *     decline actions call that store, so there is still one queue.
 *   - This store owns the outgoing request list (`requested`), because nothing
 *     else needs it. It survives a reload in AsyncStorage.
 *
 * Follow rules:
 *   - Private + not following + not requested -> "Follow" sends a request.
 *   - Private + requested -> "Requested"; a tap can cancel.
 *   - Private + following -> content is visible.
 *   - Public -> Follow follows at once, as before.
 *   - Turning the account public accepts every waiting request (Instagram's
 *     behaviour), so those people become followers without a second tap.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import {
  canViewPrivateProfile,
  toPrivateRequest,
  type PrivateRequest,
} from '@/lib/mockPrivate';
import {
  cancelFollowRequest,
  patchPrivate,
  requestFollow,
  fetchSentFollowRequests,
} from '@/lib/privateApi';
import { useNotificationStore } from '@/store/notificationStore';
import { followersOf, useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';

const storageKey = () => `esogram.private.v2:${auth?.currentUser?.uid ?? 'anonymous'}`;

type Persisted = { requested: string[] };

type PrivateState = {
  /** Accounts I asked to follow and that have not answered. */
  requested: string[];
  /** Mirror of the account flag, for screens that do not read the profile. */
  isPrivate: boolean;
  /** Mirror of the incoming queue, as rows with name, photo and tick. */
  followRequests: PrivateRequest[];
  status: 'idle' | 'ready';

  hydrate: () => Promise<void>;
  /** Rebuild `followRequests` from the notification store. */
  refreshRequests: () => void;
  /**
   * PATCH /users/me/private. Returns how many waiting requests were accepted
   * because the account became public.
   */
  togglePrivate: (next: boolean) => Promise<{ autoAccepted: number }>;
  /** POST /follow/:username/request, or a direct follow for a public account. */
  sendFollowRequest: (username: string) => Promise<void>;
  /** Record a pending request returned by the server. */
  recordRequested: (username: string) => void;
  /** Record a request already accepted by the server. */
  markRequested: (username: string) => void;
  /** DELETE /follow/request/:id/cancel. */
  cancelRequest: (username: string) => Promise<void>;
  /** POST /follow/request/:id/accept. */
  acceptRequest: (id: string) => void;
  /** POST /follow/request/:id/decline. Silent for the requester. */
  declineRequest: (id: string) => void;
  acceptAll: () => void;
  declineAll: () => void;
  hasRequested: (username: string) => boolean;
  /** The privacy rule, used by the profile, post and story screens. */
  canView: (username: string) => boolean;
  /** Followers of an account, from the shared graph. */
  followersOf: (username: string) => string[];
  reset: () => void;
};

function persist(state: Pick<PrivateState, 'requested'>) {
  if (!auth?.currentUser?.uid) return;
  const data: Persisted = { requested: state.requested };
  AsyncStorage.setItem(storageKey(), JSON.stringify(data)).catch(() => {});
}

function haptic(style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light) {
  Haptics.impactAsync(style).catch(() => {});
}

export const usePrivateStore = create<PrivateState>((set, get) => ({
  requested: [],
  isPrivate: false,
  followRequests: [],
  status: 'idle',

  hydrate: async () => {
    if (get().status === 'ready') return;
    await auth?.authStateReady().catch(() => {});
    const uid = auth?.currentUser?.uid ?? null;
    if (!uid) {
      set({ requested: [], isPrivate: false, followRequests: [], status: 'ready' });
      return;
    }
    let requested: string[] = [];
    try {
      const raw = await AsyncStorage.getItem(storageKey());
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Persisted>;
        if (Array.isArray(saved.requested)) requested = saved.requested.filter((item): item is string => typeof item === 'string');
      }
    } catch {
      // A broken account cache starts with an empty request list.
    }
    const remoteRequested = await fetchSentFollowRequests();
    if (auth?.currentUser?.uid !== uid) return;
    if (remoteRequested) requested = remoteRequested;
    const profile = useProfileStore.getState();
    set({
      requested,
      isPrivate: profile.users[profile.me]?.isPrivate ?? false,
      status: 'ready',
    });
    if (remoteRequested) persist({ requested });
    get().refreshRequests();
  },

  refreshRequests: () => {
    const profile = useProfileStore.getState();
    const rows = useNotificationStore.getState().followRequests;
    set({ followRequests: rows.map((row) => toPrivateRequest(row, profile.users[row.username])) });
  },

  togglePrivate: async (next) => {
    const profile = useProfileStore.getState();
    profile.updateUser({ isPrivate: next });
    useSettingsStore.getState().updateSetting('privateAccount', next);
    set({ isPrivate: next });
    // PATCH /users/me/private
    void patchPrivate(next).catch(() => {});
    haptic();

    let autoAccepted = 0;
    if (!next) {
      // Turning the account public accepts every pending request at once.
      autoAccepted = useNotificationStore.getState().followRequests.length;
      if (autoAccepted) {
        useNotificationStore.getState().acceptAllRequests();
        useNotificationStore.getState().flash(
          autoAccepted === 1 ? '1 follow request accepted' : `${autoAccepted} follow requests accepted`
        );
      }
    }
    get().refreshRequests();
    return { autoAccepted };
  },

  markRequested: (username) => get().recordRequested(username),

  recordRequested: (username) => {
    if (get().requested.includes(username)) return;
    set({ requested: [...get().requested, username] });
    persist(get());
  },

  sendFollowRequest: async (username) => {
    const profile = useProfileStore.getState();
    const account = profile.users[username];
    if (!account || username === profile.me) return;
    const following = profile.following[profile.me] ?? [];
    if (following.includes(username)) return;
    if (get().requested.includes(username)) return;

    if (!account.isPrivate) {
      profile.toggleFollow(username);
      return;
    }

    get().recordRequested(username);
    // POST /follow/:username/request
    void requestFollow(username).catch(() => {});
    haptic();
  },

  cancelRequest: async (username) => {
    if (!get().requested.includes(username)) return;
    set({ requested: get().requested.filter((item) => item !== username) });
    persist(get());
    // DELETE /follow/request/:id/cancel
    void cancelFollowRequest(username).catch(() => {});
    haptic();
  },

  acceptRequest: (id) => {
    haptic(Haptics.ImpactFeedbackStyle.Medium);
    // The notification store updates the queue and sends the request.
    useNotificationStore.getState().acceptRequest(id);
    get().refreshRequests();
  },

  declineRequest: (id) => {
    haptic();
    // The notification store updates the queue and sends the request.
    useNotificationStore.getState().rejectRequest(id);
    get().refreshRequests();
  },

  acceptAll: () => {
    if (!get().followRequests.length) return;
    haptic(Haptics.ImpactFeedbackStyle.Medium);
    useNotificationStore.getState().acceptAllRequests();
    get().refreshRequests();
  },

  declineAll: () => {
    useNotificationStore.getState().rejectAllRequests();
    get().refreshRequests();
  },

  hasRequested: (username) => get().requested.includes(username),

  canView: (username) => {
    const profile = useProfileStore.getState();
    const account = profile.users[username];
    if (!account) return false;
    return canViewPrivateProfile({
      me: profile.me,
      username,
      isPrivate: account.isPrivate,
      isBlocked: profile.blocked.includes(username),
      isFollowing: (profile.following[profile.me] ?? []).includes(username),
    });
  },

  followersOf: (username) => {
    const profile = useProfileStore.getState();
    return followersOf({ users: profile.users, following: profile.following }, username);
  },

  reset: () => {
    set({ requested: [], isPrivate: false, followRequests: [], status: 'idle' });
    AsyncStorage.removeItem(storageKey()).catch(() => {});
  },
}));

 
if (auth) {
  onAuthStateChanged(auth, (user) => {
    usePrivateStore.setState({ requested: [], isPrivate: false, followRequests: [], status: 'idle' });
    if (user) void usePrivateStore.getState().hydrate();
  });
}

/*
 * Keep the mirrored queue current. `acceptRequest` above already refreshes, but
 * a socket `new_notification` or a hydrate can change the queue without this
 * store being told, and the badge and list must agree.
 */
useNotificationStore.subscribe((state, previous) => {
  if (state.followRequests === previous.followRequests) return;
  const profile = useProfileStore.getState();
  usePrivateStore.setState({
    followRequests: state.followRequests.map((row) => toPrivateRequest(row, profile.users[row.username])),
  });
});

useProfileStore.subscribe((state, previous) => {
  if (state.users === previous.users && state.me === previous.me) return;
  const isPrivate = state.users[state.me]?.isPrivate ?? false;
  if (isPrivate !== usePrivateStore.getState().isPrivate) usePrivateStore.setState({ isPrivate });
});
