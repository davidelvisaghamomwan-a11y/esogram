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

      // Firebase Hosting links can wrap the original action URL in a
      // `link` or `deep_link_id` query parameter. Unwrap those safely.
      const pending = [url];
      const visited = new Set<string>();
      let mode: string | null = null;
      let code: string | null = null;
      while (pending.length && visited.size < 6 && !code) {
        const candidate = pending.shift()!;
        if (visited.has(candidate)) continue;
        visited.add(candidate);
        try {
          const parsed = new URL(candidate);
          mode = parsed.searchParams.get('mode') ?? mode;
          code = parsed.searchParams.get('oobCode') ?? code;
          for (const key of ['link', 'deep_link_id', 'continueUrl']) {
            const nested = parsed.searchParams.get(key);
            if (nested && !visited.has(nested)) pending.push(nested);
          }
        } catch {
          // A malformed wrapper is ignored; another nested candidate may work.
        }
      }
      if (mode !== 'verifyEmail' || !code || handledCodes.current.has(code)) return;

      handledCodes.current.add(code);
      try {
        if (!auth) throw new Error('Firebase is not configured on this device.');
        await applyActionCode(auth, code);
        const currentUser = auth.currentUser;
        if (currentUser) {
          await reload(currentUser);
          await currentUser.getIdToken(true);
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
