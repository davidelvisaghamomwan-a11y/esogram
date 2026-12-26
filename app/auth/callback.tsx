import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import {
  ApiError,
  completeGoogleRedirectSignIn,
  fetchSessionUser,
  isApiConfigured,
  signInWithGoogleTokens,
} from '@/lib/api';
import { auth } from '@/lib/firebase';
import { isFirebaseConfigured } from '@/lib/config';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import {
  callbackErrorMessage,
  isAuthCallbackParams,
  parseAuthCallbackParams,
  type AuthCallbackParams,
} from '@/utils/authCallback';

type Outcome =
  | { kind: 'home' }
  | { kind: 'profile'; displayName: string }
  | { kind: 'login'; message: string };

type RouterParams = Record<string, string | string[]>;

let lastCallbackKey = '';
let lastCallbackOutcome: Promise<Outcome> | null = null;

/** Runs one callback result only once, so duplicate opens cannot create duplicate sessions. */
function handleOnce(key: string, run: () => Promise<Outcome>): Promise<Outcome> {
  if (lastCallbackOutcome && key === lastCallbackKey) return lastCallbackOutcome;
  lastCallbackKey = key;
  lastCallbackOutcome = run();
  return lastCallbackOutcome;
}

function routeError(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return 'Google sign-in failed. Please try again.';
}

async function completeFromExistingSession(displayName: string): Promise<Outcome> {
  if (!auth?.currentUser) return { kind: 'login', message: 'Google sign-in was not completed. Please try again.' };
  try {
    const profile = await fetchSessionUser();
    if (profile) return { kind: 'home' };
    return { kind: 'profile', displayName: displayName || auth.currentUser.displayName || '' };
  } catch (err) {
    return { kind: 'login', message: routeError(err) };
  }
}

async function processCallback(params: AuthCallbackParams): Promise<Outcome> {
  const message = callbackErrorMessage(params);
  if (message) return { kind: 'login', message };

  if (!isApiConfigured || !isFirebaseConfigured) {
    return { kind: 'login', message: 'Google sign-in is not configured.' };
  }

  try {
    if (params.id_token || params.access_token) {
      const signedIn = await signInWithGoogleTokens({
        idToken: params.id_token,
        accessToken: params.access_token,
      });
      return signedIn.profile
        ? { kind: 'home' }
        : { kind: 'profile', displayName: signedIn.displayName };
    }

    // Firebase completes its stored redirect (including an auth `code`) here.
    const redirected = await completeGoogleRedirectSignIn();
    if (redirected) {
      return redirected.profile
        ? { kind: 'home' }
        : { kind: 'profile', displayName: redirected.displayName };
    }

    if (params.code || params.state || auth?.currentUser) {
      return completeFromExistingSession('');
    }

    return { kind: 'login', message: 'Google sign-in was not completed. Please try again.' };
  } catch (err) {
    return { kind: 'login', message: routeError(err) };
  }
}

function normalizeRouterParams(params: RouterParams): AuthCallbackParams {
  const result: AuthCallbackParams = {};
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string') result[key] = value;
    else if (Array.isArray(value) && typeof value[0] === 'string') result[key] = value[0];
  }
  return result;
}

export default function AuthCallbackScreen() {
  const routerParams = useLocalSearchParams<{
    code?: string;
    state?: string;
    error?: string;
    error_description?: string;
    access_token?: string;
    id_token?: string;
  }>();
  const [incomingUrl, setIncomingUrl] = useState<string>('');
  const [urlReady, setUrlReady] = useState(false);

  useEffect(() => {
    let active = true;
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') setIncomingUrl(window.location.href);
      setUrlReady(true);
      return () => {
        active = false;
      };
    }
    Linking.getInitialURL()
      .then((url) => {
        if (!active) return;
        if (url) setIncomingUrl((current) => current || url);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setUrlReady(true);
      });
    const subscription = Linking.addEventListener('url', ({ url }) => {
      if (url) setIncomingUrl(url);
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const paramKey = Object.keys(routerParams)
    .sort()
    .map((key) => `${key}=${String(routerParams[key as keyof typeof routerParams] ?? '')}`)
    .join('&');

  useEffect(() => {
    if (!urlReady) return;
    let active = true;

    const params: AuthCallbackParams = {
      ...parseAuthCallbackParams(incomingUrl),
      ...normalizeRouterParams(routerParams),
    };
    const key = [
      params.code ?? '',
      params.id_token ?? '',
      params.access_token ?? '',
      params.error ?? '',
      params.error_description ?? '',
      params.state ?? '',
      isAuthCallbackParams(params) ? '' : incomingUrl,
    ].join('|');

    void handleOnce(key, () => processCallback(params)).then(async (outcome) => {
      if (!active) return;
      if (outcome.kind === 'home') {
        await useAccountDeleteStore.getState().reset().catch(() => {});
        router.replace('/home');
      } else if (outcome.kind === 'profile') {
        router.replace({
          pathname: '/finish-signup',
          params: { name: outcome.displayName },
        });
      } else {
        router.replace({ pathname: '/', params: { authError: outcome.message } });
      }
    });
    return () => {
      active = false;
    };
    // paramKey covers the router params; routerParams identity changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingUrl, urlReady, paramKey]);

  return (
    <View style={styles.root}>
      <ActivityIndicator />
      <Text style={styles.text}>Completing Google sign-in…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  text: { color: '#8b8b98', fontSize: 14 },
});
