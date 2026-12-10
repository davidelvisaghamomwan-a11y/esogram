import { ProfileScreen } from '@/components/profile/ProfileScreen';

/**
 * /profile/:username — another account, or your own handle.
 *
 * Deep links:
 *   instaclone://profile/alex_travels
 *   https://instaclone.app/profile/alex_travels
 *   instaclone://profile/alex_travels?tab=reels
 */
export default function ProfileByUsernameScreen() {
  return <ProfileScreen />;
}
