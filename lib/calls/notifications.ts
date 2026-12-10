/**
 * Local call notifications.
 *
 * Expo Go cannot receive remote push on SDK 54. These local notifications still
 * show the incoming call, the ring and the "call in progress" banner, and every
 * one carries the deep link that opens the right call screen.
 *
 *   incoming -> instaclone://direct/call/incoming/:callId
 *   ongoing  -> instaclone://direct/t/:threadId/call/audio (or /video)
 */
import { Platform } from 'react-native';
import { ensureNotificationPermission } from '@/lib/notificationApi';
import { CALL_RINGTONE_URL, type Call } from '@/lib/mockCalls';

let channelReady = false;

async function notifications() {
  const Notifications = await import('expo-notifications');
  if (Platform.OS === 'android' && !channelReady) {
    channelReady = true;
    await Notifications.setNotificationChannelAsync('calls', {
      name: 'Calls',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 900, 500, 900],
      lightColor: '#00D400',
      sound: 'default',
    });
  }
  return Notifications;
}

/** Full-screen-style incoming notification. */
export async function notifyIncomingCall(call: Call): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (!(await ensureNotificationPermission())) return false;
  try {
    const Notifications = await notifications();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: call.type === 'audio' ? 'Incoming audio call' : 'Incoming video call',
        body: `${call.username} is calling you`,
        data: {
          url: `instaclone://direct/call/incoming/${encodeURIComponent(call.id)}`,
          callId: call.id,
          threadId: call.threadId,
          callType: call.type,
          call: true,
          ringtone: CALL_RINGTONE_URL,
        },
        sound: true,
        categoryIdentifier: 'incoming_call',
        ...(Platform.OS === 'android' ? { channelId: 'calls' } : {}),
      },
      trigger: null,
    });
    return true;
  } catch {
    return false;
  }
}

/** A quiet banner when the call keeps running in the background. */
export async function notifyOngoingCall(call: Call): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (!(await ensureNotificationPermission())) return false;
  try {
    const Notifications = await notifications();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: call.type === 'audio' ? 'Audio call in progress' : 'Video call in progress',
        body: `Tap to return to your call with ${call.username}`,
        data: {
          url:
            call.type === 'audio'
              ? `instaclone://direct/t/${encodeURIComponent(call.threadId)}/call/audio`
              : call.type === 'group'
                ? `instaclone://direct/t/${encodeURIComponent(call.threadId)}/call/group`
                : `instaclone://direct/t/${encodeURIComponent(call.threadId)}/call/video`,
          callId: call.id,
          threadId: call.threadId,
        },
        sound: false,
        ...(Platform.OS === 'android' ? { channelId: 'calls' } : {}),
      },
      trigger: null,
    });
    return true;
  } catch {
    return false;
  }
}

/** "Remind me later" rings again in ten minutes. */
export async function scheduleCallReminder(call: Call): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (!(await ensureNotificationPermission())) return false;
  try {
    const Notifications = await notifications();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Missed call reminder`,
        body: `Call ${call.username} back`,
        data: {
          url: `instaclone://direct/call/incoming/${encodeURIComponent(call.id)}`,
          callId: call.id,
          threadId: call.threadId,
        },
        sound: true,
        ...(Platform.OS === 'android' ? { channelId: 'calls' } : {}),
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 600 },
    });
    return true;
  } catch {
    return false;
  }
}

/** A missed call arrives after the caller hangs up. */
export async function notifyMissedCall(call: Call): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (!(await ensureNotificationPermission())) return false;
  try {
    const Notifications = await notifications();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Missed ${call.type === 'audio' ? 'audio' : 'video'} call`,
        body: `Missed call from ${call.username}`,
        data: {
          url: `instaclone://direct/t/${encodeURIComponent(call.threadId)}`,
          callId: call.id,
          threadId: call.threadId,
        },
        sound: false,
        ...(Platform.OS === 'android' ? { channelId: 'calls' } : {}),
      },
      trigger: null,
    });
    return true;
  } catch {
    return false;
  }
}
