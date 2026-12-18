import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { HOME_REFRESH_TASK } from './androidHomeBackground';
import { syncBackgroundContent } from './backgroundContentSync';

if ((Platform.OS === 'android' || Platform.OS === 'ios') && !TaskManager.isTaskDefined(HOME_REFRESH_TASK)) {
  TaskManager.defineTask(HOME_REFRESH_TASK, async () => {
    try {
      await syncBackgroundContent();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      // A temporary fetch/storage error leaves the previous preview available.
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}
