import { Platform } from 'react-native';
import { getApp } from 'firebase/app';
import { onAuthStateChanged } from 'firebase/auth';
import { apiRequest, isApiConfigured } from './api';
import { FIREBASE_VAPID_KEY, isFirebaseConfigured } from './config';
import { auth } from './firebase';

const WEB_PUSH_CACHE_KEY = 'esogram.web-push-token.v1';
const WEB_PUSH_PROMPT_KEY = 'esogram.web-push-prompted.v1';

type BrowserPushCallbacks = {
  onForegroundMessage?: () => void;
};

export function isBrowserPushSupported(): boolean {
  return (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    isFirebaseConfigured
  );
}

async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!isBrowserPushSupported()) return null;
  try {
    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
      scope: '/',
    });
    await navigator.serviceWorker.ready;
    return registration;
  } catch {
    return null;
  }
}

async function saveWebPushToken(token: string, uid: string): Promise<boolean> {
  if (!token || !uid || !isApiConfigured) return false;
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
    // Proceed with server registration if local cache is unreadable.
  }

  try {
    await apiRequest('/api/me/push-token', {
      method: 'POST',
      body: JSON.stringify({ token, platform: 'web' }),
    }, 20000, false, true);
    try {
      window.localStorage.setItem(
        WEB_PUSH_CACHE_KEY,
        JSON.stringify({ uid, token, savedAt: Date.now() })
      );
    } catch {
      // Ignore storage failures.
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Requests browser push permission (if allowed by `promptPermission`),
 * registers `/firebase-messaging-sw.js` + FCM web token, and saves it to
 * `POST /api/me/push-token` so notifications arrive even when Esogram is closed.
 */
export async function registerBrowserPushToken(promptPermission = false): Promise<string | null> {
  if (!isBrowserPushSupported() || !auth?.currentUser || !isApiConfigured) return null;
  const uid = auth.currentUser.uid;
  if (!uid) return null;

  let permission = window.Notification.permission;
  if (permission === 'denied') return null;
  if (permission === 'default') {
    if (!promptPermission) return null;
    try {
      permission = await window.Notification.requestPermission();
    } catch {
      return null;
    }
  }
  if (permission !== 'granted') return null;

  const registration = await registerServiceWorker();
  if (!registration) return null;
  if (!FIREBASE_VAPID_KEY) return null;

  try {
    const messagingMod = await import('firebase/messaging');
    const supported = await messagingMod.isSupported().catch(() => false);
    if (!supported) return null;
    const messaging = messagingMod.getMessaging(getApp());
    const token = await messagingMod.getToken(messaging, {
      vapidKey: FIREBASE_VAPID_KEY,
      serviceWorkerRegistration: registration,
    });
    if (!token) return null;
    const saved = await saveWebPushToken(token, uid);
    return saved ? token : null;
  } catch {
    return null;
  }
}

export function startBrowserPushLifecycle(callbacks: BrowserPushCallbacks = {}): () => void {
  if (!isBrowserPushSupported() || !auth) return () => {};
  let active = true;
  let stopForeground: (() => void) | undefined;
  let clickPromptBound = false;

  const tryRegister = async (prompt: boolean) => {
    if (!active || !auth?.currentUser) return;
    await registerBrowserPushToken(prompt);
  };

  const bindFirstInteractionPrompt = () => {
    if (clickPromptBound || window.Notification.permission !== 'default') return;
    try {
      if (window.sessionStorage.getItem(WEB_PUSH_PROMPT_KEY) === '1') return;
    } catch {
      // ignore storage failure
    }
    clickPromptBound = true;
    const onFirstGesture = () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      clickPromptBound = false;
      try {
        window.sessionStorage.setItem(WEB_PUSH_PROMPT_KEY, '1');
      } catch {
        // ignore
      }
      void tryRegister(true);
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });
  };

  const stopAuth = onAuthStateChanged(auth, (user) => {
    if (!active || !user) return;
    if (window.Notification.permission === 'granted') {
      void tryRegister(false);
    } else if (window.Notification.permission === 'default') {
      bindFirstInteractionPrompt();
    }
  });

  if (FIREBASE_VAPID_KEY) {
    void import('firebase/messaging')
      .then(async (messagingMod) => {
        if (!active) return;
        const supported = await messagingMod.isSupported().catch(() => false);
        if (!supported || !active) return;
        const messaging = messagingMod.getMessaging(getApp());
        stopForeground = messagingMod.onMessage(messaging, (payload) => {
          if (!active) return;
          callbacks.onForegroundMessage?.();
          if (window.Notification.permission === 'granted' && document.visibilityState === 'hidden') {
            const title = payload.notification?.title || 'Esogram';
            const body = payload.notification?.body || '';
            if (body) {
              try {
                new window.Notification(title, {
                  body,
                  icon: '/assets/images/icon.png',
                });
              } catch {
                // Ignore Notification constructor errors in restricted browsers.
              }
            }
          }
        });
      })
      .catch(() => {});
  }

  return () => {
    active = false;
    stopAuth();
    stopForeground?.();
  };
}
