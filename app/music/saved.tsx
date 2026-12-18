/**
 * Saved audio — /music/saved (esogram://music/saved)
 *
 * A saved track opens /reels/audio/:audioId. The bookmark removes it.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useMusicStore } from '@/store/musicStore';
import { useAudioPreviewStore } from '@/store/audioPreviewStore';
import { AudioRow } from '@/components/music/AudioRow';
import { goBack } from '@/utils/navigation';

export default function SavedMusicScreen() {
  const theme = useTheme();
  const tracks = useMusicStore((state) => state.tracks);
  const savedIds = useMusicStore((state) => state.savedIds);
  const toggleSave = useMusicStore((state) => state.toggleSave);
  const hydrate = useMusicStore((state) => state.hydrate);
  const previewTrack = useAudioPreviewStore((state) => state.track);
  const previewWanted = useAudioPreviewStore((state) => state.wanted);
  const playPreview = useAudioPreviewStore((state) => state.play);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const list = tracks.filter((track) => savedIds.includes(track.id));

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/music')} style={styles.icon} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Saved audio</Text>
        <View style={styles.icon} />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        {list.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="bookmark-outline" size={42} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>No saved audio yet.</Text>
          </View>
        ) : (
          list.map((track, index) => {
            const playing = previewWanted && previewTrack?.id === track.id;
            return (
              <AudioRow
                key={track.id}
                track={track}
                index={index}
                saved
                playing={playing}
                onPlay={() => {
                  if (playing) {
                    useAudioPreviewStore.getState().toggle();
                    return;
                  }
                  playPreview({ id: track.id, title: track.title, artist: track.artist, url: track.previewUrl });
                }}
                onSave={() => toggleSave(track.id, track)}
              />
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  empty: { alignItems: 'center', gap: 10, paddingTop: 60 },
  emptyText: { fontSize: 14 },
});
