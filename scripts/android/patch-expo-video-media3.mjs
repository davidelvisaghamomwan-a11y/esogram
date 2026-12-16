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
 * (expo/expo PR #44823). It runs from npm postinstall, so npm ci applies it
 * on the build machine too. It is safe to run more than once.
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

if (after === before) {
  console.log('[patch-expo-video-media3] expo-video DefaultLoadControl already supports Media3 1.9.0.');
  process.exit(0);
}

if (!after.includes(allocatorNew)) {
  console.error('[patch-expo-video-media3] Could not find getAllocator in expo-video DefaultLoadControl.');
  process.exit(1);
}

writeFileSync(target, after);
console.log('[patch-expo-video-media3] Patched expo-video DefaultLoadControl for Media3 1.9.0.');
