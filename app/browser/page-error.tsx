/**
 * Page error — /browser/page-error?state=offline|unavailable|failed
 *
 * One screen for the spec's three page errors, chosen by `state`:
 * no network, page unavailable, page can't be loaded. "Try again" or
 * "Refresh" retries, then returns to the page.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { goBack } from '@/utils/navigation';

type State = 'offline' | 'unavailable' | 'failed';

const COPY: Record<State, { icon: keyof typeof Ionicons.glyphMap; title: string; body: string; button: string }> = {
  offline: {
    icon: 'cloud-offline-outline',
    title: 'No network connection',
    body: "Check your device's network connection and try again.",
    button: 'Try again',
  },
  unavailable: {
    icon: 'alert-circle-outline',
    title: "Page isn't available right now",
    body: "This may be because of a technical error that we're working to get fixed. Try reloading this page.",
    button: 'Refresh',
  },
  failed: {
    icon: 'warning-outline',
    title: "Page can't be loaded",
    body: 'The page did not answer. Check the address or try again.',
    button: 'Refresh',
  },
};

export default function PageErrorScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ state?: string }>();
  const state = (params.state as State) ?? 'offline';
  const copy = COPY[state] ?? COPY.offline;
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (!retrying) return;
    const timer = setTimeout(() => {
      setRetrying(false);
      goBack('/browser');
    }, 900);
    return () => clearTimeout(timer);
  }, [retrying]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Page" />
      <View style={styles.body}>
        <Ionicons name={copy.icon} size={48} color={theme.textMuted} />
        <Text style={[type.h2, { color: theme.text, textAlign: 'center' }]}>{copy.title}</Text>
        <Text style={[type.body, { color: theme.textMuted, textAlign: 'center' }]}>{copy.body}</Text>
        {retrying ? <ActivityIndicator color={theme.accent} /> : null}
        <View style={styles.actions}>
          <Button label={copy.button} onPress={() => setRetrying(true)} fullWidth />
          <Button label="Back" variant="ghost" onPress={() => goBack('/browser')} fullWidth />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: SPACE.md, padding: SPACE.xxl },
  actions: { alignSelf: 'stretch', gap: SPACE.sm, marginTop: SPACE.sm },
});
