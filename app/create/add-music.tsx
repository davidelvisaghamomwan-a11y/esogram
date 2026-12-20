/**
 * Add music — /create/add-music (esogram://create/add-music)
 *
 * Track list for the post, reel or story. The list comes from Audius through
 * the Worker, with songs from many styles and regions. A tap
 * plays the song before it is added; "Use" writes it to createStore and returns
 * to the caption, which shows the title.
 * No sample or fabricated tracks are shown when the live catalogue is unavailable.
 */
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useCreateStore } from '@/store/createStore';
import { CreateHeader } from '@/components/create/ui';
import { Empty } from '@/components/profile/ui';
import { MUSIC_CATEGORIES, type MusicCategory } from '@/lib/musicDiscovery';
import { getAudiusStreamUrl, getTrendingAudiusTracks, searchAudiusTracks, type AudiusTrack } from '@/lib/audius';
import { goBack } from '@/utils/navigation';
import { useAudioPreviewStore } from '@/store/audioPreviewStore';
import { photoMusicSelection } from '@/lib/media/photoMusic';

const PAGE_SIZE = 25;
type Row = {
  id: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
  /** Audius stream URL proxied by the Esogram Worker. */
  previewUrl: string | null;
  duration: number;
};

function toRow(track: AudiusTrack): Row {
  return {
    id: track.id,
    title: track.name,
    artist: track.artist,
    artworkUrl: track.artworkUrl,
    previewUrl: getAudiusStreamUrl(track.id),
    duration: track.duration,
  };
}

export default function AddMusicScreen() {
  const theme = useTheme();
  const selected = useCreateStore((state) => state.music);
  const setMusic = useCreateStore((state) => state.setMusic);
  const kind = useCreateStore((state) => state.kind);
  const draftMedia = useCreateStore((state) => state.media);
  // Photo posts play a 15 s clip at most; reels keep their own clip lengths.
  const isPhotoDraft = draftMedia.length > 0 ? draftMedia.every((item) => item.type === 'image') : kind === 'post';
  const [query, setQuery] = useState('');
  const [pendingTrack, setPendingTrack] = useState<Row | null>(null);
  const [clipLength, setClipLength] = useState<number>(selected?.duration ?? 15);
  const [startTime, setStartTime] = useState(String(selected?.startTime ?? 0));
  const [rows, setRows] = useState<Row[]>([]);
  const [category, setCategory] = useState<MusicCategory>(MUSIC_CATEGORIES[0]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState<{ offset: number; append: boolean } | null>(null);
  const previewTrack = useAudioPreviewStore((state) => state.track);
  const previewWanted = useAudioPreviewStore((state) => state.wanted);
  const previewPlay = useAudioPreviewStore((state) => state.play);
  const playingId = previewWanted ? previewTrack?.id ?? null : null;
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
        setRows([]);
        setNotice('Audius is unavailable. No sample tracks are shown; check your connection and try again.');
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

  // A saved photo post music choice older than 15 s becomes a full 15 s clip.
  useEffect(() => {
    if (!isPhotoDraft || !selected) return;
    const window = photoMusicSelection(selected.trackDuration, selected.startTime);
    setClipLength(window.duration);
    setStartTime(String(window.startTime));
  }, [isPhotoDraft, selected]);

  // Invalidate pending catalogue requests on unmount. Do not call player.pause()
  // here: useVideoPlayer releases the native player itself, and a pause on the
  // released shared object crashes Android after a track is chosen.
  useEffect(() => {
    return () => {
      requestId.current += 1;
    };
  }, []);

  const play = (row: Row, startAt = 0) => {
    if (!row.previewUrl) {
      setNotice('A preview is not available for this track.');
      return;
    }
    if (playingId === row.id && (previewTrack?.startAt ?? 0) === startAt) {
      useAudioPreviewStore.getState().toggle();
      return;
    }
    previewPlay({ id: row.id, title: row.title, artist: row.artist, url: row.previewUrl, startAt });
  };

  const chooseTrack = (row: Row) => {
    setPendingTrack(row);
    if (isPhotoDraft) {
      const window = photoMusicSelection(row.duration, 0);
      setClipLength(window.duration);
      setStartTime(String(window.startTime));
      return;
    }
    setClipLength(Math.max(1, Math.min(15, Math.floor(row.duration))));
    setStartTime('0');
  };

  const applyTrack = (row: Row) => {
    if (isPhotoDraft) {
      const window = photoMusicSelection(row.duration, Number(startTime) || 0);
      setMusic({
        id: row.id,
        title: row.title,
        artist: row.artist,
        previewUrl: row.previewUrl,
        startTime: window.startTime,
        duration: window.duration,
        trackDuration: row.duration,
      });
      goBack('/create/caption');
      return;
    }
    const start = Math.max(0, Math.min(
      Math.floor(Number(startTime) || 0),
      Math.max(0, row.duration - clipLength),
    ));
    const duration = Math.max(1, Math.min(clipLength, row.duration - start));
    setMusic({
      id: row.id,
      title: row.title,
      artist: row.artist,
      previewUrl: row.previewUrl,
      startTime: start,
      duration,
      trackDuration: row.duration,
    });
    goBack('/create/caption');
  };

  const selectedWindow = selected ? photoMusicSelection(selected.trackDuration, selected.startTime) : null;
  const currentSelection = pendingTrack ?? (selected ? {
    ...selected,
    artworkUrl: null,
    previewUrl: selected.previewUrl ?? null,
    startTime: selectedWindow?.startTime ?? selected.startTime ?? 0,
    duration: selected.trackDuration ?? selected.duration ?? 15,
  } : null);
  const clipOptions = pendingTrack
    ? isPhotoDraft
      ? [photoMusicSelection(pendingTrack.duration, 0).duration]
      : ([5, 10, 15, 30].filter((seconds) => seconds <= pendingTrack.duration).length
        ? [5, 10, 15, 30].filter((seconds) => seconds <= pendingTrack.duration)
        : [Math.max(1, Math.floor(pendingTrack.duration))])
    : [];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <CreateHeader
        title="Add music"
        onBack={() => goBack('/create/caption')}
        right={
          currentSelection ? (
            <Pressable
              onPress={() => applyTrack(currentSelection)}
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
          placeholder="Search music"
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

      <ScrollView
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
      </ScrollView>

      {notice ? (
        <Text style={[styles.notice, { color: theme.textMuted }]}>{notice}</Text>
      ) : null}

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 28 }}>
        {loading && rows.length === 0 ? (
          <ActivityIndicator style={{ marginTop: 24 }} color={theme.textMuted} />
        ) : null}
        {!loading && rows.length === 0 && !notice ? <Empty text={query || category.mode === 'search' ? 'No tracks matched. Try another search.' : 'No tracks available in this category.'} /> : null}
        {rows.map((row) => {
          const isSelected = pendingTrack?.id === row.id || (!pendingTrack && selected?.id === row.id);
          const isPlaying = playingId === row.id;
          return (
            <View key={row.id} style={[styles.row, { borderBottomColor: theme.border }]}>
              <Pressable
                onPress={() => { const start = pendingTrack?.id === row.id ? Number(startTime) || 0 : 0; chooseTrack(row); play(row, start); }}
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
                onPress={() => chooseTrack(row)}
                style={[styles.addButton, { borderColor: isSelected ? theme.accent : theme.border }]}
                accessibilityRole="button"
                accessibilityLabel={isSelected ? `Use ${row.title}` : `Add ${row.title} to the post`}>
                <Text style={{ color: isSelected ? theme.accent : theme.text, fontSize: 12, fontWeight: '700' }}>
                  {isSelected ? 'Selected' : 'Select'}
                </Text>
              </Pressable>
            </View>
          );
        })}
        {loadError ? (
          <Pressable style={styles.moreButton} onPress={() => void fetchPage(query, category, loadError.offset, loadError.append)}
            accessibilityRole="button" accessibilityLabel="Retry loading music">
            <Text style={{ color: theme.accent, fontWeight: '700' }}>Try again</Text>
          </Pressable>
        ) : nextOffset !== null ? (
          <Pressable style={styles.moreButton} onPress={() => void fetchPage(query, category, nextOffset, true)}
            disabled={loading || loadingMore} accessibilityRole="button" accessibilityLabel="Load more songs">
            {loadingMore ? <ActivityIndicator color={theme.accent} /> : <Text style={{ color: theme.accent, fontWeight: '700' }}>Load more</Text>}
          </Pressable>
        ) : null}
        {pendingTrack ? (
          <View style={[styles.trimPanel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.trimTitle, { color: theme.text }]}>
              {isPhotoDraft ? 'Edit photo music (15s max)' : 'Edit music clip'}
            </Text>
            <Text style={[styles.trimLabel, { color: theme.textMuted }]}>
              {isPhotoDraft ? 'Clip length (15s max, full song if shorter)' : 'Clip length'}
            </Text>
            <View style={styles.trimChips}>
              {clipOptions.map((seconds) => {
                const active = clipLength === seconds;
                return (
                  <Pressable
                    key={seconds}
                    onPress={() => setClipLength(seconds)}
                    style={[styles.trimChip, { backgroundColor: active ? theme.accent : 'transparent', borderColor: active ? theme.accent : theme.border }]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${seconds} second music clip`}>
                    <Text style={{ color: active ? theme.onAccent : theme.text, fontWeight: '700' }}>{seconds}s</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={[styles.trimLabel, { color: theme.textMuted }]}>Start at (seconds into the song)</Text>
            <TextInput
              value={startTime}
              onChangeText={setStartTime}
              onEndEditing={() => {
                if (pendingTrack?.previewUrl && previewWanted && playingId === pendingTrack.id) {
                  const startAt = isPhotoDraft
                    ? photoMusicSelection(pendingTrack.duration, Number(startTime) || 0).startTime
                    : Math.max(0, Number(startTime) || 0);
                  previewPlay({ id: pendingTrack.id, title: pendingTrack.title, artist: pendingTrack.artist, url: pendingTrack.previewUrl, startAt });
                }
              }}
              keyboardType="number-pad"
              placeholder="0"
              placeholderTextColor={theme.textMuted}
              style={[styles.startInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]}
              accessibilityLabel="Music source start time in seconds"
            />
            <Text style={[styles.trimHint, { color: theme.textMuted }]}>
              Choose a segment from 0 to {Math.max(0, Math.floor(pendingTrack.duration - clipLength))} seconds.
            </Text>
            <Text style={[styles.trimHint, { color: theme.textMuted }]}>
              {isPhotoDraft
                ? pendingTrack.duration <= 15
                  ? `This song is ${Math.round(clipLength * 10) / 10}s long, so the full song plays on the photo post.`
                  : 'This 15s clip plays on the photo post. Set the start time to pick any 15s part of the song.'
                : 'This selected segment is mixed into the final exported Reel.'}
            </Text>
          </View>
        ) : null}
        <Text style={[styles.attribution, { color: theme.textMuted }]}>Music provided by Audius</Text>
        {selected || pendingTrack ? (
          <Pressable
            onPress={() => {
              setMusic(null);
              setPendingTrack(null);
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
  trimPanel: { marginHorizontal: 14, marginTop: 12, padding: 14, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, gap: 10 },
  trimTitle: { fontSize: 15, fontWeight: '700' },
  trimLabel: { fontSize: 12, fontWeight: '600' },
  trimChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  trimChip: { minWidth: 48, minHeight: 34, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  startInput: { minHeight: 40, borderWidth: StyleSheet.hairlineWidth, borderRadius: 9, paddingHorizontal: 10 },
  trimHint: { fontSize: 12 },
  useButton: { paddingHorizontal: 12, height: 36, justifyContent: 'center' },
  useText: { fontSize: 15, fontWeight: '700' },
});
