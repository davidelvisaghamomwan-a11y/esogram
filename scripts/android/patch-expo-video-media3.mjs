/**
 * Makes expo-video in Expo SDK 54 work with Media3 1.9.0.
 *
 * expo-video 3.0.16 is compiled against Media3 1.8.0. The new native modules
 * (the media editor and the audio mixer) need Media3 1.9.0, and Gradle picks
 * the highest requested version for the whole app. In Media3 1.9.0 the
 * LoadControl methods getAllocator and shouldContinuePreloading take a
 * PlayerId. The expo-video copy of DefaultLoadControl still has the 1.8.0
 * signatures, so starting any video player crashes with AbstractMethodError.
 * The app creates a video player at startup, so the app closes right away.
 *
 * This applies the same two signature changes Expo made for Media3 1.9.0
 * (expo/expo PR #44823). The module must also compile against 1.9.0;
 * the app-level version resolution does not affect its compile classpath.
 * It runs from npm postinstall and is safe to run more than once.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const target = join(
  'node_modules',
  'expo-video',
  'android',
  'src',
  'main',
  'java',
  'expo',
  'modules',
  'video',
  'player',
  'DefaultLoadControl.java',
);

if (!existsSync(target)) {
  console.warn(`[patch-expo-video-media3] ${target} not found, skipping.`);
  process.exit(0);
}

const gradleTarget = join('node_modules', 'expo-video', 'android', 'build.gradle');
if (!existsSync(gradleTarget)) {
  console.error(`[patch-expo-video-media3] ${gradleTarget} not found.`);
  process.exit(1);
}

const before = readFileSync(target, 'utf8');
let after = before;

const allocatorOld = '  public Allocator getAllocator() {';
const allocatorNew = '  public Allocator getAllocator(PlayerId playerId) {';
if (after.includes(allocatorOld)) {
  after = after.replace(allocatorOld, allocatorNew);
}

const preloadOld = `  public boolean shouldContinuePreloading(
    Timeline timeline, MediaPeriodId mediaPeriodId, long bufferedDurationUs) {`;
const preloadNew = `  public boolean shouldContinuePreloading(
    PlayerId playerId, Timeline timeline, MediaPeriodId mediaPeriodId, long bufferedDurationUs) {`;
if (after.includes(preloadOld)) {
  after = after.replace(preloadOld, preloadNew);
}

// Verify every expected edit before writing either file. A future package
// update must fail visibly instead of leaving an incomplete compatibility fix.
const gradleBefore = readFileSync(gradleTarget, 'utf8');
const versionOld = 'def androidxMedia3Version = "1.8.0"';
const versionNew = 'def androidxMedia3Version = "1.9.0"';
const gradleAfter = gradleBefore.replace(versionOld, versionNew);
if (!after.includes(allocatorNew) || !after.includes(preloadNew) || !gradleAfter.includes(versionNew)) {
  console.error('[patch-expo-video-media3] Expected Media3 methods or dependency version not found.');
  process.exit(1);
}

if (after !== before) writeFileSync(target, after);
if (gradleAfter !== gradleBefore) writeFileSync(gradleTarget, gradleAfter);
console.log('[patch-expo-video-media3] expo-video source and dependency support Media3 1.9.0.');
