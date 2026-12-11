import { ProfileScreen } from '@/components/profile/ProfileScreen';

/**
 * /profile — your own profile.
 *
 * Deep link:
 *   esogram://profile              (optional ?username=alex_travels)
 *   https://esogram.app/profile
 *
 * A handle in the path is handled by `app/profile/[username]/index.tsx`.
 */
export default function ProfileTabScreen() {
  return <ProfileScreen />;
}
