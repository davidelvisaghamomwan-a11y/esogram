/**
 * Add music — /create/add-music (esogram://create/add-music)
 *
 * Track list for the post, reel or story. The list comes from Audius through
 * the Worker, with songs from many styles and regions. A tap
 * plays the song before it is added; "Use" writes it to createStore and returns
 * to the caption, which shows the title.
 * Sample tracks remain available when the catalogue cannot be reached.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEvent } from 'expo';
import { useVideoPlayer } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MOCK_AUDIO } from '@/lib/mockAll';
import { useTheme } from '@/lib/theme';
import { useCreateStore } from '@/store/createStore';
import { CreateHeader } from '@/components/create/ui';
import { Empty } from '@/components/profile/ui';
import { MUSIC_CATEGORIES, type MusicCategory } from '@/lib/musicDiscovery';
import { getAudiusStreamUrl, getTrendingAudiusTracks, searchAudiusTracks, searchAudiusArtists, type AudiusArtist, type AudiusTrack } from '@/lib/audius';
import { goBack } from '@/utils/navigation';

const PAGE_SIZE = 25;
const SAMPLE_ROWS: Row[] = MOCK_AUDIO.map((track) => ({
  id: track.id,
  title: track.title,
  artist: track.artist,
  artworkUrl: null,
  previewUrl: track.previewUrl || null,
}));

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
  const [libraryTab, setLibraryTab] = useState<'tracks' | 'artists'>('tracks');
  const [artists, setArtists] = useState<AudiusArtist[]>([]);
  const [artistLoading, setArtistLoading] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [category, setCategory] = useState<MusicCategory>(MUSIC_CATEGORIES[0]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState<{ offset: number; append: boolean } | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  // Use the same native playback engine as the inline music picker. This avoids
  // the Android AudioPlayer lifecycle crash when a track is replaced then the
  // picker immediately navigates away.
  const player = useVideoPlayer(null, (instance) => {
    instance.timeUpdateEventInterval = 0.5;
  });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const requestId = useRef(0);

  const fetchPage = useCallback(
    async (value: string, style: MusicCategory, offset: number, append: boolean) => {
      const ticket = ++requestId.current;
      if (append) setLoadingMore(true);
      else {
        setLoading(true);
        setLoadingMore(false);
        setRows([]);
        setNextOffset(null);
      }
      setNotice('');
      setLoadError(null);
      try {
        const term = value.trim() || (style.mode === 'search' ? style.value : '');
        const tracks = term
          ? await searchAudiusTracks(term, offset)
          : await getTrendingAudiusTracks(style.value, offset);
        if (requestId.current !== ticket) return;
        setRows((previous) => {
          const existing = new Set(append ? previous.map((row) => row.id) : []);
          const next = tracks.filter((track) => {
            if (existing.has(track.id)) return false;
            existing.add(track.id);
            return true;
          }).map(toRow);
          return append ? [...previous, ...next] : next;
        });
        setNextOffset(tracks.length === PAGE_SIZE && offset < 10000 ? offset + PAGE_SIZE : null);
      } catch {
        if (requestId.current !== ticket) return;
        const showSamples = !append && !value.trim() && style.label === 'Trending';
        if (showSamples) setRows(SAMPLE_ROWS);
        setNotice(showSamples
          ? 'Audius is unavailable. Showing sample tracks.'
          : 'Could not load music. Check your connection and try again.');
        setLoadError({ offset, append });
      } finally {
        if (requestId.current === ticket) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    []
  );

  // Debounce typed searches. Category changes invalidate previous requests.
  useEffect(() => {
    const timer = setTimeout(() => void fetchPage(query, category, 0, false), query ? 450 : 0);
    return () => {
      clearTimeout(timer);
      requestId.current += 1;
    };
  }, [category, fetchPage, query]);

  // Artist discovery uses the same Worker-proxied Audius catalogue.
  useEffect(() => {
    if (libraryTab !== 'artists') return;
    if (!query.trim()) { setArtists([]); setArtistLoading(false); return; }
    let alive = true;
    setArtistLoading(true);
    const timer = setTimeout(() => {
      void searchAudiusArtists(query).then((result) => {
        if (alive) setArtists(result);
      }).catch(() => {
        if (alive) setArtists([]);
      }).finally(() => {
        if (alive) setArtistLoading(false);
      });
    }, 350);
    return () => { alive = false; clearTimeout(timer); };
  }, [libraryTab, query]);
  // Invalidate pending catalogue requests on unmount. Do not call player.pause()
  // here: useVideoPlayer releases the native player itself, and a pause on the
  // released shared object crashes Android after a track is chosen.
  useEffect(() => {
    return () => {
      requestId.current += 1;
    };
  }, []);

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
    // Save the soundtrack and leave. useVideoPlayer releases its native player
    // on unmount; pausing here or in cleanup can call into a released object.
    setMusic({
      id: row.id,
      title: row.title,
      artist: row.artist,
      previewUrl: row.previewUrl,
    });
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
              onPress={() => applyTrack({ ...selected, artworkUrl: null, previewUrl: selected.previewUrl ?? null })}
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
          onChangeText={(value) => {
            requestId.current += 1;
            setRows([]);
            setNextOffset(null);
            setLoading(true);
            setCategory(MUSIC_CATEGORIES[0]);
            setQuery(value);
          }}
          placeholder={libraryTab === 'artists' ? 'Search artists' : 'Search music'}
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { color: theme.text }]}
          autoCorrect={false}
        />
        {query ? (
          <Pressable onPress={() => { requestId.current += 1; setRows([]); setNextOffset(null); setLoading(true); setQuery(''); }} accessibilityRole="button" accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={theme.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.libraryTabs}>
        {(['tracks', 'artists'] as const).map((tab) => {
          const active = libraryTab === tab;
          return (
            <Pressable key={tab} onPress={() => setLibraryTab(tab)}
              style={[styles.libraryTab, { borderBottomColor: active ? theme.accent : 'transparent' }]}
              accessibilityRole="button" accessibilityState={{ selected: active }}>
              <Text style={{ color: active ? theme.text : theme.textMuted, fontSize: 14, fontWeight: active ? '700' : '500' }}>
                {tab === 'tracks' ? 'Songs' : 'Artists'}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {libraryTab === 'tracks' ? <ScrollView
        horizontal
        style={styles.chipsScroll}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        keyboardShouldPersistTaps="handled">
        {MUSIC_CATEGORIES.map((item) => {
          const active = !query && category.label === item.label;
          return (
            <Pressable
              key={item.label}
              onPress={() => {
                if (!query && category.label === item.label) return;
                requestId.current += 1;
                setRows([]);
                setNextOffset(null);
                setLoading(true);
                setQuery('');
                setCategory(item);
              }}
              style={[
                styles.chip,
                { borderColor: active ? theme.accent : theme.border, backgroundColor: active ? theme.accent : 'transparent' },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.mode === 'search' ? `Search ${item.label} music` : `Show ${item.label} music`}>
              <Text style={{ color: active ? theme.onAccent : theme.text, fontSize: 13, fontWeight: '600' }}>{item.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView> : null}

      {notice ? (
        <Text style={[styles.notice, { color: theme.textMuted }]}>{notice}</Text>
      ) : null}

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 28 }}>
        {libraryTab === 'artists' ? (
          artistLoading ? <ActivityIndicator style={{ marginTop: 24 }} color={theme.textMuted} /> :
          !query.trim() ? <Empty text="Search for an artist to explore their music." /> :
          artists.length === 0 ? <Empty text="No artists matched. Try another name." /> :
          artists.map((artist) => (
            <Pressable key={artist.id}
              onPress={() => { setLibraryTab('tracks'); setQuery(artist.handle || artist.name); }}
              style={[styles.row, { borderBottomColor: theme.border }]}
              accessibilityRole="button" accessibilityLabel={'Explore music by ' + artist.name}>
              <View style={[styles.art, { backgroundColor: theme.surface }]}>
                {artist.artworkUrl ? <Image source={{ uri: artist.artworkUrl }} style={styles.artImage} /> :
                  <Ionicons name="person" size={22} color={theme.text} />}
              </View>
              <View style={styles.body}>
                <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>{artist.name}</Text>
                <Text style={[styles.artist, { color: theme.textMuted }]} numberOfLines={1}>@{artist.handle}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
            </Pressable>
          ))
        ) : null}
        {libraryTab === 'tracks' && loading && rows.length === 0 ? (
          <ActivityIndicator style={{ marginTop: 24 }} color={theme.textMuted} />
        ) : null}
        {libraryTab === 'tracks' && !loading && rows.length === 0 && !notice ? <Empty text={query || category.mode === 'search' ? 'No tracks matched. Try another search.' : 'No tracks available in this category.'} /> : null}
        {libraryTab === 'tracks' ? rows.map((row) => {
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
        }) : null}
        {libraryTab === 'tracks' && loadError ? (
          <Pressable style={styles.moreButton} onPress={() => void fetchPage(query, category, loadError.offset, loadError.append)}
            accessibilityRole="button" accessibilityLabel="Retry loading music">
            <Text style={{ color: theme.accent, fontWeight: '700' }}>Try again</Text>
          </Pressable>
        ) : libraryTab === 'tracks' && nextOffset !== null ? (
          <Pressable style={styles.moreButton} onPress={() => void fetchPage(query, category, nextOffset, true)}
            disabled={loading || loadingMore} accessibilityRole="button" accessibilityLabel="Load more songs">
            {loadingMore ? <ActivityIndicator color={theme.accent} /> : <Text style={{ color: theme.accent, fontWeight: '700' }}>Load more</Text>}
          </Pressable>
        ) : null}
        <Text style={[styles.attribution, { color: theme.textMuted }]}>Music provided by Audius</Text>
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
  libraryTabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#77777733', marginHorizontal: 14, marginTop: 6 },
  libraryTab: { flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 2 },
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
  chipsScroll: { flexGrow: 0, flexShrink: 0 },
  moreButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  attribution: { textAlign: 'center', fontSize: 12, paddingVertical: 12 },
  chips: { gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  chip: { paddingHorizontal: 12, minHeight: 44, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center' },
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
