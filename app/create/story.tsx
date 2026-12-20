/**
 * Deep link: esogram://create/story and https://esogram.app/create/story
 *
 * Opens the same camera and gallery picker as the bottom + button, in Story
 * mode. Next opens the editor with Your Story and Close Friends sharing.
 */
import { Redirect } from 'expo-router';

export default function CreateStoryRoute() {
  return <Redirect href="/create-flow/camera?mode=story" />;
}
