import { rewriteAuthDeepLink } from '@/utils/authCallback';

/**
 * Rewrites native deep links before Expo Router resolves them.
 * Roots (`esogram://`, `esogram:///`) open the normal app entry instead of
 * an Unmatched Route, and OAuth callback returns go to /auth/callback.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return rewriteAuthDeepLink(path);
  } catch {
    return '/';
  }
}
