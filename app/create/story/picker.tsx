/**
 * Story picker deep link — /create/story/picker.
 *
 * Opens the same Create gallery picker as the bottom + button, in Story mode.
 */
import { Redirect } from 'expo-router';

export default function StoryPickerRoute() {
  return <Redirect href="/create-flow/gallery?mode=story" />;
}
