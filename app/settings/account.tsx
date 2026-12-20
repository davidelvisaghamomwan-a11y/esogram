/**
 * Account Center — /settings/account
 *
 * Deep links: esogram://settings/account
 *             https://esogram.app/settings/account
 *
 * The Account Center rows now live in Settings and activity (/settings).
 * This route stays so old links and the back button still land on the one
 * settings screen instead of a second duplicate menu.
 */
import { Redirect } from 'expo-router';

export default function AccountCenterScreen() {
  return <Redirect href="/settings" />;
}
