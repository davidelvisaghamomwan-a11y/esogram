import { useEffect, useRef } from 'react';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { applyActionCode, reload } from 'firebase/auth';
import { auth } from '@/lib/firebase';

/**
 * Handles Firebase email-action links delivered through Esogram App Links.
 * Supports both a cold launch and links received while the app is running.
 */
export function useEmailVerificationHandler(): void {
  const handledCodes = useRef<Set<string>>(new Set());

  useEffect(() => {
    let active = true;

    const handleUrl = async (url: string | null) => {
      if (!url || !active) return;

      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        return;
      }

      const mode = parsed.searchParams.get('mode');
      const code = parsed.searchParams.get('oobCode');
      if (mode !== 'verifyEmail' || !code || handledCodes.current.has(code)) return;

      handledCodes.current.add(code);
      try {
        if (!auth) throw new Error('Firebase is not configured on this device.');
        await applyActionCode(auth, code);
        if (auth.currentUser) {
          await reload(auth.currentUser);
          await auth.currentUser.getIdToken(true);
        }
        if (active) router.replace('/email-verified' as never);
      } catch (error) {
        handledCodes.current.delete(code);
        const codeName = (error as { code?: string })?.code ?? '';
        const message =
          codeName === 'auth/expired-action-code'
            ? 'This verification link has expired. Request a new email verification link.'
            : codeName === 'auth/invalid-action-code'
              ? 'This verification link is invalid or has already been used.'
              : error instanceof Error
                ? error.message
                : 'We could not verify this email address.';
        if (active) router.replace({ pathname: '/email-verified', params: { error: message } } as never);
      }
    };

    void Linking.getInitialURL().then(handleUrl).catch(() => {});
    const subscription = Linking.addEventListener('url', ({ url }) => {
      void handleUrl(url);
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
}
