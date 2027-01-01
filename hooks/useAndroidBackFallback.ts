/**
 * Android hardware Back for a screen that should never close the app.
 *
 * When this screen has no screen behind it (opened by a replace or a deep link),
 * Back would close the app. This sends Back to `fallback` instead. Handlers that
 * a screen registers later (sheets, pickers) still run first.
 */
import { useEffect } from 'react';
import { BackHandler, Platform } from 'react-native';
import { goBack } from '@/utils/navigation';

export function useAndroidBackFallback(fallback: string) {
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack(fallback);
      return true;
    });
    return () => subscription.remove();
  }, [fallback]);
}
