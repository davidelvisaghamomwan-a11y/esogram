import { API_BASE_URL, FIREBASE_VAPID_KEY } from './config';
import { getAuthHeaders, loadStoredSession } from './firebaseAuth';

const WEB_PUSH_CACHE_KEY = 'esogram-web-push-sub-v1';

export type WebPushStatus = 'unsupported' | 'denied' | 'default' | 'granted';

export function getWebPushPermissionState(): WebPushStatus {
  if (
    typeof window === 'undefined' ||
    typeof navigator === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function savePushToken(token: string, uid: string): Promise<boolean> {
  const headers = await getAuthHeaders();
  if (!headers.Authorization) return false;
  try {
    const cachedRaw = window.localStorage.getItem(WEB_PUSH_CACHE_KEY);
    if (cachedRaw) {
      const cached = JSON.parse(cachedRaw) as { uid?: string; token?: string; savedAt?: number };
      if (
        cached.uid === uid &&
        cached.token === token &&
        typeof cached.savedAt === 'number' &&
        Date.now() - cached.savedAt < 6 * 60 * 60 * 1000
      ) {
        return true;
      }
    }
  } catch {
    // Continue to upload token.
  }

  const res = await fetch(`${API_BASE_URL}/api/me/push-token`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify({ token, platform: 'web' }),
  });
  if (!res.ok) return false;
  try {
    window.localStorage.setItem(
      WEB_PUSH_CACHE_KEY,
      JSON.stringify({ uid, token, savedAt: Date.now() })
    );
  } catch {
    // Ignore storage errors.
  }
  return true;
}

export async function enableWebPushNotifications(promptUser: boolean): Promise<{
  status: WebPushStatus;
  registered: boolean;
}> {
  const current = getWebPushPermissionState();
  if (current === 'unsupported') {
    return { status: 'unsupported', registered: false };
  }
  let permission = current;
  if (permission === 'default') {
    if (!promptUser) return { status: 'default', registered: false };
    permission = await window.Notification.requestPermission();
  }
  if (permission !== 'granted') {
    return { status: permission, registered: false };
  }

  const registration = await navigator.serviceWorker
    .register('/firebase-messaging-sw.js', { scope: '/' })
    .then(async (reg) => {
      await navigator.serviceWorker.ready;
      return reg;
    })
    .catch(() => null);

  if (!registration || !FIREBASE_VAPID_KEY) {
    return { status: 'granted', registered: false };
  }

  const session = loadStoredSession();
  if (!session?.uid) {
    return { status: 'granted', registered: false };
  }

  try {
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(FIREBASE_VAPID_KEY),
      });
    }
    const token = JSON.stringify(subscription.toJSON());
    const registered = await savePushToken(token, session.uid);
    return { status: 'granted', registered };
  } catch {
    return { status: 'granted', registered: false };
  }
}
