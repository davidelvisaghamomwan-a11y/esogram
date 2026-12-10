/**
 * Deep link: instaclone://create/post and https://instaclone.app/create/post
 *
 * Opens the Post media picker directly. `/create/post/picker` is the picker
 * route; this file keeps the short link working from the profile "+" sheet.
 *
 * `Redirect` is used instead of a router call in an effect: on a cold start the
 * effect ran before the root layout mounted and threw.
 */
import { Redirect } from 'expo-router';

export default function CreatePostRoute() {
  return <Redirect href="/create/post/picker" />;
}
