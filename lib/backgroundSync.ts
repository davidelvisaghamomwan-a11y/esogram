/**
 * Native background sync for the Home feed.
 *
 * The OS wakes the app now and then and runs HOME_SYNC_TASK, even when the app
 * is closed. The task fetches the newest Home page for the last signed-in
 * account and saves it with `lib/feedCache.ts`, so the next open is fresh.
 *
 * The interval is only a minimum: Android (WorkManager) runs it at about that
 * time, iOS decides by itself (often at night). Needs a native rebuild after
 * the packages and config plugin are added.
 */
import { Platform } from 'react-native';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { syncLastSyncedAccount } from './feedCache';

export const HOME_SYNC_TASK = 'esogram-home-feed-sync';

/** Every hour at most; the OS may run it less often. */
const MINIMUM_INTERVAL_MINUTES = 60;

if (Platform.OS !== 'web') {
  try {
    if (!TaskManager.isTaskDefined(HOME_SYNC_TASK)) {
      TaskManager.defineTask(HOME_SYNC_TASK, async () => {
        try {
          await syncLastSyncedAccount();
          return BackgroundTask.BackgroundTaskResult.Success;
        } catch {
          return BackgroundTask.BackgroundTaskResult.Failed;
        }
      });
    }
  } catch {
    // Expo Go and web do not support native background tasks.
  }
}

/** Registers the task once. Safe to call on every app start. */
export async function registerHomeBackgroundSync(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
    if (await TaskManager.isTaskRegisteredAsync(HOME_SYNC_TASK)) return;
    await BackgroundTask.registerTaskAsync(HOME_SYNC_TASK, {
      minimumInterval: MINIMUM_INTERVAL_MINUTES,
    });
  } catch {
    // A device that does not allow background tasks keeps the foreground sync.
  }
}
