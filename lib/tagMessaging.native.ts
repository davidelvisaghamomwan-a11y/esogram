import { AppState, NativeModules, Platform } from 'react-native';
import { getApp } from '@react-native-firebase/app';
import { getInitialNotification, getMessaging, getToken, onMessage, onNotificationOpenedApp, onTokenRefresh } from '@react-native-firebase/messaging';
import { auth } from '@/lib/firebase';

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
      const data = message.data;
      if (!data || !message.notification || AppState.currentState !== 'active') return;
      const owner = auth?.currentUser?.uid;
      if (!owner || (data.recipientUid && data.recipientUid !== owner)) return;
      try {
        const Notifications = await import('expo-notifications');
        if (!active || auth?.currentUser?.uid !== owner || AppState.currentState !== 'active') return;
        await Notifications.scheduleNotificationAsync({
          content: { title: message.notification.title ?? 'Esogram', body: message.notification.body ?? '', data, sound: 'default' },
          trigger: { channelId: data.screen === 'chat' || data.threadId ? 'messages' : 'default' },
        });
      } catch { /* The foreground alert is optional; the row was saved on the server. */ }
    });
    void getInitialNotification(messaging).then((message) => { if (active && message?.data) onOpen(message.data); }).catch(() => {});
    return () => { active = false; stopRefresh(); stopOpen(); stopMessage(); };
  } catch { return () => {}; }
}
