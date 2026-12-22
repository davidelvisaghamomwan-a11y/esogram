/**
 * Floating mini music player. Mounted once at the root so a preview track
 * keeps playing while the user moves between screens.
 */
import { Ionicons } from '@expo/vector-icons';
import { useVideoPlayer } from 'expo-video';
import { useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAudioPreviewStore } from '@/store/audioPreviewStore';
import { useTheme } from '@/lib/theme';

export function AudioPreviewPlayer() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const track = useAudioPreviewStore((state) => state.track);
  const wanted = useAudioPreviewStore((state) => state.wanted);
  const minimized = useAudioPreviewStore((state) => state.minimized);
  const toggle = useAudioPreviewStore((state) => state.toggle);
  const stop = useAudioPreviewStore((state) => state.stop);
  const setMinimized = useAudioPreviewStore((state) => state.setMinimized);

  const player = useVideoPlayer(null, (instance) => {
    instance.loop = true;
  });
  const [appActive, setAppActive] = useState(() => AppState.currentState == null || AppState.currentState === 'active');

  // Release the floating audio source while another app is open. Return loads
  // it lazily, so a long background pause cannot leave a dead native player.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
      if (state === 'background' || state === 'inactive') {
        try { player.pause(); player.replace(null); } catch { /* Player already released. */ }
      }
    });
    return () => subscription.remove();
  }, [player]);

  useEffect(() => {
    if (!track?.url || !appActive) return;
    let seekSubscription: { remove: () => void } | undefined;
    try {
      if ((track.startAt ?? 0) > 0) {
        seekSubscription = player.addListener('statusChange', ({ status }) => {
          if (status === 'readyToPlay') {
            try {
              player.currentTime = track.startAt ?? 0;
            } catch {
              // The preview may have been replaced while the seek was queued.
            }
            seekSubscription?.remove();
          }
        });
      }
      player.replace({ uri: track.url });
    } catch {
      // A missing preview URL must not break the screen.
    }
    return () => seekSubscription?.remove();
  }, [appActive, player, track?.url, track?.id, track?.startAt]);

  useEffect(() => {
    try {
      if (appActive && wanted && track?.url) player.play();
      else player.pause();
    } catch {
      // The player may be released during a route change.
    }
  }, [appActive, player, track?.url, wanted]);

  if (!track) return null;

  const bottom = Math.max(insets.bottom, 10) + (minimized ? 54 : 10);

  if (minimized) {
    return (
      <View pointerEvents="box-none" style={[styles.miniWrap, { bottom }]}>
        <Pressable
          onPress={() => setMinimized(false)}
          style={[styles.miniCircle, { backgroundColor: theme.accent }]}
          accessibilityRole="button"
          accessibilityLabel={`Open music player for ${track.title}`}>
          <Ionicons name={wanted ? 'musical-notes' : 'musical-note-outline'} size={20} color={theme.onAccent} />
        </Pressable>
      </View>
    );
  }

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom }]}>
      <View style={[styles.bar, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Pressable
          onPress={toggle}
          style={[styles.round, { backgroundColor: theme.accent }]}
          accessibilityRole="button"
          accessibilityLabel={wanted ? `Pause ${track.title}` : `Play ${track.title}`}>
          <Ionicons name={wanted ? 'pause' : 'play'} size={16} color={theme.onAccent} />
        </Pressable>
        <View style={styles.textWrap}>
          <Text numberOfLines={1} style={[styles.title, { color: theme.text }]}>{track.title}</Text>
          <Text numberOfLines={1} style={[styles.artist, { color: theme.textMuted }]}>{track.artist}</Text>
        </View>
        <Pressable
          onPress={() => setMinimized(true)}
          style={styles.icon}
          accessibilityRole="button"
          accessibilityLabel="Minimize music player">
          <Ionicons name="chevron-down" size={20} color={theme.text} />
        </Pressable>
        <Pressable
          onPress={stop}
          style={styles.icon}
          accessibilityRole="button"
          accessibilityLabel="Stop music preview">
          <Ionicons name="close" size={20} color={theme.text} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 10, right: 10, zIndex: 40, alignItems: 'center' },
  miniWrap: { position: 'absolute', right: 14, zIndex: 40, alignItems: 'flex-end' },
  miniCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: '100%',
    maxWidth: 520,
    minHeight: 52,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 6,
    elevation: 4,
  },
  round: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  textWrap: { flex: 1, minWidth: 0 },
  title: { fontSize: 13, fontWeight: '700' },
  artist: { fontSize: 11 },
  icon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
});
