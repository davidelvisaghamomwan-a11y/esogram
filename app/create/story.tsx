/**
 * Deep link: instaclone://create/story and https://instaclone.app/create/story
 *
 * Opens the Story media picker. The picker's Camera tab (and /create/camera)
 * covers the direct-to-camera case, so the short link never lands on an empty
 * screen.
 */
import { Redirect } from 'expo-router';

export default function CreateStoryRoute() {
  return <Redirect href="/create/story/picker" />;
}
