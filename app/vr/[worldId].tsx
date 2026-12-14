/**
 * Horizon Worlds launch — /vr/:worldId
 *
 * The spec's loading transition and hand-off. There is no VR runtime here and
 * this app has no Horizon app to open, so the screen shows the world, the
 * loading state, and a clear notice that the launch is a stub. It never claims
 * a headset opened.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Badge } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { SPACE } from '@/lib/design';
import { vrRepo } from '@/lib/spec/repository';
import type { SPEC_WORLDS } from '@/lib/spec/fixtures';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { goBack } from '@/utils/navigation';

type World = (typeof SPEC_WORLDS)[number];

export default function HorizonWorldScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ worldId?: string }>();
  const id = typeof params.worldId === 'string' ? params.worldId : 'demo';
  const [world, setWorld] = useState<World | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');

  useEffect(() => {
    let alive = true;
    vrRepo
      .world(id)
      .then((next) => {
        if (!alive) return;
        setWorld(next);
        setState(next ? 'ready' : 'unavailable');
      })
      .catch(() => alive && setState('unavailable'));
    return () => {
      alive = false;
    };
  }, [id]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader title="Horizon Worlds" onBack={() => goBack('/explore')} />
      <View style={styles.content}>
        {state === 'loading' ? (
          <View style={styles.center}>
            <ActivityIndicator color={theme.accent} />
            <Text style={[type.caption, { color: theme.textMuted }]}>Loading world…</Text>
          </View>
        ) : state === 'unavailable' || !world ? (
          <View style={styles.center}>
            <Ionicons name="cube-outline" size={44} color={theme.textMuted} />
            <Text style={[type.h3, { color: theme.text }]}>This world is not available</Text>
            <Text style={[type.body, { color: theme.textMuted, textAlign: 'center' }]}>
              The link may have expired, or the world was removed.
            </Text>
            <Button label="Back" variant="secondary" onPress={() => goBack('/explore')} />
          </View>
        ) : (
          <>
            <Image source={{ uri: world.image }} style={styles.cover} />
            <View style={styles.head}>
              <Text style={[type.h2, { color: theme.text, flex: 1 }]}>{world.name}</Text>
              <Badge label={`${world.players} here`} tone="accent" />
            </View>
            <Text style={[type.body, { color: theme.textMuted }]}>By @{world.creator}</Text>

            <View style={[styles.notice, { backgroundColor: theme.warningSoft }]}>
              <Ionicons name="information-circle-outline" size={18} color={theme.warning} />
              <Text style={[type.caption, { color: theme.warning, flex: 1 }]}>
                VR launch is a stub. This build has no Horizon app, so no headset opens. The
                screen shows the link was read: world {id}, from {world.referral}.
              </Text>
            </View>

            <Button label="Try to open" onPress={() => setState('loading')} fullWidth />
            <Button label="Not now" variant="ghost" onPress={() => goBack('/explore')} fullWidth />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.md, flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: SPACE.md },
  cover: { width: '100%', aspectRatio: 16 / 9, borderRadius: 14, backgroundColor: '#EFEFEF' },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm },
  notice: {
    flexDirection: 'row',
    gap: SPACE.sm,
    borderRadius: 12,
    padding: SPACE.md,
    alignItems: 'flex-start',
  },
});
