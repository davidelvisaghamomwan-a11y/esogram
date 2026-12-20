/**
 * Story picker deep link — /create/story/picker.
 *
 * Opens the same Create camera and gallery picker as the bottom + button,
 * with Story mode already selected. Next opens the new Create editor in
 * Story mode.
 */
import { Redirect } from 'expo-router';

export default function StoryPickerRoute() {
  return <Redirect href="/create-flow/camera?mode=story" />;
}
