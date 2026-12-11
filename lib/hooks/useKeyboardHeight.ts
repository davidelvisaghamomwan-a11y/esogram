/**
 * Height of the on-screen keyboard in points, or 0 when it is closed.
 *
 * Android draws edge to edge (`edgeToEdgeEnabled` in app.json), so the window
 * does not shrink when the keyboard opens. Anything that sits at the bottom of
 * the screen — a comment field, a sheet — must add this padding itself, or the
 * keys cover it.
 */
import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onShow = Keyboard.addListener(showEvent, (event) =>
      setHeight(Math.max(0, event.endCoordinates?.height ?? 0))
    );
    const onHide = Keyboard.addListener(hideEvent, () => setHeight(0));
    return () => {
      onShow.remove();
      onHide.remove();
    };
  }, []);

  return height;
}
