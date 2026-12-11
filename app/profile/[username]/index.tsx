import { ProfileScreen } from '@/components/profile/ProfileScreen';

/**
 * /profile/:username — another account, or your own handle.
 *
 * Deep links:
 *   esogram://profile/alex_travels
 *   https://esogram.app/profile/alex_travels
 *   esogram://profile/alex_travels?tab=reels
 */
export default function ProfileByUsernameScreen() {
  return <ProfileScreen />;
}
