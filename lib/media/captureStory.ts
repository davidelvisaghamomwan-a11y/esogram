import type { View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

/** Capture the story canvas without the editor controls. */
export function captureStory(view: View): Promise<string> {
  return captureRef(view, { format: 'jpg', quality: 0.95, result: 'tmpfile' });
}
