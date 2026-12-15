/**
 * Horizon loading — /vr/loading?worldId=
 *
 * screens.md, "Horizon Loading Screen": a dark screen with one spinner and a
 * status line. It closes itself when the world page opens.
 */
import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { goReplace } from '@/utils/navigation';

export default function VrLoadingScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ worldId?: string }>();
  const worldId = typeof params.worldId === 'string' && params.worldId ? params.worldId : 'demo';

  useEffect(() => {
    const timer = setTimeout(() => goReplace(`/vr/${worldId}`), 1500);
    return () => clearTimeout(timer);
  }, [worldId]);

  return (
    <View style={[styles.screen, { backgroundColor: theme.mediaBackground }]}>
      <ActivityIndicator size="large" color={theme.overlayText} />
      <Text style={[type.body, { color: theme.overlayText, textAlign: 'center' }]}>
        Just a moment while we set up Horizon Worlds…
      </Text>
      <Text style={[type.caption, { color: theme.overlayMuted, textAlign: 'center' }]}>
        Stub: no VR runtime is connected in this build.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.lg,
    padding: SPACE.xxl,
  },
});
