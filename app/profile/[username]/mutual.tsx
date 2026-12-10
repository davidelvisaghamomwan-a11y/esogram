import { MutualListScreen } from '@/components/closefriends/MutualListScreen';

/**
 * /profile/:username/mutual
 * Deep links:
 *   instaclone://profile/alex_travels/mutual
 *   https://instaclone.app/profile/alex_travels/mutual
 */
export default function MutualFollowersRoute() {
  return <MutualListScreen />;
}
