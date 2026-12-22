/**
 * Height of the on-screen keyboard in points, or 0 when it is closed.
 *
 * Android draws edge to edge (`edgeToEdgeEnabled` in app.json), so the window
 * does not shrink when the keyboard opens. Anything that sits at the bottom of
 * the screen — a comment field, a sheet — must add this padding itself, or the
 * keys cover it.
 */
import { useEffect, useState } from 'react';
import { Dimensions, Keyboard, Platform } from 'react-native';

/** Height of the keyboard from its top edge down to the screen bottom. */
function coveredHeight(event: { endCoordinates?: { height?: number; screenY?: number } }): number {
  const height = Math.max(0, event.endCoordinates?.height ?? 0);
  if (Platform.OS !== 'android') return height;
  const screenY = event.endCoordinates?.screenY;
  if (!Number.isFinite(screenY) || (screenY as number) <= 0) return height;
  // Android keyboard events can leave out the suggestion bar and system bar.
  // screenY is the real top edge, so the full covered area stays under the keys.
  const screenHeight = Dimensions.get('screen').height;
  return Math.max(height, Math.max(0, screenHeight - (screenY as number)));
}

export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onShow = Keyboard.addListener(showEvent, (event) => setHeight(coveredHeight(event)));
    const onHide = Keyboard.addListener(hideEvent, () => setHeight(0));
    return () => {
      onShow.remove();
      onHide.remove();
    };
  }, []);

  return height;
}
