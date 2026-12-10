/**
 * `/direct` has no screen of its own: it opens the inbox. This covers a bare
 * `instaclone://direct` link and a Back to `/direct` from another app.
 */
import { Redirect, type Href } from 'expo-router';

export default function DirectIndexScreen() {
  return <Redirect href={'/direct/inbox' as Href} />;
}
