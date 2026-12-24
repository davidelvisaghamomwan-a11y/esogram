import { useCallback, useRef } from 'react';
import { Platform } from 'react-native';

/** On iOS, wait for the first native modal to finish dismissing. */
export function useModalTransition() {
  const pending = useRef<(() => void) | null>(null);
  const afterClose = useCallback((close: () => void, next: () => void) => {
    if (Platform.OS === 'ios') {
      pending.current = next;
      close();
    } else {
      close();
      next();
    }
  }, []);
  const onDismiss = useCallback(() => {
    const next = pending.current;
    pending.current = null;
    next?.();
  }, []);
  return { afterClose, onDismiss };
}
