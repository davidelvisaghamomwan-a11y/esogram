import { Platform } from 'react-native';
import * as TaskManager from 'expo-task-manager';

export const BACKGROUND_NOTIFICATION_TASK = 'esogram.background-push.v1';

type RemoteNotificationPayload = {
  title?: string;
  body?: string;
  android?: {
    channelId?: string;
  };
};

type RemoteMessage = {
  messageId?: string;
  notification?: RemoteNotificationPayload;
  data?: Record<string, unknown>;
};

type MessagingInstance = {
  setBackgroundMessageHandler?: (handler: (message: RemoteMessage) => Promise<void>) => void;
  getToken?: () => Promise<string>;
};

type MessagingFactory = () => MessagingInstance;

let channelsPromise: Promise<void> | null = null;
let backgroundMessagingBound = false;

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function resolveChannelId(data: Record<string, unknown> | undefined): 'messages' | 'calls' | 'default' {
  const explicit = str(data?.channelId) || str(data?.channel_id);
  if (explicit === 'messages' || explicit === 'calls' || explicit === 'default') {
    return explicit;
  }
  const type = str(data?.type).toLowerCase();
  if (type === 'call' || type === 'incoming_call' || str(data?.callId)) {
    return 'calls';
  }
  if (type === 'message' || type === 'dm' || type === 'story_reply' || str(data?.threadId)) {
    return 'messages';
  }
  return 'default';
}

function formatFallbackCopy(data: Record<string, unknown> | undefined): { title: string; body: string } | null {
  if (!data) return null;
  const title = str(data.title) || str(data.senderName) || 'Esogram';
  const body = str(data.body) || str(data.message) || str(data.text);
  if (body) {
    return { title, body };
  }
  const actor =
    str(data.actorDisplayName) ||
    str(data.displayName) ||
    str(data.senderName) ||
    str(data.actorUsername) ||
    str(data.username);
  const type = str(data.type).toLowerCase();
  if (!actor && !type) return null;
  const handle = actor ? actor.replace(/^@/, '') : 'Someone';
  switch (type) {
    case 'message':
    case 'dm':
      return { title: 'New message', body: `${handle} sent you a message` };
    case 'like':
      return { title: 'Esogram', body: `${handle} liked your post` };
    case 'comment':
      return { title: 'Esogram', body: `${handle} commented on your post` };
    case 'follow':
      return { title: 'Esogram', body: `${handle} started following you` };
    case 'follow_request':
      return { title: 'Esogram', body: `${handle} requested to follow you` };
    case 'mention':
    case 'tag':
      return { title: 'Esogram', body: `${handle} mentioned you` };
    case 'call':
    case 'incoming_call':
      return { title: 'Incoming call', body: `${handle} is calling you` };
    default:
      return type ? { title, body: `${handle} sent you an update` } : null;
  }
}

/**
 * Creates all Android notification channels eagerly so FCM payloads targeting
 * `default`, `messages`, or `calls` never get dropped when the app is closed.
 */
export async function ensurePushChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (channelsPromise) return channelsPromise;
  channelsPromise = (async () => {
    try {
      const Notifications = await import('expo-notifications');
      await Promise.all([
        Notifications.setNotificationChannelAsync('default', {
          name: 'Activity',
          importance: Notifications.AndroidImportance.HIGH,
          vibrationPattern: [0, 220, 120, 220],
          sound: 'default',
          enableLights: true,
          showBadge: true,
        }),
        Notifications.setNotificationChannelAsync('messages', {
          name: 'Messages',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 150, 250],
          sound: 'default',
          enableLights: true,
          showBadge: true,
        }),
        Notifications.setNotificationChannelAsync('calls', {
          name: 'Calls',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 900, 500, 900],
          lightColor: '#00D400',
          sound: 'default',
          showBadge: true,
        }),
      ]);
    } catch {
      channelsPromise = null;
    }
  })();
  return channelsPromise;
}

async function handleHeadlessRemoteMessage(remoteMessage: RemoteMessage | null | undefined): Promise<void> {
  if (!remoteMessage) return;
  await ensurePushChannels();
  // When FCM carries a visible `notification` block, the OS tray already renders it while closed.
  if (remoteMessage.notification?.title || remoteMessage.notification?.body) {
    return;
  }
  const copy = formatFallbackCopy(remoteMessage.data);
  if (!copy) return;
  try {
    const Notifications = await import('expo-notifications');
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return;
    const channelId = resolveChannelId(remoteMessage.data);
    await Notifications.scheduleNotificationAsync({
      content: {
        title: copy.title,
        body: copy.body,
        data: remoteMessage.data ?? {},
        sound: 'default',
        ...(Platform.OS === 'android' ? { channelId } : {}),
      },
      trigger: null,
    });
  } catch {
    // Best-effort headless presentation.
  }
}

function resolveFirebaseMessaging(): MessagingFactory | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@react-native-firebase/messaging') as
      | MessagingFactory
      | { default?: MessagingFactory };
    if (typeof mod === 'function') return mod;
    if (mod && typeof mod.default === 'function') return mod.default;
  } catch {
    // Not available in Expo Go or web builds.
  }
  return null;
}

/**
 * Registers the headless FCM background message handler synchronously at app entry
 * so notifications still arrive and display when the app has been closed/swiped away.
 */
export function initHeadlessBackgroundPush(): void {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;

  if (!TaskManager.isTaskDefined(BACKGROUND_NOTIFICATION_TASK)) {
    TaskManager.defineTask(BACKGROUND_NOTIFICATION_TASK, async ({ data, error }) => {
      if (error) return;
      await ensurePushChannels();
      const payload = (data && typeof data === 'object' ? data : null) as Record<string, unknown> | null;
      const remoteData =
        payload?.data && typeof payload.data === 'object'
          ? (payload.data as Record<string, unknown>)
          : payload ?? undefined;
      if (remoteData && !payload?.notification) {
        const copy = formatFallbackCopy(remoteData);
        if (copy) {
          try {
            const Notifications = await import('expo-notifications');
            const permission = await Notifications.getPermissionsAsync();
            if (permission.granted) {
              const channelId = resolveChannelId(remoteData);
              await Notifications.scheduleNotificationAsync({
                content: {
                  title: copy.title,
                  body: copy.body,
                  data: remoteData,
                  sound: 'default',
                  ...(Platform.OS === 'android' ? { channelId } : {}),
                },
                trigger: null,
              });
            }
          } catch {
            // Ignore background presentation failure.
          }
        }
      }
    });
  }

  if (backgroundMessagingBound) return;
  backgroundMessagingBound = true;
  const messaging = resolveFirebaseMessaging();
  if (messaging) {
    try {
      const instance = messaging();
      instance.setBackgroundMessageHandler?.(handleHeadlessRemoteMessage);
    } catch {
      // Native Firebase messaging module unavailable in this runtime.
    }
  }
}

export async function registerBackgroundNotificationTask(): Promise<void> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;
  await ensurePushChannels();
  try {
    const Notifications = await import('expo-notifications');
    const registered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_NOTIFICATION_TASK).catch(() => false);
    if (!registered) {
      await Notifications.registerTaskAsync(BACKGROUND_NOTIFICATION_TASK);
    }
  } catch {
    // Supported only in custom dev/release builds with background remote notifications enabled.
  }
}

initHeadlessBackgroundPush();
