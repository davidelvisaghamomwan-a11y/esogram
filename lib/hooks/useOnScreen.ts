/**
 * Tells a view whether any part of it is inside the window.
 *
 * `measureInWindow` only changes when the layout changes, and scrolling does
 * not change layout. So the list that holds the view calls `notifyScroll` on
 * every scroll event, and each listener measures again at most every 80 ms.
 * That is smooth for a video and cheap for the feed.
 *
 * The view is reported off screen while the app is in the background, and it is
 * measured again when the app comes back.
 */
import { useEffect, useRef, useState } from 'react';
import { AppState, Dimensions, type View } from 'react-native';

type Listener = () => void;

const listeners = new Set<Listener>();

/** Call this from the `onScroll` of the list that holds the view. */
export function notifyScroll() {
  for (const listener of listeners) listener();
}

const CHECK_INTERVAL_MS = 80;

export function useOnScreen() {
  const ref = useRef<View | null>(null);
  const [visible, setVisible] = useState(false);
  const lastCheck = useRef(0);

  useEffect(() => {
    let alive = true;

    const measure = () => {
      const node = ref.current;
      // React Native Web has no measureInWindow on every view.
      if (!node || typeof node.measureInWindow !== 'function') return;
      node.measureInWindow((_x, y, _width, height) => {
        if (!alive) return;
        const windowHeight = Dimensions.get('window').height;
        // A zero height means the layout is not ready yet.
        const next = height > 0 && y < windowHeight && y + height > 0;
        setVisible((current) => (current === next ? current : next));
      });
    };

    const check = () => {
      const now = Date.now();
      if (now - lastCheck.current < CHECK_INTERVAL_MS) return;
      lastCheck.current = now;
      measure();
    };

    listeners.add(check);
    measure();

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') measure();
      else setVisible(false);
    });

    return () => {
      alive = false;
      listeners.delete(check);
      subscription.remove();
    };
  }, []);

  return { ref, visible };
}
