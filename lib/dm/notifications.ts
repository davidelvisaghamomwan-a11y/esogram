/**
 * Local notifications for direct messages.
 *
 * A new message that arrives while another screen is open shows a banner. The
 * banner carries `instaclone://direct/t/:threadId`, which `app/_layout.tsx`
 * turns into the chat screen, so a tap opens the right conversation.
 *
 * Push notifications (a message that arrives while the app is closed) need a
 * server key and a development build; Expo Go cannot show them on SDK 54. The
 * helper below degrades to nothing on web and when permission is denied.
 */
import { Platform } from 'react-native';

let prepared = false;
let granted = false;

/** Asks once for notification permission. Safe to call on every inbox open. */
export async function prepareDmNotifications(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (prepared) return granted;
  prepared = true;
  try {
    const Notifications = await import('expo-notifications');
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: true,
      }),
    });
    const current = await Notifications.getPermissionsAsync();
    const status =
      current.granted || current.ios?.status === 3
        ? current
        : await Notifications.requestPermissionsAsync();
    granted = Boolean(status.granted);
  } catch {
    granted = false;
  }
  return granted;
}

/** Shows one message banner. Returns false when notifications are off. */
export async function notifyDm(title: string, body: string, threadId: string): Promise<boolean> {
  if (Platform.OS === 'web' || !granted) return false;
  try {
    const Notifications = await import('expo-notifications');
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data: { url: `instaclone://direct/t/${threadId}` },
        sound: false,
      },
      trigger: null,
    });
    return true;
  } catch {
    return false;
  }
}
