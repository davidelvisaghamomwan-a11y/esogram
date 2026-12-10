/**
 * Following — /profile/:username/following
 *
 * Deep links:
 *   instaclone://profile/alex_travels/following
 *   https://instaclone.app/profile/alex_travels/following
 *
 * Own profile: Following button, unfollow confirmation and category chips.
 * Other profile: Follow / Following / Requested for the signed-in viewer.
 */
import { FollowListScreen } from '@/components/follow/FollowListScreen';

export default function FollowingScreen() {
  return <FollowListScreen mode="following" />;
}
