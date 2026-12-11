/**
 * Followers — /profile/:username/followers
 *
 * Deep links:
 *   esogram://profile/alex_travels/followers
 *   https://esogram.app/profile/alex_travels/followers
 *
 * The owner sees Remove on each row. A visitor sees Follow, Following or
 * Requested. Search, tabs, pull-to-refresh and the suggested row live in the
 * shared list component.
 */
import { FollowListScreen } from '@/components/follow/FollowListScreen';

export default function FollowersScreen() {
  return <FollowListScreen mode="followers" />;
}
