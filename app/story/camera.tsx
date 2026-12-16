/**
 * Story camera — /story/camera (esogram://story/camera), new design MAIN.
 *
 * The old full-screen live-camera design is deleted completely. This route now
 * renders the new black StoryCamera screen: gray Camera Preview box, Post /
 * Story / Reel mode selector, gray gallery square, white capture circle, flip
 * camera, + Your Story / Close Friends pills.
 */
import StoryCamera from '@/src/screens/StoryCamera';

export default function StoryCameraRoute() {
  return <StoryCamera />;
}
