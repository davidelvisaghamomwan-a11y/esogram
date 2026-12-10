/**
 * Blocked accounts link — instaclone://direct/requests/blocked
 *
 * The list lives in Settings, with the rest of the privacy controls, so this
 * route forwards there. The path exists because the Requests footer links to
 * it and a bookmark must keep working.
 */
import { Redirect } from 'expo-router';

export default function RequestsBlockedRoute() {
  return <Redirect href="/settings/blocked" />;
}
