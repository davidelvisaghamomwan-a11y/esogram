/**
 * /create — the Create action as a route.
 *
 * `esogram://create` and `https://esogram.app/create` open the camera at once,
 * exactly like the big + in the bottom bar. The old Create menu is gone.
 */
import { Redirect } from 'expo-router';

export default function CreateRoute() {
  return <Redirect href="/create-flow/camera?mode=post" />;
}
