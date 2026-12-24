import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Sheet } from '@/components/ui/Sheet';
import { fetchGlobalTracks, formatTrackTime, type AudioTrack } from '@/lib/globalMusic';
import { useTheme } from '@/lib/theme';
import { useAudioPreviewStore } from '@/store/audioPreviewStore';
import { useMusicStore } from '@/store/musicStore';
import type { CreateAudioPreset } from '../navigation/createFlow';

type SoundTab = 'hot' | 'forYou' | 'favorites' | 'recent';

const TABS: { id: SoundTab; label: string }[] = [
  { id: 'hot', label: 'Hot' },
  { id: 'forYou', label: 'For You' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'recent', label: 'Recent' },
];

export default function CameraSoundSheet({ selected, onClose, onSelect, onOpenSearch, hotResetToken }: {
  selected: string | undefined;
  onClose: () => void;
  onSelect: (track: CreateAudioPreset) => void;
  onOpenSearch: () => void;
  hotResetToken: number;
}) {
  const theme = useTheme();
  const [tab, setTab] = useState<SoundTab>('hot');
  const [query, setQuery] = useState('');
  const [catalogue, setCatalogue] = useState<AudioTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const savedIds = useMusicStore((state) => state.savedIds);
  const recentIds = useMusicStore((state) => state.recentIds);
  const savedTracks = useMusicStore((state) => state.savedTracks);
  const recentTracks = useMusicStore((state) => state.recentTracks);
  const libraryTracks = useMusicStore((state) => state.tracks);
  const previewTrack = useAudioPreviewStore((state) => state.track);
  const previewWanted = useAudioPreviewStore((state) => state.wanted);

  // TikTok-style: a row preview stops when the sheet closes or a sound is chosen.
  useEffect(() => () => useAudioPreviewStore.getState().stop(), []);
  useEffect(() => { if (hotResetToken > 0) setTab('hot'); }, [hotResetToken]);

  useEffect(() => {
    if (tab === 'favorites' || tab === 'recent') {
      setLoading(false);
      setError(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    const timer = setTimeout(() => {
      void fetchGlobalTracks(query, 0, '', controller.signal)
        .then((rows) => {
          if (!controller.signal.aborted) setCatalogue(rows);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setCatalogue([]);
            setError(true);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, query.trim() ? 350 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, reloadToken, tab]);

  const rows = useMemo(() => {
    const byId = new Map<string, AudioTrack>();
    for (const track of [...libraryTracks, ...Object.values(savedTracks), ...Object.values(recentTracks), ...catalogue]) {
      byId.set(track.id, track);
    }
    let result: AudioTrack[];
    if (tab === 'favorites') {
      result = savedIds.map((id) => byId.get(id)).filter((track): track is AudioTrack => Boolean(track));
    } else if (tab === 'recent') {
      result = recentIds.map((id) => byId.get(id)).filter((track): track is AudioTrack => Boolean(track));
    } else {
      result = catalogue;
      if (tab === 'hot') {
        result = [...result].sort((a, b) => (b.postsCount ?? 0) - (a.postsCount ?? 0));
      }
    }
    const term = query.trim().toLocaleLowerCase();
    return term ? result.filter((track) => `${track.title} ${track.artist}`.toLocaleLowerCase().includes(term)) : result;
  }, [catalogue, libraryTracks, query, recentIds, recentTracks, savedIds, savedTracks, tab]);

  const playTrack = (track: AudioTrack) => {
    if (!track.previewUrl) return;
    const player = useAudioPreviewStore.getState();
    if (previewWanted && previewTrack?.id === track.id) {
      player.toggle();
      return;
    }
    player.play({ id: track.id, title: track.title, artist: track.artist, url: track.previewUrl });
  };

  const chooseTrack = (track: AudioTrack) => {
    useAudioPreviewStore.getState().stop();
    useMusicStore.getState().remember(track.id, track);
    onSelect({ id: track.id, title: track.title, artist: track.artist, streamUrl: track.previewUrl ?? undefined, trackDuration: track.durationSec, trimStart: 0, trimDuration: Math.min(15, track.durationSec) });
  };

  const toggleBookmark = (track: AudioTrack) => {
    useMusicStore.getState().toggleSave(track.id, track);
  };

  return (
    <Sheet visible onClose={onClose} title="Add sound" tall>
      <View style={styles.sheetSearchHeader}>
        <Text style={{ color: theme.textMuted, fontSize: 12, flex: 1 }}>Find a sound for your video</Text>
        <Pressable onPress={onOpenSearch} style={styles.openSearch} accessibilityRole="button" accessibilityLabel="Open full sound search">
          <Ionicons name="search" size={21} color={theme.text} />
        </Pressable>
      </View>
      <View style={styles.tabs} accessibilityRole="tablist">
        {TABS.map((item) => {
          const active = tab === item.id;
          return (
            <Pressable key={item.id} onPress={() => setTab(item.id)} style={styles.tab}
              accessibilityRole="tab" accessibilityState={{ selected: active }}>
              <Text style={[styles.tabLabel, { color: active ? theme.text : theme.textMuted, fontWeight: active ? '800' : '600' }]}>
                {item.label}
              </Text>
              {active ? <View style={[styles.tabUnderline, { backgroundColor: theme.text }]} /> : null}
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.searchWrap, { backgroundColor: theme.input, borderColor: theme.border }]}>
        <Ionicons name="search" size={18} color={theme.textMuted} />
        <TextInput
          accessibilityLabel="Search sounds"
          placeholder="Search sounds"
          placeholderTextColor={theme.textMuted}
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
          style={[styles.search, { color: theme.text }]}
        />
        {query ? <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search" style={styles.clearSearch}>
          <Ionicons name="close-circle" size={18} color={theme.textMuted} />
        </Pressable> : null}
      </View>

      {loading ? <View style={styles.state}><ActivityIndicator color={theme.accent} /></View> : null}
      {!loading && error ? (
        <View style={styles.state}>
          <Text style={{ color: theme.textMuted, textAlign: 'center' }}>Sounds could not load. Check your connection and try again.</Text>
          <Pressable onPress={() => setReloadToken((value) => value + 1)} style={styles.retry}>
            <Text style={{ color: theme.accent, fontWeight: '700' }}>Retry</Text>
          </Pressable>
        </View>
      ) : null}
      {!loading && !error && rows.length === 0 ? (
        <View style={styles.state}>
          <Text style={{ color: theme.textMuted }}>{tab === 'favorites' ? 'Your saved sounds will appear here.' : tab === 'recent' ? 'Sounds you use will appear here.' : 'No sounds found.'}</Text>
        </View>
      ) : null}

      {!loading && !error ? rows.map((track) => {
        const isSelected = selected === track.id;
        const isPlaying = previewWanted && previewTrack?.id === track.id;
        const isSaved = savedIds.includes(track.id);
        const posts = track.postsCount ?? 0;
        return (
          <View key={track.id} style={[styles.trackRow, { borderBottomColor: theme.border }]}>
            <Pressable onPress={() => playTrack(track)} style={styles.artButton}
              accessibilityRole="button" accessibilityLabel={`${isPlaying ? 'Pause' : 'Preview'} ${track.title} by ${track.artist}`}>
              <View style={[styles.artwork, { backgroundColor: theme.surfaceAlt, borderColor: isPlaying ? theme.accent : 'transparent' }]}>
                {track.artworkUrl ? <Image source={{ uri: track.artworkUrl }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" /> : (
                  <Ionicons name="musical-note" size={23} color={theme.textMuted} />
                )}
                <View style={styles.playOverlay}>
                  <Ionicons name={isPlaying ? 'pause' : 'play'} size={17} color="#FFFFFF" />
                </View>
              </View>
            </Pressable>
            <Pressable onPress={() => chooseTrack(track)} style={styles.trackInfo}
              accessibilityRole="button" accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`Use ${track.title} by ${track.artist}`}>
              <Text numberOfLines={1} style={[styles.trackTitle, { color: isSelected ? theme.accent : theme.text }]}>{track.title}</Text>
              <Text numberOfLines={1} style={[styles.trackMeta, { color: theme.textMuted }]}>
                {track.artist} · {posts} {posts === 1 ? 'post' : 'posts'} · {formatTrackTime(track.durationSec)}
              </Text>
            </Pressable>
            <Pressable onPress={() => toggleBookmark(track)} style={styles.bookmark}
              accessibilityRole="button" accessibilityState={{ selected: isSaved }}
              accessibilityLabel={isSaved ? `Remove ${track.title} from Favorites` : `Save ${track.title} to Favorites`}>
              <Ionicons name={isSaved ? 'bookmark' : 'bookmark-outline'} size={21} color={theme.text} />
            </Pressable>
            <Pressable onPress={() => chooseTrack(track)} style={[styles.useButton, { backgroundColor: isSelected ? theme.accentSoft : theme.surfaceAlt }]}
              accessibilityRole="button" accessibilityState={{ selected: isSelected }}
              accessibilityLabel={isSelected ? `${track.title} selected` : `Select ${track.title}`}>
              <Ionicons name={isSelected ? 'checkmark' : 'add'} size={20} color={isSelected ? theme.accent : theme.text} />
            </Pressable>
          </View>
        );
      }) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheetSearchHeader: { minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 },
  openSearch: { width: 36, height: 34, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', alignItems: 'stretch', justifyContent: 'space-between', marginBottom: 12 },
  tab: { flex: 1, minHeight: 43, alignItems: 'center', justifyContent: 'center', gap: 7 },
  tabLabel: { fontSize: 13 },
  tabUnderline: { height: 2, width: '72%', borderRadius: 2 },
  searchWrap: { minHeight: 44, borderRadius: 11, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  search: { flex: 1, minHeight: 42, fontSize: 14, paddingVertical: 0 },
  clearSearch: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
  state: { minHeight: 96, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 20 },
  retry: { padding: 8 },
  trackRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 7 },
  artButton: { width: 50, height: 50 },
  artwork: { width: 50, height: 50, borderRadius: 7, borderWidth: 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  playOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.28)', alignItems: 'center', justifyContent: 'center' },
  trackInfo: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 3, minHeight: 48 },
  trackTitle: { fontSize: 14, fontWeight: '700' },
  trackMeta: { fontSize: 11 },
  bookmark: { width: 34, height: 42, alignItems: 'center', justifyContent: 'center' },
  useButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
