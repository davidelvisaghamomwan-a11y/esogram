import { CloseFriendsStoriesScreen } from '@/components/closefriends/CloseFriendsStoriesScreen';

/**
 * /story/close-friends
 * Deep link: instaclone://story/close-friends
 *
 * The static file wins over /story/:username, so "close-friends" is never read
 * as a handle.
 */
export default function CloseFriendsStoriesRoute() {
  return <CloseFriendsStoriesScreen />;
}
