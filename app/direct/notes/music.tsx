/**
 * Note music picker — /direct/notes/music
 *   instaclone://direct/notes/music
 *
 * Search a track and tap it. The picker replaces itself with the create sheet
 * and passes `musicId`, so the chosen 15-second clip is kept.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useTheme } from '@/lib/theme';
import { MOCK_AUDIO, MUSIC_TRENDING } from '@/lib/mockAll';
import { goBack } from '@/utils/navigation';

export default function NoteMusicScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ text?: string; emoji?: string; audience?: string }>();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [playing, setPlaying] = useState<string | null>(null);
  const player = useAudioPlayer(null);
  useAudioPlayerStatus(player);

  useEffect(() => {
    return () => player.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const needle = debounced.trim().toLowerCase();
  const rows = MOCK_AUDIO.filter(
    (track) =>
      !needle ||
      track.title.toLowerCase().includes(needle) ||
      track.artist.toLowerCase().includes(needle)
  );

  const preview = (track: (typeof MOCK_AUDIO)[number]) => {
    if (playing === track.id) {
      player.pause();
      setPlaying(null);
      return;
    }
    player.replace(track.previewUrl);
    player.play();
    setPlaying(track.id);
  };

  const choose = (id: string) => {
    player.pause();
    const query = new URLSearchParams({
      musicId: id,
      noteType: 'music',
      text: typeof params.text === 'string' ? params.text : '',
      emoji: typeof params.emoji === 'string' ? params.emoji : '💬',
      audience: typeof params.audience === 'string' ? params.audience : 'followers',
    }).toString();
    router.replace(`/direct/notes/create?${query}` as never);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/direct/notes/create')} style={styles.icon} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Add music</Text>
        <View style={styles.icon} />
      </View>
      <View style={[styles.search, { backgroundColor: '#EFEFEF', borderColor: '#DBDBDB' }]}>
        <Ionicons name="search" size={17} color="#737373" />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search music"
          placeholderTextColor="#737373"
          style={[styles.input, { color: theme.text }]}
          autoFocus
          accessibilityLabel="Search music for a note"
        />
      </View>
      {!query ? (
        <View style={styles.trending}>
          {MUSIC_TRENDING.map((word) => (
            <Pressable key={word} onPress={() => setQuery(word)} style={styles.chip}>
              <Text style={[styles.chipText, { color: theme.text }]}>{word}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <ScrollView contentContainerStyle={{ paddingBottom: 30 }}>
        {rows.map((track, index) => (
          <View key={track.id} style={[styles.row, { borderBottomColor: theme.border }]}>
            <Pressable
              onPress={() => preview(track)}
              style={[styles.cover, { backgroundColor: index % 2 ? '#E7DDF3' : '#D9E7F2' }]}
              accessibilityRole="button"
              accessibilityLabel={`Preview ${track.title}`}>
              <Ionicons name={playing === track.id ? 'pause' : 'play'} size={17} color="#000000" />
            </Pressable>
            <Pressable onPress={() => choose(track.id)} style={{ flex: 1 }} accessibilityRole="button">
              <Text style={[styles.track, { color: theme.text }]}>{track.title}</Text>
              <Text style={[styles.artist, { color: theme.textMuted }]}>{track.artist} · 0:15</Text>
            </Pressable>
            <Pressable
              onPress={() => choose(track.id)}
              style={[styles.add, { borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={`Add ${track.title}`}>
              <Text style={[styles.addText, { color: theme.text }]}>Add</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, margin: 12, paddingHorizontal: 12, minHeight: 42, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, fontSize: 14 },
  trending: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingHorizontal: 12, paddingBottom: 8 },
  chip: { backgroundColor: '#EFEFEF', borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6 },
  chipText: { fontSize: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth },
  cover: { width: 44, height: 44, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  track: { fontSize: 14, fontWeight: '700' },
  artist: { fontSize: 12, marginTop: 2 },
  add: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 11, paddingVertical: 5 },
  addText: { fontSize: 12, fontWeight: '700' },
});
