import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { router, useRootNavigationState, type Href } from 'expo-router';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import {
  configureNotificationHandler, ensureNotificationPermission, markNotificationRead,
  registerForPushToken, savePushToken, setAppBadge,
} from '@/lib/notificationApi';
import { ensurePushChannels, registerBackgroundNotificationTask } from '@/lib/backgroundPush';
import { startBrowserPushLifecycle } from '@/lib/browserPush';
import { dismissReadPushNotifications } from '@/lib/pushPresentation';
import { startTagMessaging } from '@/lib/tagMessaging';
import { useDmStore } from '@/store/dmStore';
import { useNotificationStore } from '@/store/notificationStore';
import { routeForPushData } from '@/utils/notificationDeepLink';
import { RESUME_DEFER_MS, RESUME_MIN_REFRESH_GAP_MS, RESUME_PUSH_REREGISTER_MS, shouldRunResumeWork } from '@/lib/resumeOptimizer';
import { markResumePhase } from '@/lib/resumeTiming';
import { createPushRegistrationRetry } from '@/lib/pushRegistrationRetry';

type PushData = Record<string, unknown>;

export function usePushLifecycle(pathname: string, blocked: boolean) {
  const navigationReady = Boolean(useRootNavigationState()?.key);
  const [owner, setOwner] = useState<string | null>(null);
  const [pending, setPending] = useState<PushData[]>([]);
  const handled = useRef(new Map<string, number>());
  const registerOnEntry = useRef<(() => void) | null>(null);
  const isAuthPath = pathname === '/' || pathname === '/login' || pathname === '/finish-signup';

  useEffect(() => {
    if (!auth) return;
    if (Platform.OS === 'web') {
      return startBrowserPushLifecycle({
        onForegroundMessage: () => {
          const activity = useNotificationStore.getState();
          if (activity.status === 'idle') void activity.hydrate();
          else if (activity.status === 'ready' && !activity.refreshing) void activity.refresh();
          void useDmStore.getState().syncThreads();
        },
      });
    }
    const instance = auth;
    let active = true;
    let activeOwner: string | null = null;
    let lastRefreshAt = 0;
    let lastRegisterAt = 0;
    let resumeTimer: ReturnType<typeof setTimeout> | null = null;
    let inFlight = false;
    let retryAfter = false;
    let registrationFailed = false;
    let needsPermissionPrompt = false;
    let subscription: { remove(): void } | undefined;
    let receiveSubscription: { remove(): void } | undefined;

    const refresh = () => {
      if (!active || AppState.currentState !== 'active' || !activeOwner || instance.currentUser?.uid !== activeOwner) return;
      const activity = useNotificationStore.getState();
      if (activity.status === 'idle') void activity.hydrate();
      else if (activity.status === 'ready' && !activity.refreshing) void activity.refresh();
      const dm = useDmStore.getState();
      void dm.syncThreads();
      if (dm.activeThreadId) void dm.loadMessages(dm.activeThreadId);
    };
    const retry = createPushRegistrationRetry(() => { void register(); },
      () => active && AppState.currentState === 'active' && !!activeOwner && instance.currentUser?.uid === activeOwner);
    const register = async () => {
      if (!active || !activeOwner || instance.currentUser?.uid !== activeOwner) return;
      if (inFlight) { retryAfter = true; return; }
      inFlight = true;
      const uid = activeOwner;
      const prompt = needsPermissionPrompt;
      needsPermissionPrompt = false;
      try {
        const token = await registerForPushToken(prompt);
        if (active && activeOwner === uid && instance.currentUser?.uid === uid) {
          registrationFailed = !token;
          if (token) { retry.reset(); lastRegisterAt = Date.now(); }
          else retry.failed();
        }
      } catch {
        if (active && activeOwner === uid && instance.currentUser?.uid === uid) {
          registrationFailed = true;
          retry.failed();
        }
      }
      finally {
        inFlight = false;
        if (retryAfter) { retryAfter = false; void register(); }
      }
    };

    const clearResumeTimer = () => {
      if (resumeTimer) { clearTimeout(resumeTimer); resumeTimer = null; }
    };

    registerOnEntry.current = () => { void register(); };

    const stopAuth = onAuthStateChanged(instance, (user) => {
      if (!active) return;
      const previous = activeOwner;
      activeOwner = user?.uid ?? null;
      if (previous !== activeOwner) { retry.reset(); registrationFailed = false; lastRegisterAt = 0; }
      setOwner(activeOwner);
      if (previous && previous !== activeOwner) {
        setPending([]);
        void dismissReadPushNotifications({ all: true });
        void setAppBadge(0);
      }
      if (!user) return;
      needsPermissionPrompt = true;
      lastRefreshAt = Date.now();
      void register();
      refresh();
      // Register the background sync job for every signed-in user, even before
      // Home finishes loading, so closing the app never leaves it unscheduled.
      void import('@/lib/androidHomeBackground')
        .then(({ registerAndroidHomeRefresh }) => registerAndroidHomeRefresh())
        .catch(() => {});
    });

    const open = (data: PushData) => {
      if (active && routeForPushData(data)) {
        setPending((queue) => [...queue.slice(-7), data]);
      }
    };
    const stopFcm = startTagMessaging(open, (token) => {
      const uid = activeOwner;
      if (uid) void ensureNotificationPermission(false).then((allowed) => {
        if (allowed && active && activeOwner === uid) return savePushToken(token, uid);
      }).catch(() => {});
    });
    void ensurePushChannels();
    void registerBackgroundNotificationTask();
    void configureNotificationHandler();
    void import('expo-notifications').then(async (Notifications) => {
      if (!active) return;
      const handleResponse = (response: Awaited<ReturnType<typeof Notifications.getLastNotificationResponseAsync>>) => {
        if (!active || !response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
        open(response.notification.request.content.data ?? {});
        void Notifications.clearLastNotificationResponseAsync().catch(() => {});
      };
      subscription = Notifications.addNotificationResponseReceivedListener(handleResponse);
      receiveSubscription = Notifications.addNotificationReceivedListener(refresh);
      handleResponse(await Notifications.getLastNotificationResponseAsync());
    }).catch(() => {});

    const state = AppState.addEventListener('change', (next) => {
      if (next === 'background') {
        clearResumeTimer();
        retry.pause();
        return;
      }
      if (next !== 'active') return;
      clearResumeTimer();
      // Let the first frame paint before any network, token or push work.
      resumeTimer = setTimeout(() => {
        resumeTimer = null;
        if (!active || AppState.currentState !== 'active' || !activeOwner || instance.currentUser?.uid !== activeOwner) return;
        const now = Date.now();
        if (shouldRunResumeWork(lastRefreshAt, now, RESUME_MIN_REFRESH_GAP_MS)) {
          lastRefreshAt = now;
          markResumePhase('pushRefreshStart');
          refresh();
        }
        if (registrationFailed || shouldRunResumeWork(lastRegisterAt, now, RESUME_PUSH_REREGISTER_MS)) {
          void register();
        }
      }, RESUME_DEFER_MS);
    });
    return () => {
      active = false;
      clearResumeTimer();
      registerOnEntry.current = null;
      retry.reset();
      stopAuth();
      stopFcm();
      state.remove();
      subscription?.remove();
      receiveSubscription?.remove();
    };
  }, []);

  useEffect(() => {
    if (owner && navigationReady && !blocked && !isAuthPath) registerOnEntry.current?.();
  }, [blocked, isAuthPath, navigationReady, owner]);

  useEffect(() => {
    // The login/index screen replaces itself with Home during session restore.
    // Wait until that completes so it cannot overwrite a killed-state tap.
    if (!owner || !navigationReady || blocked || isAuthPath || !pending.length) return;
    const [data] = pending;
    setPending((queue) => queue.filter((item) => item !== data));
    if (data.recipientUid && data.recipientUid !== owner) return;
    const route = routeForPushData(data);
    if (!route) return;
    const now = Date.now();
    const eventId = typeof data.eventId === 'string' ? data.eventId : data.notificationId;
    const key = typeof eventId === 'string' && eventId ? eventId : route;
    const previous = handled.current.get(key);
    for (const [id, at] of handled.current) if (now - at > 3000) handled.current.delete(id);
    if (previous !== undefined && now - previous < 3000) return;
    handled.current.set(key, now);
    if (typeof eventId === 'string' && eventId) {
      const id = eventId;
      const activity = useNotificationStore.getState();
      if (activity.notifications.some((row) => row.id === id)) activity.markAsRead(id);
      else void markNotificationRead(id).then(() => {
        if (auth?.currentUser?.uid === owner) return useNotificationStore.getState().refresh();
      }).catch(() => {});
    }
    router.push(route as Href);
  }, [blocked, isAuthPath, navigationReady, owner, pending]);
}
