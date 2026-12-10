/**
 * /feed — the deep link alias for the Home tab.
 *
 * `instaclone://feed` and `https://instaclone.app/feed` land here. The feed
 * lives inside the tab group at /home, so this route redirects instead of
 * mounting a second copy without a tab bar.
 */
import { Redirect } from 'expo-router';

export default function FeedAlias() {
  return <Redirect href="/home" />;
}
