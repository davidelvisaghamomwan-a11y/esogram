/**
 * Followers search — /profile/:username/followers/search
 *
 * Deep link: instaclone://profile/alex_travels/followers/search
 *
 * Full-screen live search over the same follower rows. It opens with the
 * keyboard up and keeps every follow, remove and message action.
 */
import { FollowListScreen } from '@/components/follow/FollowListScreen';

export default function FollowersSearchScreen() {
  return <FollowListScreen mode="followers" searchOnly autoFocus />;
}
