import { Platform } from 'react-native';

/** Android launchers that use dots clear them when the presented alerts are removed. */
export async function dismissReadPushNotifications(filter: { id: string } | { threadId: string } | { all: true }) {
  if (Platform.OS === 'web') return;
  try {
    const Notifications = await import('expo-notifications');
    const presented = await Notifications.getPresentedNotificationsAsync();
    await Promise.all(presented.filter(({ request }) => {
      const data = request.content.data ?? {};
      if ('id' in filter) return (data.eventId ?? data.notificationId) === filter.id;
      if ('threadId' in filter) return data.threadId === filter.threadId
        || (data.screen === 'chat' && data.id === filter.threadId);
      // Leave local call reminders, ongoing calls and other local alerts alone.
      return Boolean(data.eventId || data.notificationId || data.recipientUid || data.screen);
    }).map(({ request }) => Notifications.dismissNotificationAsync(request.identifier)));
  } catch { /* No native notification center (e.g. Expo Go). */ }
}
