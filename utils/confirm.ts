/**
 * A confirmation that works on the phone and in the web preview.
 *
 * React Native's `Alert.alert` with buttons does nothing on react-native-web,
 * which made the destructive rows look dead in the browser. On the web this
 * uses `window.confirm`; on native it keeps the platform alert.
 */
import { Alert, Platform } from 'react-native';

export type ConfirmOptions = {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
};

export function confirm(options: ConfirmOptions): Promise<boolean> {
  if (Platform.OS === 'web') {
    const text = `${options.title}\n\n${options.message}`;
    const ok = typeof window !== 'undefined' ? window.confirm(text) : false;
    return Promise.resolve(ok);
  }

  return new Promise((resolve) => {
    Alert.alert(
      options.title,
      options.message,
      [
        {
          text: options.cancelLabel ?? 'Cancel',
          style: 'cancel',
          onPress: () => resolve(false),
        },
        {
          text: options.confirmLabel,
          style: options.destructive ? 'destructive' : 'default',
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    );
  });
}
