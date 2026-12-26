/**
 * Public runtime config.
 *
 * `EXPO_PUBLIC_*` values are bundled into the client, so this holds only the
 * Worker origin, never a secret. Set `EXPO_PUBLIC_API_URL=mock` to run the
 * screens against `lib/mocks.ts` with no network at all.
 */
const FALLBACK_API_URL = 'https://esogram-api.davidelvisaghamomwan.workers.dev';

const configured = process.env.EXPO_PUBLIC_API_URL;

export const API_BASE_URL = (configured === 'mock' ? '' : configured || FALLBACK_API_URL).replace(
  /\/+$/,
  ''
);

/** True when a Worker origin is configured; false means "use mocks". */
export const isApiConfigured = API_BASE_URL.length > 0;

/**
 * Optional CDN origin in front of the Worker and R2 media, e.g. a Cloudflare
 * custom domain. Empty means media URLs use API_BASE_URL as before. Worker
 * answers already carry absolute URLs when its `MEDIA_CDN_URL` variable is set.
 */
const configuredCdn = (process.env.EXPO_PUBLIC_MEDIA_CDN_URL ?? '').trim();
export const MEDIA_CDN_URL = /^https?:\/\//i.test(configuredCdn) ? configuredCdn.replace(/\/+$/, '') : '';

/**
 * Firebase Authentication keys, from the Firebase console (Project settings →
 * Your apps → Web app config). They are public values, safe to bundle.
 */
const rawAppId = process.env.EXPO_PUBLIC_FIREBASE_APP_ID ?? '';
const inferredSenderId = rawAppId.split(':')[1] ?? '';

export const FIREBASE_CONFIG = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || inferredSenderId || undefined,
  appId: rawAppId || undefined,
};

/** Optional Web Push VAPID public key from Firebase Console → Cloud Messaging → Web Push certificates. */
export const FIREBASE_VAPID_KEY = (process.env.EXPO_PUBLIC_FIREBASE_VAPID_KEY ?? '').trim();

/** True when the four required Firebase keys are set; false means no sign-in. */
export const isFirebaseConfigured = Boolean(
  FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.authDomain && FIREBASE_CONFIG.projectId && FIREBASE_CONFIG.appId
);

/** Google OAuth client IDs created for the Esogram Android app in Google Cloud. */
export const GOOGLE_ANDROID_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ?? '';
export const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '';
export const isGoogleConfigured = Boolean(GOOGLE_ANDROID_CLIENT_ID && GOOGLE_WEB_CLIENT_ID);

/** Meta Facebook Login app ID. Configure this public value in the Android build environment. */
export const FACEBOOK_APP_ID = process.env.EXPO_PUBLIC_FACEBOOK_APP_ID ?? '1898082017853289';
export const isFacebookConfigured = FACEBOOK_APP_ID.length > 0;
