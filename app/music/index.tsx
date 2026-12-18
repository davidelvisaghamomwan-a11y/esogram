/**
 * Music — /music (esogram://music)
 *
 * Tabs: For You, Trending, Saved, Original Audio. Search opens /music/search;
 * a row opens /reels/audio/:audioId. Use sends the track to the reel camera.
 * Tracks come from the global Audius catalogue through the Worker.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { type } from '@/lib/typography';
import { useMusicStore } from '@/store/musicStore';
import { useAudioPreviewStore } from '@/store/audioPreviewStore';
import { AudioCard, AudioRow } from '@/components/music/AudioRow';
import { go } from '@/utils/navigation';

const TABS = ['For You', 'Trending', 'Saved', 'Original Audio'] as const;
type Tab = (typeof TABS)[number];

export default function MusicScreen() {
  const theme = useTheme();
  const { gutter, contentMax } = useLayout();
  const tracks = useMusicStore((state) => state.tracks);
  const savedIds = useMusicStore((state) => state.savedIds);
  const status = useMusicStore((state) => state.status);
  const hydrate = useMusicStore((state) => state.hydrate);
  const toggleSave = useMusicStore((state) => state.toggleSave);
  const previewTrack = useAudioPreviewStore((state) => state.track);
  const previewWanted = useAudioPreviewStore((state) => state.wanted);
  const playPreview = useAudioPreviewStore((state) => state.play);
  const [tab, setTab] = useState<Tab>('For You');

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const list =
    tab === 'Saved'
      ? tracks.filter((track) => savedIds.includes(track.id))
      : tab === 'For You'
        ? tracks
        : tracks.filter((track) => (tab === 'Trending' ? track.mood === 'Trending' : track.mood === 'Original Audio'));

  const loading = status === 'loading' && tracks.length === 0;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => go('/explore')} style={styles.icon} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, type.h3, { color: theme.text }]}>Music</Text>
        <Pressable onPress={() => go('/music/saved')} style={styles.icon} accessibilityLabel="Saved audio">
          <Ionicons name={savedIds.length ? 'bookmark' : 'bookmark-outline'} size={22} color={theme.text} />
        </Pressable>
      </View>

      <Pressable
        onPress={() => go('/music/search')}
        style={[styles.search, { backgroundColor: theme.input, borderColor: theme.border, marginHorizontal: gutter }]}
        accessibilityRole="button"
        accessibilityLabel="Search music">
        <Ionicons name="search" size={18} color={theme.textMuted} />
        <Text style={[styles.searchText, { color: theme.textMuted }]}>Search music and artists</Text>
      </Pressable>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.tabs, { paddingHorizontal: gutter }]}>
        {TABS.map((item) => (
          <Pressable
            key={item}
            onPress={() => setTab(item)}
            style={[styles.tab, { backgroundColor: tab === item ? theme.accent : theme.surfaceAlt }]}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === item }}>
            <Text style={[styles.tabText, { color: tab === item ? theme.onAccent : theme.text }]}>{item}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <ScrollView contentContainerStyle={{ paddingBottom: 40, width: contentMax, alignSelf: "center" }}>
        {tab === 'For You' && tracks.length > 0 ? (
          <>
            <Text style={[styles.section, type.bodyStrong, { color: theme.text }]}>Made for you</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: gutter }}>
              {tracks.slice(0, 5).map((track, index) => (
                <AudioCard key={track.id} track={track} index={index} />
              ))}
            </ScrollView>
          </>
        ) : null}
        <Text style={[styles.section, { color: theme.text }]}>{tab}</Text>
        {loading ? (
          <ActivityIndicator style={{ marginTop: 24 }} color={theme.textMuted} />
        ) : list.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="musical-notes-outline" size={40} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>No audio here yet.</Text>
          </View>
        ) : (
          list.map((track, index) => {
            const playing = previewWanted && previewTrack?.id === track.id;
            return (
              <AudioRow
                key={track.id}
                track={track}
                index={index}
                saved={savedIds.includes(track.id)}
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
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, margin: 12, paddingHorizontal: 12, minHeight: 42, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  searchText: { fontSize: 14 },
  tabs: { gap: 8, paddingHorizontal: 12, paddingBottom: 8 },
  tab: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  tabText: { fontSize: 13, fontWeight: '600' },
  section: { fontSize: 16, fontWeight: '700', paddingHorizontal: 12, marginTop: 12, marginBottom: 8 },
  empty: { alignItems: 'center', gap: 8, paddingTop: 40 },
  emptyText: { fontSize: 14 },
});
