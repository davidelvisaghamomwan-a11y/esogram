/**
 * Legacy Story camera link — /story/camera.
 *
 * This route opens the shared Create gallery picker in Story mode. The camera
 * button inside the picker opens the capture screen.
 */
import { Redirect } from 'expo-router';

export default function LegacyStoryRedirect() {
  return <Redirect href="/create-flow/gallery?mode=story" />;
}
