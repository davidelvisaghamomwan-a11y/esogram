/**
 * /create — the Create action as a route.
 *
 * `esogram://create` and `https://esogram.app/create` open the camera first,
 * exactly like the big + in the bottom bar. The camera has a gallery button.
 */
import { Redirect } from 'expo-router';

export default function CreateRoute() {
  return <Redirect href="/create-flow/camera?mode=post" />;
}
