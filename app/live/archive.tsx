import { Redirect } from 'expo-router';

/** Older archive links use the server-backed Live history. */
export default function LiveArchiveScreen() {
  return <Redirect href="/live/history" />;
}
