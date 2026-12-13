import { NativeModules, Platform } from 'react-native';
import { getApp } from '@react-native-firebase/app';
import { getInitialNotification, getMessaging, getToken, onMessage, onNotificationOpenedApp, onTokenRefresh } from '@react-native-firebase/messaging';

export async function getAndroidFcmToken(): Promise<string | null> {
  if (Platform.OS !== 'android' || !NativeModules.RNFBAppModule) return null;
  try { return await getToken(getMessaging(getApp())); } catch { return null; }
}

export function startTagMessaging(onOpen: (data: Record<string, unknown>) => void, onToken: (token: string) => void): () => void {
  if (Platform.OS !== 'android' || !NativeModules.RNFBAppModule) return () => {};
  try {
    const messaging = getMessaging(getApp());
    let active = true;
    const stopRefresh = onTokenRefresh(messaging, onToken);
    const stopOpen = onNotificationOpenedApp(messaging, (message) => { if (message.data) onOpen(message.data); });
    const stopMessage = onMessage(messaging, async (message) => {
      if (!['tag', 'story_mention', 'caption_mention', 'comment_mention'].includes(String(message.data?.type ?? '')) || !message.notification) return;
      const Notifications = await import('expo-notifications');
      await Notifications.scheduleNotificationAsync({ content: {
        title: message.notification.title ?? 'Esogram',
        body: message.notification.body ?? '',
        data: message.data,
        sound: 'default',
      }, trigger: null });
    });
    void getInitialNotification(messaging).then((message) => { if (active && message?.data) onOpen(message.data); }).catch(() => {});
    return () => { active = false; stopRefresh(); stopOpen(); stopMessage(); };
  } catch { return () => {}; }
}
