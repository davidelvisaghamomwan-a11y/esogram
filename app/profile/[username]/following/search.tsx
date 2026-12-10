/**
 * Following search — /profile/:username/following/search
 *
 * Deep link: instaclone://profile/alex_travels/following/search
 *
 * The same live search as followers, over the following list.
 */
import { FollowListScreen } from '@/components/follow/FollowListScreen';

export default function FollowingSearchScreen() {
  return <FollowListScreen mode="following" searchOnly autoFocus />;
}
