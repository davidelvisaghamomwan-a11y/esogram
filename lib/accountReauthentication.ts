import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import {
  EmailAuthProvider,
  FacebookAuthProvider,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  type User,
} from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { facebookAccessTokenFromResult, facebookAuthErrorMessage, useFacebookAuthRequest } from '@/lib/facebookAuth';
import { signInWithGoogleNative, signOutGoogleNative } from '@/lib/googleSignIn';

export type AccountAuthMethod = 'password' | 'google' | 'facebook' | 'unsupported';

export function accountAuthMethod(user: User): AccountAuthMethod {
  const providers = user.providerData.map((provider) => provider.providerId);
  if (providers.includes('password') && user.email) return 'password';
  if (providers.includes('google.com')) return 'google';
  if (providers.includes('facebook.com')) return 'facebook';
  return 'unsupported';
}

type FacebookPrompt = ReturnType<typeof useFacebookAuthRequest>[2];

/** Reauthenticate the same Firebase user before requesting account removal. */
export async function reauthenticateAccount(user: User, password: string, promptFacebook: FacebookPrompt): Promise<void> {
  if (!auth || auth.currentUser?.uid !== user.uid) throw new Error('The signed-in account changed. Please try again.');
  const method = accountAuthMethod(user);
  try {
    if (method === 'password') {
      if (!password || !user.email) throw new Error('Enter your password to continue.');
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
    } else if (method === 'google' && Platform.OS !== 'web') {
      await signOutGoogleNative();
      const result = await signInWithGoogleNative();
      if (result.status === 'cancelled') throw new Error('Verification was cancelled.');
      if (result.status === 'failed') throw new Error(result.message);
      await reauthenticateWithCredential(user, GoogleAuthProvider.credential(result.idToken));
    } else if (method === 'facebook' && Platform.OS !== 'web') {
      const result = await promptFacebook();
      const accessToken = facebookAccessTokenFromResult(result);
      if (!accessToken) throw new Error(facebookAuthErrorMessage(result) ?? 'Verification was cancelled.');
      await reauthenticateWithCredential(user, FacebookAuthProvider.credential(accessToken));
    } else if (method === 'google' || method === 'facebook') {
      const provider = method === 'google' ? new GoogleAuthProvider() : new FacebookAuthProvider();
      if (method === 'google') provider.setCustomParameters({ prompt: 'select_account' });
      await reauthenticateWithPopup(user, provider);
    } else {
      throw new Error('This sign-in method cannot be verified in this app.');
    }
    if (auth.currentUser?.uid !== user.uid) throw new Error('The signed-in account changed. Please try again.');
    await user.getIdToken(true);
    if (auth.currentUser?.uid !== user.uid) throw new Error('The signed-in account changed. Please try again.');
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
    if (['auth/wrong-password', 'auth/invalid-credential', 'auth/invalid-login-credentials'].includes(code)) {
      throw new Error(method === 'password' ? 'Incorrect password. Please try again.' : 'Could not verify this account. Please try again.');
    }
    if (code === 'auth/user-mismatch') throw new Error('Choose the account you are signed in with.');
    if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(code)) throw new Error('Verification was cancelled.');
    throw error;
  }
}

export function useAccountReauthentication() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [facebookRequest, , promptFacebook] = useFacebookAuthRequest();

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    void (auth?.authStateReady() ?? Promise.resolve()).then(() => {
      if (!active) return;
      if (!auth) { setReady(true); return; }
      unsubscribe = onAuthStateChanged(auth, (next) => { setUser(next); setReady(true); });
    }).catch(() => { if (active) setReady(true); });
    return () => { active = false; unsubscribe(); };
  }, []);

  const method = user ? accountAuthMethod(user) : 'unsupported';
  const verify = async (password: string) => {
    if (!user) throw new Error('Sign in to verify your account.');
    if (method === 'facebook' && Platform.OS !== 'web' && !facebookRequest) {
      throw new Error('Facebook sign-in is unavailable. Please try again.');
    }
    await reauthenticateAccount(user, password, promptFacebook);
  };
  return { user, ready, method, verify };
}
