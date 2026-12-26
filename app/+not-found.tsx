import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { auth } from '@/lib/firebase';

/**
 * Production catch-all: unknown deep links return to Home when signed in and
 * Login otherwise, instead of leaving the user on Unmatched Route.
 */
export default function NotFoundRedirect() {
  const [target, setTarget] = useState<'/' | '/home' | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      let signedIn = Boolean(auth?.currentUser);
      if (!signedIn && auth) {
        await auth.authStateReady().catch(() => {});
        signedIn = Boolean(auth.currentUser);
      }
      if (active) setTarget(signedIn ? '/home' : '/');
    })();
    return () => {
      active = false;
    };
  }, []);

  if (target) return <Redirect href={target as never} />;
  return (
    <View style={styles.root}>
      <ActivityIndicator />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
