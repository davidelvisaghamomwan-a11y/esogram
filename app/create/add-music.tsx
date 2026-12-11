/**
 * Add music — /create/add-music (instaclone://create/add-music)
 *
 * Track list for the post, reel or story. Picking a track writes it to
 * createStore and returns to the caption, which shows the title.
 */
import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer } from 'expo-audio';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MOCK_AUDIO } from '@/lib/mockAll';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useCreateStore, type CreateMusic } from '@/store/createStore';
import { CreateHeader } from '@/components/create/ui';
import { Empty } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';

const TRACKS: CreateMusic[] = [
  { id: 'audio-original-alex', title: 'Original audio', artist: 'alex_travels' },
  { id: 'audio-night-market', title: 'Night Market', artist: 'Kaito' },
  { id: 'audio-slow-morning', title: 'Slow Morning', artist: 'Maya Okafor' },
  { id: 'audio-coast-road', title: 'Coast Road', artist: 'The Wanders' },
  { id: 'audio-city-lights', title: 'City Lights', artist: 'Lagos Nights' },
  { id: 'audio-golden-hour', title: 'Golden Hour', artist: 'Juno Park' },
];

export default function AddMusicScreen() {
  const theme = useTheme();
  const selected = useCreateStore((state) => state.music);
  const setMusic = useCreateStore((state) => state.setMusic);
  const [query, setQuery] = useState('');
  const player = useAudioPlayer(null);

  // The list starts silent. A tap plays the track, so the choice is heard
  // before it goes into the reel.
  useEffect(() => () => player.pause(), [player]);

  const previewUrlOf = (id: string, title: string) =>
    MOCK_AUDIO.find((track) => track.id === id)?.previewUrl ??
    MOCK_AUDIO.find((track) => track.title === title)?.previewUrl ??
    null;

  const applyTrack = (track: CreateMusic) => {
    setMusic(track);
    player.pause();
    goBack('/create/caption');
  };

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return TRACKS;
    return TRACKS.filter(
      (track) => track.title.toLowerCase().includes(needle) || track.artist.toLowerCase().includes(needle)
    );
  }, [query]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <CreateHeader
        title="Add music"
        onBack={() => goBack('/create/caption')}
        right={
          selected ? (
            <Pressable
              onPress={() => applyTrack(selected)}
              style={styles.useButton}
              accessibilityRole="button"
              accessibilityLabel="Use this sound">
              <Text style={[styles.useText, { color: theme.accent }]}>Use</Text>
            </Pressable>
          ) : null
        }
      />

      <View style={[styles.searchWrap, { borderColor: theme.border, backgroundColor: theme.surface }]}>
        <Ionicons name="search" size={18} color={theme.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search music"
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { color: theme.text }]}
          autoCorrect={false}
        />
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 28 }}>
        {results.length === 0 ? <Empty text="No tracks match that search." /> : null}
        {results.map((track) => (
          <Pressable
            key={track.id}
            onPress={() => {
              if (selected?.id === track.id) {
                applyTrack(track);
                return;
              }
              // First tap: choose it and play a sample. The Use button or a
              // second tap puts it in the reel.
              setMusic(track);
              const url = previewUrlOf(track.id, track.title);
              if (url) {
                player.replace({ uri: url });
                player.play();
              }
            }}
            style={[styles.row, { borderBottomColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel={`Play ${track.title} by ${track.artist}`}>
            <View style={[styles.art, { backgroundColor: theme.surface }]}>
              <Ionicons name="musical-note" size={22} color={theme.text} />
            </View>
            <View style={styles.body}>
              <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
                {track.title}
              </Text>
              <Text style={[styles.artist, { color: theme.textMuted }]} numberOfLines={1}>
                {track.artist}
              </Text>
            </View>
            {selected?.id === track.id ? <Ionicons name="checkmark" size={22} color={theme.accent} /> : null}
          </Pressable>
        ))}
        {selected ? (
          <Pressable
            onPress={() => {
              setMusic(null);
              goBack('/create/caption');
            }}
            style={styles.remove}
            accessibilityRole="button"
            accessibilityLabel="Remove music">
            <Text style={{ color: theme.danger, fontWeight: '700' }}>Remove music</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    marginTop: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, minHeight: 44, fontSize: 15 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 62,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  art: { width: 42, height: 42, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1 },
  title: { fontSize: 15, fontWeight: '600' },
  artist: { fontSize: 12, marginTop: 2 },
  remove: { alignItems: 'center', paddingVertical: 22 },
  useButton: { paddingHorizontal: 12, height: 36, justifyContent: 'center' },
  useText: { fontSize: 15, fontWeight: '700' },
});
