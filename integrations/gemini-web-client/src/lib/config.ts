const FALLBACK_API_URL = 'https://esogram-api.davidelvisaghamomwan.workers.dev';

const envApiUrl = (import.meta.env.VITE_ESOGRAM_API_URL as string | undefined)?.trim();

export const API_BASE_URL = (envApiUrl || FALLBACK_API_URL).replace(/\/+$/, '');

export const FIREBASE_CONFIG = {
  apiKey: (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined)?.trim() ?? '',
  authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined)?.trim() ?? '',
  projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined)?.trim() ?? '',
  appId: (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined)?.trim() ?? '',
  storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined)?.trim() ?? '',
  messagingSenderId:
    (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined)?.trim() ?? '',
};

export const FIREBASE_VAPID_KEY =
  (import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined)?.trim() ?? '';

export const isFirebaseConfigured = Boolean(
  FIREBASE_CONFIG.apiKey &&
    FIREBASE_CONFIG.authDomain &&
    FIREBASE_CONFIG.projectId &&
    FIREBASE_CONFIG.appId
);

/** Public Meta Facebook Login app ID (never put the App Secret in client code). */
export const FACEBOOK_APP_ID =
  (import.meta.env.VITE_FACEBOOK_APP_ID as string | undefined)?.trim() || '1898082017853289';

export const isFacebookConfigured = FACEBOOK_APP_ID.length > 0;

export const DEFAULT_PROFILE_USERNAME = 'davidaghmomwan';

export const HIDDEN_POST_IDS = new Set<string>([
  'editor-878cfaec-45f2-4d5b-b4aa-e8f13580517e',
  'c1f6882a-adc9-4d59-8d99-d40f30ae8fae',
]);
