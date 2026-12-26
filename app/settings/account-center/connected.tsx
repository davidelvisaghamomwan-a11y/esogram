/** Keep older connected experiences links working after their removal. */
import { Redirect } from 'expo-router';

export default function ConnectedExperiencesRedirect() {
  return <Redirect href="/settings" />;
}
