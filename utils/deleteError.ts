import { Alert, Platform } from 'react-native';

/** Report a failed optimistic deletion even after the original screen closes. */
export function showDeleteError(item: string) {
  const title = `Could not delete ${item}`;
  const message = 'Check your connection and try again.';
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.alert(`${title}. ${message}`);
  else Alert.alert(title, message);
}
