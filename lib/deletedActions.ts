/**
 * Session side effects for the deleted / deactivated flow.
 *
 * Deactivate and Delete both remove the account from this device and clear the
 * Firebase / SecureStore session, but they deliberately do NOT call
 * AsyncStorage.clear(). Posts, followers, saved posts and the archive stay in
 * profileStore so a reactivation can bring everything back.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { signOut } from '@/lib/api';
import { clearSecureTokens } from '@/lib/secureTokens';
import { SESSION_STORAGE_KEY } from '@/lib/session';
import type { DeletedInfo } from '@/data/mockDeleted';
import { useAccountStore } from '@/store/accountStore';
import { auth } from '@/lib/firebase';
import { useProfileStore } from '@/store/profileStore';

/** Remove the signed-in account and every token, keeping its data. */
export async function endDeletedAccountSession(info: DeletedInfo): Promise<void> {
  const accounts = useAccountStore.getState();
  const active = accounts.active();
  if (active && active.username === info.username) {
    await accounts.removeAccount(active.id).catch(() => {});
  } else if (active) {
    await accounts.logout().catch(() => {});
  }
  await AsyncStorage.removeItem(SESSION_STORAGE_KEY).catch(() => {});
  await clearSecureTokens().catch(() => {});
  await signOut().catch(() => {});
}

/**
 * Put the account back after POST /account/reactivate.
 *
 * `addAccount` restores the multi-account row and its SecureStore token. The
 * profile store was never cleared, so posts, followers, saved and archive are
 * already intact; `replaceMe` makes them visible again.
 */
export async function restoreDeletedAccountSession(info: DeletedInfo): Promise<boolean> {
  const user = auth?.currentUser;
  if (!user) return false;
  return useAccountStore.getState().activateAuthenticatedAccount({
    id: user.uid,
    username: info.username,
    name: info.name,
    avatar: info.avatar,
    email: user.email ?? info.email,
    phone: user.phoneNumber ?? '',
  });
}
