/**
 * Deep link: instaclone://create/post and https://instaclone.app/create/post
 *
 * The deep link must open the picker directly, so this route redirects to
 * /create/select. It is also the target of the profile "+" sheet.
 *
 * `Redirect` is used instead of a router call in an effect: on a cold start the
 * effect ran before the root layout mounted and threw.
 */
import { Redirect } from 'expo-router';

export default function CreatePostRoute() {
  return <Redirect href="/create/select" />;
}
