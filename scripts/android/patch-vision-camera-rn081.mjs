/**
 * Makes react-native-vision-camera 4.6.4 compile with React Native 0.81.
 *
 * React Native 0.81 changed two Android base-class APIs. VisionCamera 4.6.4
 * still uses the old forms, so the Android release build fails in
 * :react-native-vision-camera:compileReleaseKotlin:
 * - BaseJavaModule no longer exposes currentActivity directly. Read it from
 *   reactApplicationContext instead.
 * - ViewManager.getExportedCustomDirectEventTypeConstants returns Map, not
 *   MutableMap. The current Kotlin compiler rejects the mismatched override.
 *
 * This script runs from npm postinstall and is safe to run more than once.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const moduleDir = join('node_modules', 'react-native-vision-camera', 'android', 'src', 'main', 'java', 'com', 'mrousavy', 'camera', 'react');
const moduleTarget = join(moduleDir, 'CameraViewModule.kt');
const managerTarget = join(moduleDir, 'CameraViewManager.kt');

if (!existsSync(moduleTarget) || !existsSync(managerTarget)) {
  console.warn('[patch-vision-camera-rn081] VisionCamera source not found, skipping.');
  process.exit(0);
}

const activityOld = 'val activity = currentActivity as? PermissionAwareActivity';
const activityNew = 'val activity = reactApplicationContext.currentActivity as? PermissionAwareActivity';
const eventOld = 'override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any>? =';
const eventNew = 'override fun getExportedCustomDirectEventTypeConstants(): Map<String, Any>? =';

const moduleBefore = readFileSync(moduleTarget, 'utf8');
const managerBefore = readFileSync(managerTarget, 'utf8');
let moduleAfter = moduleBefore.replace(activityOld, activityNew);
let managerAfter = managerBefore.replace(eventOld, eventNew);

if (!moduleAfter.includes(activityNew) || !managerAfter.includes(eventNew)) {
  console.error('[patch-vision-camera-rn081] Expected VisionCamera methods not found.');
  process.exit(1);
}

if (moduleAfter !== moduleBefore) writeFileSync(moduleTarget, moduleAfter);
if (managerAfter !== managerBefore) writeFileSync(managerTarget, managerAfter);
console.log('[patch-vision-camera-rn081] VisionCamera source supports React Native 0.81.');
