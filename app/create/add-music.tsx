/**
 * Add music — /create/add-music (esogram://create/add-music)
 *
 * Track list for the post, reel or story. The list comes from Audius through
 * the Worker, so it holds real songs, including Afrobeat and Amapiano. A tap
 * plays the song before it is added; "Use" writes it to createStore and returns
 * to the caption, which shows the title.
 *
 * When the Worker has no Audius key, the bundled sample tracks stand in, so the
 * screen still works offline.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEvent } from 'expo';
import { useVideoPlayer } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MOCK_AUDIO } from '@/lib/mockAll';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useCreateStore, type CreateMusic } from '@/store/createStore';
import { CreateHeader } from '@/components/create/ui';
import { Empty } from '@/components/profile/ui';
import { getAudiusStreamUrl, getTrendingAudiusTracks, searchAudiusTracks, type AudiusTrack } from '@/lib/audius';
import { goBack } from '@/utils/navigation';

const SAMPLE_TRACKS: CreateMusic[] = [
  { id: 'audio-original-alex', title: 'Original audio', artist: 'alex_travels' },
  { id: 'audio-night-market', title: 'Night Market', artist: 'Kaito' },
  { id: 'audio-slow-morning', title: 'Slow Morning', artist: 'Maya Okafor' },
  { id: 'audio-coast-road', title: 'Coast Road', artist: 'The Wanders' },
  { id: 'audio-city-lights', title: 'City Lights', artist: 'Lagos Nights' },
  { id: 'audio-golden-hour', title: 'Golden Hour', artist: 'Juno Park' },
];

/** One tap picks a style the user asked for. */
const CHIPS = ['Afrobeat', 'Amapiano', 'Afrobeats', 'Afro fusion', 'Trending'];

type Row = {
  id: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
  /** Audius stream URL, or a bundled sample. */
  previewUrl: string | null;
};

function toRow(track: AudiusTrack): Row {
  return {
    id: track.id,
    title: track.name,
    artist: track.artist,
    artworkUrl: track.artworkUrl,
    previewUrl: getAudiusStreamUrl(track.id),
  };
}

export default function AddMusicScreen() {
  const theme = useTheme();
  const selected = useCreateStore((state) => state.music);
  const setMusic = useCreateStore((state) => state.setMusic);
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [playingId, setPlayingId] = useState<string | null>(null);
  // Use the same native playback engine as the inline music picker. This avoids
  // the Android AudioPlayer lifecycle crash when a track is replaced then the
  // picker immediately navigates away.
  const player = useVideoPlayer(null, (instance) => {
    instance.timeUpdateEventInterval = 0.5;
  });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const requestId = useRef(0);

  const sampleRows = useMemo<Row[]>(
    () =>
      SAMPLE_TRACKS.map((track) => ({
        id: track.id,
        title: track.title,
        artist: track.artist,
        artworkUrl: null,
        previewUrl: MOCK_AUDIO.find((item) => item.id === track.id)?.previewUrl ?? null,
      })),
    []
  );

  const load = useCallback(
    async (value: string) => {
      const ticket = requestId.current + 1;
      requestId.current = ticket;
      setLoading(true);
      setNotice('');
      try {
        const tracks = value.trim() ? await searchAudiusTracks(value) : await getTrendingAudiusTracks();
        if (requestId.current !== ticket) return;
        if (tracks.length) {
          setRows(tracks.map(toRow));
        } else {
          // No result, or no Audius key: the samples keep the screen usable.
          setRows(sampleRows);
          setNotice(value.trim() ? 'No song matched that search.' : '');
        }
      } catch {
        if (requestId.current !== ticket) return;
        setRows(sampleRows);
        setNotice('Music search is offline. These sample tracks still play.');
      } finally {
        if (requestId.current === ticket) setLoading(false);
      }
    },
    [sampleRows]
  );

  useEffect(() => {
    void load('');
  }, [load]);

  // Search as the user types, but not on every key.
  useEffect(() => {
    const timer = setTimeout(() => void load(query), 450);
    return () => clearTimeout(timer);
  }, [load, query]);

  // Invalidate pending catalogue requests and stop preview once on unmount.
  // Do not also pause inside applyTrack: that duplicates the native pause
  // while expo-video is releasing its player during Android route transitions.
  useEffect(() => {
    return () => {
      requestId.current += 1;
      try {
        player.pause();
      } catch {
        // useVideoPlayer owns native disposal; cleanup is best-effort.
      }
    };
  }, [player]);

  const play = (row: Row) => {
    if (!row.previewUrl) {
      setNotice('A preview is not available for this track.');
      return;
    }
    try {
      if (playingId === row.id && isPlaying) {
        player.pause();
        setPlayingId(null);
        return;
      }
      if (playingId !== row.id) {
        player.replace({ uri: row.previewUrl });
      }
      player.play();
      setPlayingId(row.id);
    } catch {
      setPlayingId(null);
      setNotice('This track preview could not be played. You can still add the song.');
    }
  };

  const applyTrack = (row: Row) => {
    // Save the soundtrack, then let unmount cleanup stop preview playback once.
    // Calling pause here too can race expo-video's native disposal on Android.
    setMusic({ id: row.id, title: row.title, artist: row.artist });
    setPlayingId(null);
    goBack('/create/caption');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <CreateHeader
        title="Add music"
        onBack={() => goBack('/create/caption')}
        right={
          selected ? (
            <Pressable
              onPress={() => applyTrack({ ...selected, artworkUrl: null, previewUrl: null })}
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
        {query ? (
          <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={theme.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        keyboardShouldPersistTaps="handled">
        {CHIPS.map((chip) => {
          const active = query.toLowerCase() === chip.toLowerCase();
          return (
            <Pressable
              key={chip}
              onPress={() => setQuery(chip)}
              style={[
                styles.chip,
                { borderColor: active ? theme.accent : theme.border, backgroundColor: active ? theme.accent : 'transparent' },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Show ${chip} music`}>
              <Text style={{ color: active ? theme.onAccent : theme.text, fontSize: 13, fontWeight: '600' }}>{chip}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {notice ? (
        <Text style={[styles.notice, { color: theme.textMuted }]}>{notice}</Text>
      ) : null}

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 28 }}>
        {loading && rows.length === 0 ? (
          <ActivityIndicator style={{ marginTop: 24 }} color={theme.textMuted} />
        ) : null}
        {!loading && rows.length === 0 ? <Empty text="No tracks match that search." /> : null}
        {rows.map((row) => {
          const isSelected = selected?.id === row.id;
          const isPlaying = playingId === row.id;
          return (
            <View key={row.id} style={[styles.row, { borderBottomColor: theme.border }]}>
              <Pressable
                onPress={() => play(row)}
                style={styles.rowMain}
                accessibilityRole="button"
                accessibilityLabel={`${isPlaying ? 'Pause' : 'Play'} ${row.title} by ${row.artist}`}>
                <View style={[styles.art, { backgroundColor: theme.surface }]}>
                  {row.artworkUrl ? (
                    <Image source={{ uri: row.artworkUrl }} style={styles.artImage} />
                  ) : (
                    <Ionicons name="musical-note" size={22} color={theme.text} />
                  )}
                  <View style={styles.artBadge}>
                    <Ionicons name={isPlaying ? 'pause' : 'play'} size={14} color="#FFFFFF" />
                  </View>
                </View>
                <View style={styles.body}>
                  <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
                    {row.title}
                  </Text>
                  <Text style={[styles.artist, { color: theme.textMuted }]} numberOfLines={1}>
                    {row.artist}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                onPress={() => applyTrack(row)}
                style={[styles.addButton, { borderColor: isSelected ? theme.accent : theme.border }]}
                accessibilityRole="button"
                accessibilityLabel={isSelected ? `Use ${row.title}` : `Add ${row.title} to the post`}>
                <Text style={{ color: isSelected ? theme.accent : theme.text, fontSize: 12, fontWeight: '700' }}>
                  {isSelected ? 'Added' : 'Use'}
                </Text>
              </Pressable>
            </View>
          );
        })}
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
  chips: { gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  chip: { paddingHorizontal: 12, height: 32, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center' },
  notice: { fontSize: 12, paddingHorizontal: 16, paddingBottom: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 64,
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  art: { width: 46, height: 46, borderRadius: 6, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  artImage: { width: '100%', height: '100%' },
  artBadge: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1 },
  title: { fontSize: 15, fontWeight: '600' },
  artist: { fontSize: 12, marginTop: 2 },
  addButton: {
    minWidth: 54,
    height: 32,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  remove: { alignItems: 'center', paddingVertical: 22 },
  useButton: { paddingHorizontal: 12, height: 36, justifyContent: 'center' },
  useText: { fontSize: 15, fontWeight: '700' },
});
