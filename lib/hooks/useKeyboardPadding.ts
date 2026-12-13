/**
 * Bottom padding an Android screen must add itself when the keyboard opens.
 *
 * The app draws edge to edge, so there are two cases on a phone:
 *
 *   - the window does not shrink for the keyboard (edge to edge, and every
 *     Modal window): the screen must add the keyboard height as padding;
 *   - the window does shrink (an older device that still resizes): the system
 *     already made room, and adding the height again would double the gap.
 *
 * The hook compares the window height before and during the keyboard to pick
 * one. iOS keeps using `KeyboardAvoidingView`, so this returns 0 there.
 */
import { useEffect, useRef, useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { useKeyboardHeight } from './useKeyboardHeight';

export function useKeyboardPadding(): number {
  const keyboard = useKeyboardHeight();
  const { height } = useWindowDimensions();
  const closedHeight = useRef(height);
  const [padding, setPadding] = useState(0);

  useEffect(() => {
    if (Platform.OS === 'ios') {
      setPadding(0);
      return;
    }
    if (keyboard === 0) {
      closedHeight.current = height;
      setPadding(0);
      return;
    }
    // A smaller window means the system already moved the content.
    const windowShrank = height < closedHeight.current - 1;
    setPadding(windowShrank ? 0 : keyboard);
  }, [height, keyboard]);

  return padding;
}
