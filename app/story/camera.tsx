/**
 * Legacy Story camera link — /story/camera.
 *
 * This route now opens the same Create picker as the bottom + button, with
 * Story mode preselected. The old standalone Story camera screen is gone.
 */
import { Redirect } from 'expo-router';

export default function LegacyStoryRedirect() {
  return <Redirect href="/create-flow/camera?mode=story" />;
}
