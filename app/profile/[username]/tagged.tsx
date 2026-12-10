/**
 * /profile/:username/tagged — the Tagged tab as its own route.
 *
 * The profile screen already owns the tab UI, so this route forwards to it with
 * `?tab=tagged`. A shared web link therefore opens the same grid as the app's
 * Tagged tab. Deep links are also parsed straight to this query by
 * `utils/deepLink.ts`.
 */
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function TaggedProfileRoute() {
  const { username } = useLocalSearchParams<{ username?: string }>();
  if (!username) return <Redirect href="/profile" />;
  return <Redirect href={`/profile/${username}?tab=tagged` as never} />;
}
