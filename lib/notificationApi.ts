/**
 * Notification network + device calls.
 *
 * The Worker has the push-token route (docs/api-contract.md). The notification
 * list routes are not live yet, so every call here degrades the same way:
 * a 404 or 405 means "not supported", the store keeps the device state, and
 * anything else throws so the caller can revert.
 *
 * Push needs a development build on Android: Expo Go cannot register for remote
 * push on SDK 54. Nothing here throws on Expo Go or on the web; it returns null
 * and the in-app list still works.
 */
import Constants from 'expo-constants';
import { getAndroidFcmToken } from '@/lib/tagMessaging';
import { Platform } from 'react-native';
import { ApiError, apiRequest } from './api';
import { isApiConfigured } from './config';
import { auth } from './firebase';
import type { NotificationRow, NotificationSettingsState } from './notificationData';

type Result = 'stored' | 'unsupported';

async function send(path: string, init: RequestInit): Promise<Result> {
  if (!isApiConfigured) return 'unsupported';
  try {
    await apiRequest(path, init);
    return 'stored';
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
      return 'unsupported';
    }
    throw error;
  }
}

/** GET /api/notifications — null when the Worker does not answer. */
export async function fetchNotificationPage(page: number): Promise<NotificationRow[] | null> {
  if (!isApiConfigured) return null;
  try {
    // The Worker answers with a bare array; older shapes wrap it.
    const data = await apiRequest<NotificationRow[] | { notifications?: NotificationRow[]; items?: NotificationRow[] }>(
      `/api/notifications?page=${page}`
    );
    if (Array.isArray(data)) return data;
    return data.notifications ?? data.items ?? null;
  } catch {
    return null;
  }
}

/** PATCH /api/notifications/:id/read */
export async function markNotificationRead(id: string) {
  return send(`/api/notifications/${encodeURIComponent(id)}/read`, {
    method: 'PATCH',
    body: JSON.stringify({ read: true }),
  });
}

/** PATCH /api/notifications/read-all */
export async function markAllNotificationsRead() {
  return send('/api/notifications/read-all', {
    method: 'PATCH',
    body: JSON.stringify({ read: true }),
  });
}

/** DELETE /api/notifications/:id */
export async function deleteNotificationRemote(id: string) {
  return send(`/api/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** PATCH /api/settings/notifications — one object, every switch. */
export async function saveNotificationSettings(settings: NotificationSettingsState) {
  return send('/api/settings/notificationSettings', {
    method: 'PATCH',
    body: JSON.stringify({ value: settings }),
  });
}

/** POST /api/follow/accept — the requester becomes a follower. */
export async function acceptFollowRequestRemote(username: string) {
  return send('/api/follow/accept', {
    method: 'POST',
    body: JSON.stringify({ username }),
  });
}

/** DELETE /api/follow/request — drops the pending request. */
export async function rejectFollowRequestRemote(username: string) {
  return send(`/api/follow/request/${encodeURIComponent(username)}`, { method: 'DELETE' });
}

/** POST /api/users/:username/mute — "mute notifications from this person". */
export async function muteNotificationUser(username: string) {
  return send(`/api/users/${encodeURIComponent(username)}/mute`, {
    method: 'POST',
    body: JSON.stringify({ notifications: true }),
  });
}

/** POST /api/me/push-token — one row per device; a repeat call replaces it. */
export async function savePushToken(token: string, owner = auth?.currentUser?.uid): Promise<Result> {
  if (!isApiConfigured || !owner || auth?.currentUser?.uid !== owner) return 'unsupported';
  const user = auth.currentUser;
  const idToken = await user.getIdToken();
  if (auth.currentUser?.uid !== owner) return 'unsupported';
  // Keep the token tied to the account that registered it. The API also
  // validates the device session, and rejects a session from another owner.
  await apiRequest('/api/me/push-token', {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ token, platform: Platform.OS }),
  }, 10000, false, true);
  return 'stored';
}

/* -------------------------------------------------------------------------- */
/* Device                                                                     */
/* -------------------------------------------------------------------------- */

let handlerSetup: Promise<void> | undefined;

/**
 * Installs the foreground handler once. Called from `app/_layout.tsx`, so a
 * banner is shown even when the app is on the feed, not only on this screen.
 */
export async function configureNotificationHandler(): Promise<void> {
  if (Platform.OS === 'web') return;
  handlerSetup ??= (async () => {
    const Notifications = await import('expo-notifications');
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true,
      }),
    });
    if (Platform.OS === 'android') {
      for (const [id, name] of [['default', 'Activity'], ['messages', 'Messages']]) {
        await Notifications.setNotificationChannelAsync(id, {
          name, importance: Notifications.AndroidImportance.HIGH,
          vibrationPattern: [0, 250, 250, 250], sound: 'default', showBadge: true,
        });
      }
    }
  })().catch(() => { handlerSetup = undefined; });
  await handlerSetup;
}

/** Permission can change in system settings while the app is away. */
export async function ensureNotificationPermission(prompt = true): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  await configureNotificationHandler();
  try {
    const Notifications = await import('expo-notifications');
    const current = await Notifications.getPermissionsAsync();
    if (current.granted || current.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) return true;
    if (!prompt || !current.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/**
 * Registers this device and saves its token.
 *
 * Android uses the native FCM token, which the Worker sends to directly with
 * the Firebase service account. iOS keeps the Expo token, which Expo relays to
 * APNs. Web has no push. Both are stored by POST /api/me/push-token.
 */
export async function registerForPushToken(prompt = true): Promise<string | null> {
  const owner = auth?.currentUser?.uid;
  if (Platform.OS === 'web' || !owner) return null;
  const allowed = await ensureNotificationPermission(prompt);
  if (!allowed || auth?.currentUser?.uid !== owner) return null;
  try {
    const Notifications = await import('expo-notifications');
    if (Platform.OS === 'android') {
      const fcmToken = await getAndroidFcmToken();
      const native = fcmToken ? null : await Notifications.getDevicePushTokenAsync();
      const nativeToken = fcmToken || (typeof native?.data === 'string' ? native.data : '');
      if (nativeToken && await savePushToken(nativeToken, owner) === 'stored') return nativeToken;
      return null;
    }
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId;
    if (!projectId) return null;
    const token = await Notifications.getExpoPushTokenAsync({ projectId });
    if (token?.data && await savePushToken(token.data, owner) === 'stored') return token.data;
    return null;
  } catch {
    // Expo Go on Android: remote push is unavailable until a dev build.
    return null;
  }
}

/** The app icon badge. No-op on the web. */
export async function setAppBadge(count: number): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const Notifications = await import('expo-notifications');
    await Notifications.setBadgeCountAsync(Math.max(0, count));
  } catch {
    // Badging needs a native build.
  }
}

/** A local banner that proves the handler and the tap route on a device. */
export async function showTestNotification(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const allowed = await ensureNotificationPermission();
  if (!allowed) return false;
  try {
    const Notifications = await import('expo-notifications');
    await Notifications.scheduleNotificationAsync({
      content: {
        title: '@jordan_hikes liked your post',
        body: 'Your Kyoto lanterns photo',
        data: { notificationId: 'n-like-1', postId: '123' },
        sound: true,
      },
      trigger: null,
    });
    return true;
  } catch {
    return false;
  }
}
