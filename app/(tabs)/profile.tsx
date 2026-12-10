import { ProfileScreen } from '@/components/profile/ProfileScreen';

/**
 * /profile — your own profile.
 *
 * Deep link:
 *   instaclone://profile              (optional ?username=alex_travels)
 *   https://instaclone.app/profile
 *
 * A handle in the path is handled by `app/profile/[username]/index.tsx`.
 */
export default function ProfileTabScreen() {
  return <ProfileScreen />;
}
