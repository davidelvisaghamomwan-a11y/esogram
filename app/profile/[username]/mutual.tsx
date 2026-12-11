import { MutualListScreen } from '@/components/closefriends/MutualListScreen';

/**
 * /profile/:username/mutual
 * Deep links:
 *   esogram://profile/alex_travels/mutual
 *   https://esogram.app/profile/alex_travels/mutual
 */
export default function MutualFollowersRoute() {
  return <MutualListScreen />;
}
