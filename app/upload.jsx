import { Redirect } from 'expo-router';

/** Keep previous upload links working through the shared post composer. */
export default function UploadScreen() {
  return <Redirect href="/create/post/picker" />;
}
