import { freshSection, readBackgroundContent } from '@/lib/backgroundContentCache';
/**
 * Notifications state (Zustand + AsyncStorage).
 *
 * One store for the Activity list, the follow requests, the unread badge, the
 * mute list and every notification setting. Read state, deleted rows, mutes and
 * settings survive a restart; the demo rows are rebuilt with fresh times and the
 * stored ids decide which of them stay.
 *
 * Writes are optimistic and call the Worker afterwards. A 404 means the route
 * is not live yet: the device state stands, exactly like the Reels and Explore
 * stores.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { loadRemoteSettings, saveSetting } from '@/lib/settingsApi';
import { useProfileStore } from '@/store/profileStore';
import { fetchNotificationPage, setAppBadge } from '@/lib/notificationApi';
import { dismissReadPushNotifications } from '@/lib/pushPresentation';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  actorAvatar,
  filterForKind,
  isAllowedNotificationKind,
  notificationFromRow,
  notificationSentence,
  type AppNotification,
  type FollowRequest,
  type NotificationFilter,
  type NotificationKind,
  type NotificationSettingsState,
} from '@/lib/notificationData';
import { routeForNotification } from '@/utils/notificationDeepLink';
import { fetchFollowRequestQueue } from '@/lib/privateApi';
import {
  acceptFollowRequestRemote,
  deleteNotificationRemote,
  markAllNotificationsRead,
  markNotificationRead,
  muteNotificationUser,
  rejectFollowRequestRemote,
  saveNotificationSettings,
} from '@/lib/notificationApi';

const storageKey = () => `esogram.notifications.v2:${auth?.currentUser?.uid ?? 'anonymous'}`;
const PAGE_SIZE = 12;

export type NotificationToast = {
  id: string;
  text: string;
  avatar?: string;
  route?: string;
};

type Persisted = {
  readIds: string[];
  deletedIds: string[];
  mutedUsers: string[];
  disabledKinds: NotificationKind[];
  handledRequests: string[];
  settings: NotificationSettingsState;
};

type NotificationState = {
  notifications: AppNotification[];
  followRequests: FollowRequest[];
  status: 'idle' | 'loading' | 'ready';
  refreshing: boolean;
  loadingMore: boolean;
  page: number;
  hasMore: boolean;
  filter: NotificationFilter;
  mutedUsers: string[];
  disabledKinds: NotificationKind[];
  readIds: string[];
  deletedIds: string[];
  handledRequests: string[];
  settings: NotificationSettingsState;
  toast: NotificationToast | null;

  hydrate: () => Promise<void>;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
  setFilter: (filter: NotificationFilter) => void;
  markAsRead: (id: string) => void;
  markAllRead: () => void;
  remove: (id: string) => void;
  clearAll: () => void;
  muteUser: (username: string) => void;
  unmuteUser: (username: string) => void;
  disableKind: (kind: NotificationKind) => void;
  enableKind: (kind: NotificationKind) => void;
  followBack: (username: string) => void;
  acceptRequest: (id: string) => void;
  rejectRequest: (id: string) => void;
  acceptAllRequests: () => void;
  rejectAllRequests: () => void;
  /** Pulls the server queue; keeps the device rows when it does not answer. */
  syncFollowRequests: () => Promise<void>;
  /** A row from the socket or a push, added at the top with a toast. */
  receive: (notification: AppNotification) => void;
  /** A short message in the same banner: "Muted @x", "Link copied". */
  flash: (text: string) => void;
  dismissToast: () => void;
  updateSettings: (patch: Partial<NotificationSettingsState>) => void;
};

/** Rows the viewer muted or turned off never reach the list. */
function isVisible(
  row: AppNotification,
  state: Pick<NotificationState, 'mutedUsers' | 'disabledKinds'>
): boolean {
  if (!isAllowedNotificationKind(row.kind)) return false;
  if (row.actor && state.mutedUsers.includes(row.actor)) return false;
  if (row.actor && useProfileStore.getState().blocked.includes(row.actor)) return false;
  if (state.disabledKinds.includes(row.kind)) return false;
  return true;
}

const MANAGED_KINDS: NotificationKind[] = ['like', 'like_reel', 'comment', 'comment_reply', 'comment_like', 'repost', 'follow'];

/** The five allowed activity toggles also hide matching rows in the app at once. */
function disabledKindsForSettings(settings: NotificationSettingsState): NotificationKind[] {
  const kinds: NotificationKind[] = [];
  if (settings.likes === 'off') kinds.push('like', 'like_reel');
  if (!settings.comments) kinds.push('comment');
  if (!settings.commentReplies) kinds.push('comment_reply');
  if (!settings.commentLikes) kinds.push('comment_like');
  if (!settings.followers) kinds.push('follow');
  return kinds;
}

function unreadOf(state: Pick<NotificationState, 'notifications' | 'mutedUsers' | 'disabledKinds'>) {
  return state.notifications.filter((row) => !row.read && isVisible(row, state)).length;
}

/** Keeps the app-icon number equal to the red badge. */
function syncBadge(state: NotificationState) {
  const count = state.settings.badge ? unreadOf(state) : 0;
  void setAppBadge(count);
}

function persist(state: NotificationState) {
  if (!auth?.currentUser?.uid) return;
  const data: Persisted = {
    readIds: state.readIds,
    deletedIds: state.deletedIds,
    mutedUsers: state.mutedUsers,
    disabledKinds: state.disabledKinds,
    handledRequests: state.handledRequests,
    settings: state.settings,
  };
  AsyncStorage.setItem(storageKey(), JSON.stringify(data)).catch(() => {
    // Best effort: the screen keeps the in-memory state.
  });
  void saveSetting('notificationDisabledKinds', state.disabledKinds).catch(() => {});
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  notifications: [],
  followRequests: [],
  status: 'idle',
  refreshing: false,
  loadingMore: false,
  page: 1,
  hasMore: false,
  filter: 'all',
  mutedUsers: [],
  disabledKinds: [],
  readIds: [],
  deletedIds: [],
  handledRequests: [],
  settings: DEFAULT_NOTIFICATION_SETTINGS,
  toast: null,

  hydrate: async () => {
    if (get().status !== 'idle') return;
    set({ status: 'loading' });
    await auth?.authStateReady().catch(() => {});
    const uid = auth?.currentUser?.uid ?? null;
    if (!uid) {
      set({
        notifications: [], followRequests: [], readIds: [], deletedIds: [], mutedUsers: [],
        disabledKinds: [], handledRequests: [], settings: DEFAULT_NOTIFICATION_SETTINGS,
        page: 1, hasMore: false, status: 'ready',
      });
      syncBadge(get());
      return;
    }
    let data: Partial<Persisted> = {};
    try {
      const raw = await AsyncStorage.getItem(storageKey());
      if (raw) data = JSON.parse(raw) as Partial<Persisted>;
    } catch {
      // A corrupt blob must not block Activity.
    }
    const readIds = Array.isArray(data.readIds) ? data.readIds : [];
    const deletedIds = Array.isArray(data.deletedIds) ? data.deletedIds : [];
    const mutedUsers = Array.isArray(data.mutedUsers) ? data.mutedUsers : [];
    const localDisabledKinds = Array.isArray(data.disabledKinds) ? data.disabledKinds : [];
    const handledRequests = Array.isArray(data.handledRequests) ? data.handledRequests : [];
    const backgroundNotifications = freshSection((await readBackgroundContent())?.notifications) ?? [];
    if (auth?.currentUser?.uid !== uid) return;
    if (backgroundNotifications.length) {
      set({ notifications: backgroundNotifications.map(notificationFromRow).filter((row): row is AppNotification => Boolean(row))
        .filter((row) => !deletedIds.includes(row.id))
        .map((row) => readIds.includes(row.id) ? { ...row, read: true } : row),
        mutedUsers, disabledKinds: localDisabledKinds.filter((kind) => isAllowedNotificationKind(kind)),
        settings: { ...DEFAULT_NOTIFICATION_SETTINGS, ...data.settings },
      });
      syncBadge(get());
    }
    // The Worker is authoritative for notification rows and account preferences.
    const [remote, remoteSettings] = await Promise.all([fetchNotificationPage(1), loadRemoteSettings()]);
    if (auth?.currentUser?.uid !== uid) return;
    const savedNotificationSettings = remoteSettings?.notificationSettings;
    const remoteDisabledKinds = remoteSettings?.notificationDisabledKinds;
    const settings = {
      ...DEFAULT_NOTIFICATION_SETTINGS,
      ...((savedNotificationSettings && typeof savedNotificationSettings === 'object'
        ? savedNotificationSettings
        : data.settings) as Partial<NotificationSettingsState> | undefined),
    };
    const rawDisabledKinds = Array.isArray(remoteDisabledKinds)
      ? remoteDisabledKinds as NotificationKind[]
      : localDisabledKinds;
    const disabledKinds = [...new Set([
      ...rawDisabledKinds.filter((kind) => isAllowedNotificationKind(kind)),
      ...disabledKindsForSettings(settings),
    ])];
    const notifications = (remote ?? backgroundNotifications)
      .map(notificationFromRow)
      .filter((row): row is AppNotification => Boolean(row))
      .filter((row) => !deletedIds.includes(row.id))
      .map((row) => (readIds.includes(row.id) ? { ...row, read: true } : row));

    set({
      notifications,
      followRequests: get().followRequests.filter(
        (request) => !handledRequests.includes(request.username)
      ),
      readIds,
      deletedIds,
      mutedUsers,
      disabledKinds,
      handledRequests,
      settings,
      page: 1,
      hasMore: notifications.length > PAGE_SIZE,
      status: 'ready',
    });
    syncBadge(get());
    persist(get());
  },

  refresh: async () => {
    const owner = auth?.currentUser?.uid;
    set({ refreshing: true });
    const remote = await fetchNotificationPage(1);
    if (auth?.currentUser?.uid !== owner) return;
    // A failed call keeps the rows already on screen.
    const fresh = remote
      ? remote
          .map(notificationFromRow)
          .filter((row): row is AppNotification => Boolean(row))
          .filter((row) => !get().deletedIds.includes(row.id))
          .map((row) => (get().readIds.includes(row.id) ? { ...row, read: true } : row))
      : get().notifications;
    set({
      notifications: fresh.sort((a, b) => (a.at < b.at ? 1 : -1)),
      refreshing: false,
      page: 1,
      hasMore: fresh.length > PAGE_SIZE,
    });
    syncBadge(get());
    persist(get());
  },

  loadMore: async () => {
    const state = get();
    if (state.loadingMore || !state.hasMore) return;
    set({ loadingMore: true });
    await new Promise((resolve) => setTimeout(resolve, 350));
    set({
      page: state.page + 1,
      hasMore: state.page * PAGE_SIZE < state.notifications.length,
      loadingMore: false,
    });
  },

  setFilter: (filter) => set({ filter }),

  markAsRead: (id) => {
    const row = get().notifications.find((item) => item.id === id);
    if (!row || row.read) return;
    set((state) => ({
      notifications: state.notifications.map((item) =>
        item.id === id ? { ...item, read: true } : item
      ),
      readIds: [...new Set([...state.readIds, id])],
    }));
    syncBadge(get());
    persist(get());
    void dismissReadPushNotifications({ id });
    markNotificationRead(id).catch(() => {
      // The local read state holds while the route is missing.
    });
  },

  markAllRead: () => {
    const ids = get().notifications.map((row) => row.id);
    set((state) => ({
      notifications: state.notifications.map((row) => ({ ...row, read: true })),
      readIds: [...new Set([...state.readIds, ...ids])],
    }));
    syncBadge(get());
    persist(get());
    void dismissReadPushNotifications({ all: true });
    markAllNotificationsRead().catch(() => {});
  },

  remove: (id) => {
    set((state) => ({
      notifications: state.notifications.filter((row) => row.id !== id),
      deletedIds: [...new Set([...state.deletedIds, id])],
    }));
    syncBadge(get());
    persist(get());
    deleteNotificationRemote(id).catch(() => {});
  },

  clearAll: () => {
    const ids = get().notifications.map((row) => row.id);
    set((state) => ({
      notifications: [],
      deletedIds: [...new Set([...state.deletedIds, ...ids])],
    }));
    syncBadge(get());
    persist(get());
  },

  muteUser: (username) => {
    set((state) => ({ mutedUsers: [...new Set([...state.mutedUsers, username])], toast: null }));
    syncBadge(get());
    persist(get());
    muteNotificationUser(username).catch(() => {});
  },

  unmuteUser: (username) => {
    set((state) => ({ mutedUsers: state.mutedUsers.filter((item) => item !== username) }));
    syncBadge(get());
    persist(get());
  },

  disableKind: (kind) => {
    set((state) => ({ disabledKinds: [...new Set([...state.disabledKinds, kind])] }));
    syncBadge(get());
    persist(get());
  },

  enableKind: (kind) => {
    set((state) => ({ disabledKinds: state.disabledKinds.filter((item) => item !== kind) }));
    syncBadge(get());
    persist(get());
  },

  followBack: (username) => {
    const profile = useProfileStore.getState();
    const already = (profile.following[profile.me] ?? []).includes(username);
    if (!already) profile.toggleFollow(username);
    const related = get().notifications.filter(
      (row) =>
        (row.actor === username || row.suggestedUser === username) &&
        (row.kind === 'follow' || row.kind === 'suggested')
    );
    for (const row of related) get().markAsRead(row.id);
    set({
      toast: {
        id: `${Date.now()}`,
        text: already ? `Unfollowed @${username}` : `Following @${username}`,
        avatar: profile.users[username]?.avatar,
      },
    });
  },

  acceptRequest: (id) => {
    const request = get().followRequests.find((item) => item.id === id);
    if (!request) return;
    const { username } = request;
    const profile = useProfileStore.getState();
    const followers = profile.following[username] ?? [];
    if (!followers.includes(profile.me)) {
      useProfileStore.setState({
        following: { ...profile.following, [username]: [...followers, profile.me] },
      });
    }
    set((state) => ({
      followRequests: state.followRequests.filter((item) => item.id !== id),
      handledRequests: [...new Set([...state.handledRequests, username])],
      notifications: state.notifications.map((row) =>
        row.actor === username && row.kind === 'follow_request' ? { ...row, read: true } : row
      ),
      toast: {
        id: `${Date.now()}`,
        text: `Accepted @${username}`,
        avatar: profile.users[username]?.avatar,
      },
    }));
    syncBadge(get());
    persist(get());
    acceptFollowRequestRemote(username).catch(() => {});
  },

  syncFollowRequests: async () => {
    const remote = await fetchFollowRequestQueue();
    if (!remote) return;
    set((state) => {
      const known = new Set(remote.map((row) => row.username));
      const deviceOnly = state.followRequests.filter(
        (row) => !known.has(row.username) && !state.handledRequests.includes(row.username)
      );
      return {
        followRequests: [
          ...remote.filter((row) => !state.handledRequests.includes(row.username)),
          ...deviceOnly,
        ],
      };
    });
    persist(get());
  },

  rejectRequest: (id) => {
    const request = get().followRequests.find((item) => item.id === id);
    if (!request) return;
    set((state) => ({
      followRequests: state.followRequests.filter((item) => item.id !== id),
      handledRequests: [...new Set([...state.handledRequests, request.username])],
      notifications: state.notifications.filter(
        (row) => !(row.actor === request.username && row.kind === 'follow_request')
      ),
      toast: { id: `${Date.now()}`, text: `Deleted request from @${request.username}` },
    }));
    syncBadge(get());
    persist(get());
    rejectFollowRequestRemote(request.username).catch(() => {});
  },

  acceptAllRequests: () => {
    const requests = get().followRequests;
    if (!requests.length) return;
    const profile = useProfileStore.getState();
    const following = { ...profile.following };
    for (const request of requests) {
      const list = following[request.username] ?? [];
      if (!list.includes(profile.me)) following[request.username] = [...list, profile.me];
    }
    useProfileStore.setState({ following });
    set((state) => ({
      followRequests: [],
      handledRequests: [...new Set([...state.handledRequests, ...requests.map((item) => item.username)])],
      notifications: state.notifications.map((row) =>
        row.kind === 'follow_request' ? { ...row, read: true } : row
      ),
      toast: { id: `${Date.now()}`, text: `Accepted ${requests.length} requests` },
    }));
    syncBadge(get());
    persist(get());
    for (const request of requests) acceptFollowRequestRemote(request.username).catch(() => {});
  },

  rejectAllRequests: () => {
    const requests = get().followRequests;
    if (!requests.length) return;
    set((state) => ({
      followRequests: [],
      handledRequests: [...new Set([...state.handledRequests, ...requests.map((item) => item.username)])],
      notifications: state.notifications.filter((row) => row.kind !== 'follow_request'),
      toast: { id: `${Date.now()}`, text: 'Follow requests deleted' },
    }));
    syncBadge(get());
    persist(get());
    for (const request of requests) rejectFollowRequestRemote(request.username).catch(() => {});
  },

  receive: (notification) => {
    if (!isAllowedNotificationKind(notification.kind)) return;
    const row: AppNotification = { ...notification, read: false };
    set((state) => ({
      notifications: [row, ...state.notifications.filter((item) => item.id !== row.id)],
      readIds: state.readIds.filter((id) => id !== row.id),
      toast: {
        id: row.id,
        text: notificationSentence(row),
        avatar: actorAvatar(row),
        route: routeForNotification(row),
      },
    }));
    syncBadge(get());
    persist(get());
  },

  flash: (text) => set({ toast: { id: `${Date.now()}`, text } }),

  dismissToast: () => set({ toast: null }),

  updateSettings: (patch) => {
    const settings = { ...get().settings, ...patch };
    const disabledKinds = [...new Set([
      ...get().disabledKinds.filter((kind) => !MANAGED_KINDS.includes(kind)),
      ...disabledKindsForSettings(settings),
    ])];
    set({ settings, disabledKinds });
    persist(get());
    syncBadge(get());
    saveNotificationSettings(settings).catch(() => {});
  },
}));

 
if (auth) {
  onAuthStateChanged(auth, (user) => {
    useNotificationStore.setState({
      notifications: [],
      followRequests: [],
      status: 'idle',
      refreshing: false,
      loadingMore: false,
      page: 1,
      hasMore: false,
      filter: 'all',
      mutedUsers: [],
      disabledKinds: [],
      readIds: [],
      deletedIds: [],
      handledRequests: [],
      settings: DEFAULT_NOTIFICATION_SETTINGS,
      toast: null,
    });
    if (user) void useNotificationStore.getState().hydrate();
  });
}

/* -------------------------------------------------------------------------- */
/* Selectors                                                                  */
/* -------------------------------------------------------------------------- */

/** The number on the heart. Hidden rows and muted people do not count. */
export function useUnreadNotifications(): number {
  return useNotificationStore(
    (state) =>
      state.notifications.filter((row) => !row.read && isVisible(row, state)).length
  );
}

/**
 * The rows for the active tab, as a plain function.
 *
 * Not a selector that returns a new array: React calls a store selector twice
 * per render, and two fresh arrays would spin the component forever.
 */
export function selectVisibleNotifications(
  state: Pick<NotificationState, 'notifications' | 'filter' | 'mutedUsers' | 'disabledKinds'>
): AppNotification[] {
  return state.notifications.filter(
    (row) =>
      isVisible(row, state) && (state.filter === 'all' || filterForKind(row.kind) === state.filter)
  );
}

/** The rows the list should show for the active tab. */
export function visibleNotifications(
  state: Pick<NotificationState, 'notifications' | 'filter' | 'mutedUsers' | 'disabledKinds'>
): AppNotification[] {
  return state.notifications.filter(
    (row) =>
      isVisible(row, state) && (state.filter === 'all' || filterForKind(row.kind) === state.filter)
  );
}

export { PAGE_SIZE };
