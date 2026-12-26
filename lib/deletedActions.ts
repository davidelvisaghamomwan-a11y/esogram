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
import { auth } from '@/lib/firebase';
import { clearBiometricLoginAfterAccountRemoval } from '@/lib/biometricLogin';
import { clearSecureTokens } from '@/lib/secureTokens';
import { SESSION_STORAGE_KEY } from '@/lib/session';
import type { DeletedInfo } from '@/data/mockDeleted';
import { useAccountStore } from '@/store/accountStore';
import { useProfileStore } from '@/store/profileStore';

/** Remove the signed-in account and every token, keeping its data. */
export async function endDeletedAccountSession(info: DeletedInfo): Promise<void> {
  const accounts = useAccountStore.getState();
  const active = accounts.active();
  if (active && active.username.toLowerCase() !== info.username.toLowerCase()) return;
  const removedUid = auth?.currentUser?.uid;
  await signOut().catch(() => {});
  if (active && active.username === info.username) {
    await accounts.removeAccount(active.id).catch(() => {});
  } else if (active) {
    await accounts.logout().catch(() => {});
  }
  await AsyncStorage.removeItem(SESSION_STORAGE_KEY).catch(() => {});
  await clearBiometricLoginAfterAccountRemoval(removedUid).catch(() => {});
  // Keep another saved account's session intact.
  if (useAccountStore.getState().active()) return;
  await clearSecureTokens().catch(() => {});
}

/**
 * Put the account back after POST /account/reactivate.
 *
 * `addAccount` restores the multi-account row and its SecureStore token. The
 * profile store was never cleared, so posts, followers, saved and archive are
 * already intact; `replaceMe` makes them visible again.
 */
export async function restoreDeletedAccountSession(info: DeletedInfo): Promise<boolean> {
  const accounts = useAccountStore.getState();
  const existing = accounts.accounts.find((account) => account.username === info.username);

  if (existing) {
    const switched = await accounts.switchAccount(existing.id);
    if (!switched) return false;
  } else {
    const added = await accounts.addAccount({
      username: info.username,
      name: info.name,
      avatar: info.avatar,
      email: info.email,
    });
    if (!added) return false;
  }

  if (useProfileStore.getState().users[info.username]) {
    useProfileStore.getState().replaceMe(info.username);
  }
  return true;
}
