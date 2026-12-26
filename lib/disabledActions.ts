/**
 * Side effects for the disabled-account screens.
 *
 * Keeping these here means every screen clears the same things: Firebase, the
 * session key, the active account token, app secrets, attachment URIs and the
 * persisted restriction. A screen must never leave a half-cleared session.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { signOut } from '@/lib/api';
import { logoutRemote, reactivateAccountRemote } from '@/lib/disabledApi';
import { SESSION_STORAGE_KEY } from '@/lib/session';
import { clearSecureTokens } from '@/lib/secureTokens';
import { clearBiometricLoginAfterAccountRemoval } from '@/lib/biometricLogin';
import { clearAppealAttachments } from '@/lib/disabledVault';
import { useAccountStore } from '@/store/accountStore';
import { useDisabledStore } from '@/store/disabledStore';

/** Log Out on any disabled screen. The restriction is cleared for the login form. */
export async function logOutDisabledAccount(): Promise<void> {
  await logoutRemote().catch(() => {});
  await signOut().catch(() => {});
  await AsyncStorage.removeItem(SESSION_STORAGE_KEY).catch(() => {});
  // The active account token lives in SecureStore; other accounts keep theirs.
  await useAccountStore.getState().logout().catch(() => {});
  await clearSecureTokens();
  await clearAppealAttachments();
  await useDisabledStore.getState().clearDisabled();
}

/** A self-disabled account asks the server to turn the profile back on. */
export async function reactivateDeactivatedAccount(): Promise<void> {
  await reactivateAccountRemote();
  await clearAppealAttachments();
  await useDisabledStore.getState().completeRestore();
}

/** An approved appeal is no longer a block. Go to /login to start a session. */
export async function finishApprovedAppeal(): Promise<void> {
  await clearAppealAttachments();
  await useDisabledStore.getState().completeRestore();
}

/** Delete from the rejected screen. Returns false when the server refused. */
export async function deleteDisabledAccountCompletely(): Promise<boolean> {
  const deleted = await useDisabledStore.getState().deleteAccount();
  if (!deleted) return false;
  await signOut().catch(() => {});
  await AsyncStorage.removeItem(SESSION_STORAGE_KEY).catch(() => {});
  await useAccountStore.getState().clearAll().catch(() => {});
  await clearSecureTokens();
  await clearBiometricLoginAfterAccountRemoval().catch(() => {});
  await clearAppealAttachments();
  return true;
}
