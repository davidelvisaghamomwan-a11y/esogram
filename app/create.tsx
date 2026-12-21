/**
 * /create — the Create action as a route.
 *
 * `esogram://create` and `https://esogram.app/create` open the gallery picker
 * at once, exactly like the big + in the bottom bar.
 */
import { Redirect } from 'expo-router';

export default function CreateRoute() {
  return <Redirect href="/create-flow/gallery?mode=post" />;
}
