/**
 * Deep link: esogram://create/story and https://esogram.app/create/story
 *
 * Opens the same gallery picker as the bottom + button, in Story mode. A
 * picked item opens the editor with Your Story and Next.
 */
import { Redirect } from 'expo-router';

export default function CreateStoryRoute() {
  return <Redirect href="/create-flow/gallery?mode=story" />;
}
