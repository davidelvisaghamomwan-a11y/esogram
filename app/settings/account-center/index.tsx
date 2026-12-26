/** Keep older Accounts Center links working after its removal from settings. */
import { Redirect } from 'expo-router';

export default function AccountsCenterRedirect() {
  return <Redirect href="/settings" />;
}
