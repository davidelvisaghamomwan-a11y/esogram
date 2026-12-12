import { Redirect } from 'expo-router';

/** Legacy create links open the same photo and video gallery as Home. */
export default function CreateSelectScreen() {
  return <Redirect href="/create/post/picker" />;
}
