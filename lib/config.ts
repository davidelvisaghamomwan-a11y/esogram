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
