/**
 * /create/story and instaclone://create/story.
 *
 * The story flow moved to its own camera (`/story/camera`) and its own editor
 * (`/story/editor`). This route forwards, so old links, the create tab and a
 * notification all reach the same camera.
 */
import { Redirect } from 'expo-router';

export default function CreateStoryScreen() {
  return <Redirect href="/story/camera" />;
}
