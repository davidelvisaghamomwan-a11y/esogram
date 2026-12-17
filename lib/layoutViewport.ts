import { useSyncExternalStore } from 'react';
import { Platform, useWindowDimensions } from 'react-native';

function subscribeToViewport(onChange: () => void) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return () => {};
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}

function browserLayoutWidth() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return 0;
  return document.documentElement?.clientWidth ?? 0;
}

/** The CSS layout viewport, rather than the zoomed visual viewport on web. */
export function useLayoutDimensions() {
  const dimensions = useWindowDimensions();
  const layoutWidth = useSyncExternalStore(subscribeToViewport, browserLayoutWidth, () => 0);
  return Platform.OS === 'web' && layoutWidth > 0
    ? { ...dimensions, width: layoutWidth }
    : dimensions;
}
