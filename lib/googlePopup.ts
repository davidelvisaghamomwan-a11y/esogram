import { GoogleAuthProvider, signInWithPopup, type Auth, type UserCredential } from 'firebase/auth';

/** Use Firebase's registered OAuth handler for the browser sign-in popup. */
export function openGooglePopup(auth: Auth): Promise<UserCredential> {
  const provider = new GoogleAuthProvider();
  provider.addScope('email');
  provider.addScope('openid');
  return signInWithPopup(auth, provider);
}
