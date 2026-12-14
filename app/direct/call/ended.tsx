/**
 * Call ended — /direct/call/ended?name=&duration=&threadId=
 *
 * The post-call screen: who it was, how long it ran, and two ways on. It
 * closes itself after three seconds, as the spec describes, unless the user
 * taps a button first.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go } from '@/utils/navigation';

export default function CallEndedScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ name?: string; duration?: string; threadId?: string }>();
  const name = typeof params.name === 'string' ? params.name : 'Priya Mehta';
  const duration = typeof params.duration === 'string' ? params.duration : '04:17';
  const threadId = typeof params.threadId === 'string' ? params.threadId : 'demo';
  const [seconds, setSeconds] = useState(3);

  useEffect(() => {
    const timer = setInterval(() => setSeconds((value) => value - 1), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (seconds > 0) return;
    if (router.canGoBack()) router.back();
    else go('/direct/inbox');
  }, [router, seconds]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Call ended" />
      <View style={styles.body}>
        <View style={[styles.circle, { backgroundColor: theme.surfaceAlt }]}>
          <Ionicons name="call-outline" size={40} color={theme.textMuted} />
        </View>
        <Text style={[type.h2, { color: theme.text, textAlign: 'center' }]}>Call ended</Text>
        <Text style={[type.body, { color: theme.textMuted }]}>
          {`${name} · ${duration}`}
        </Text>
        <Text style={[type.caption, { color: theme.textMuted }]}>
          {seconds > 0 ? `Closing in ${seconds}…` : 'Closing…'}
        </Text>

        <View style={styles.actions}>
          <Button
            label="Back to chat"
            onPress={() => go(`/direct/t/${threadId}`)}
            fullWidth
          />
          <Button
            label="Call again"
            variant="secondary"
            onPress={() => go(`/direct/t/${threadId}/call/video`)}
            fullWidth
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: SPACE.sm, padding: SPACE.xxl },
  circle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACE.sm,
  },
  actions: { alignSelf: 'stretch', gap: SPACE.sm, marginTop: SPACE.xl },
});
