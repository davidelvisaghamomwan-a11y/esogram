/**
 * Points the generated Android release build at a real keystore.
 *
 * `expo prebuild` writes `android/app/build.gradle` with the debug keystore on
 * the release build type, which installs for testing but cannot go to Google
 * Play. This script runs after prebuild and, when the signing environment is
 * present, adds a `release` signing config and switches the release build type
 * to it.
 *
 * Inputs (from GitHub Actions secrets, never from the repository):
 *   ANDROID_KEYSTORE_PASSWORD  keystore password
 *   ANDROID_KEY_ALIAS          key alias
 *   ANDROID_KEY_PASSWORD       key password
 *   ANDROID_KEYSTORE_PATH      optional, defaults to `release.keystore` next to app/build.gradle
 *
 * Missing signing inputs are a hard error: a temporary debug-signed APK
 * cannot update an existing installation and must never be published.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const GRADLE_PATH = join('android', 'app', 'build.gradle');

const storePassword = process.env.ANDROID_KEYSTORE_PASSWORD;
const keyAlias = process.env.ANDROID_KEY_ALIAS;
const keyPassword = process.env.ANDROID_KEY_PASSWORD;

if (!storePassword || !keyAlias || !keyPassword) {
  console.error('[signing] Required release keystore secrets are missing. Refusing to create a debug-signed release APK.');
  process.exit(1);
}

if (!existsSync(GRADLE_PATH)) {
  console.error(`[signing] ${GRADLE_PATH} not found. Run "expo prebuild" first.`);
  process.exit(1);
}

const gradle = readFileSync(GRADLE_PATH, 'utf8');

if (gradle.includes('signingConfigs.release')) {
  console.log('[signing] Release signing already configured.');
  process.exit(0);
}

const keystoreName = process.env.ANDROID_KEYSTORE_PATH ?? 'release.keystore';
const keystoreFile = join(dirname(GRADLE_PATH), keystoreName);

if (!existsSync(keystoreFile)) {
  console.error(`[signing] Keystore not found at ${keystoreFile}.`);
  process.exit(1);
}

const releaseConfig = `    signingConfigs {
        release {
            storeFile file('${keystoreName}')
            storePassword System.getenv('ANDROID_KEYSTORE_PASSWORD')
            keyAlias System.getenv('ANDROID_KEY_ALIAS')
            keyPassword System.getenv('ANDROID_KEY_PASSWORD')
        }
`;

if (!gradle.includes('signingConfigs {')) {
  console.error('[signing] No signingConfigs block in build.gradle.');
  process.exit(1);
}

let patched = gradle.replace('    signingConfigs {', releaseConfig);

// Only the release build type: its block reaches `signingConfig signingConfigs.debug`
// before any nested braces, so this cannot touch the debug build type.
const before = patched;
patched = patched.replace(
  /(release\s*\{[^}]*?)signingConfig signingConfigs\.debug/s,
  '$1signingConfig signingConfigs.release'
);

if (patched === before) {
  console.error('[signing] Could not find the release build type to patch.');
  process.exit(1);
}

writeFileSync(GRADLE_PATH, patched);
console.log(`[signing] Release build will use ${keystoreName} (alias ${keyAlias}).`);
