import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fetchLinkableVideos, type LinkableVideo } from '@/lib/api';
import { useProfileStore } from '@/store/profileStore';

function durationLabel(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function viewsLabel(views: number): string {
  if (!Number.isFinite(views) || views <= 0) return 'No views yet';
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1).replace(/\.0$/, '')}M views`;
  if (views >= 1000) return `${(views / 1000).toFixed(1).replace(/\.0$/, '')}K views`;
  return `${views} ${views === 1 ? 'view' : 'views'}`;
}

/**
 * Full-screen picker for the internal video link. It lists the account's own
 * reels or searches public Esogram videos, then returns the chosen video id.
 */
export function InternalVideoLinkPicker({
  initialVideo,
  onDone,
  onCancel,
}: {
  initialVideo: LinkableVideo | null;
  onDone: (video: LinkableVideo | null) => void;
  onCancel: () => void;
}) {
  const insets = useSafeAreaInsets();
  const me = useProfileStore((state) => state.me);
  const [tab, setTab] = useState<'mine' | 'search'>('mine');
  const [query, setQuery] = useState('');
  const [videos, setVideos] = useState<LinkableVideo[]>([]);
  const [selected, setSelected] = useState<LinkableVideo | null>(initialVideo);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    const trimmed = query.trim();
    if (tab === 'search' && !trimmed) {
      setVideos([]);
      setLoading(false);
      setError('');
      return () => { alive = false; };
    }
    setLoading(true);
    setError('');
    const timer = setTimeout(() => {
      void fetchLinkableVideos({ query: tab === 'search' ? trimmed : '', username: me })
        .then((rows) => {
          if (alive) setVideos(rows);
        })
        .catch(() => {
          if (!alive) return;
          setVideos([]);
          setError('Videos could not load. Try again.');
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, tab === 'search' ? 300 : 0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [tab, query, me, reloadKey]);

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <Pressable onPress={onCancel} style={styles.icon} accessibilityRole="button" accessibilityLabel="Cancel linking a video">
          <Ionicons name="chevron-back" size={26} color="#171717" />
        </Pressable>
        <Text style={styles.title}>Link a video</Text>
        {initialVideo ? (
          <Pressable onPress={() => onDone(null)} style={styles.clear} accessibilityRole="button" accessibilityLabel="Remove linked video">
            <Text style={styles.clearText}>Remove</Text>
          </Pressable>
        ) : (
          <View style={styles.icon} />
        )}
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color="#777" />
        <TextInput
          value={query}
          onChangeText={(value) => {
            setQuery(value);
            if (value.trim()) setTab('search');
          }}
          onFocus={() => setTab('search')}
          placeholder="Search your videos and Esogram"
          placeholderTextColor="#777"
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.searchInput}
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color="#888" />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.tabs}>
        <Pressable onPress={() => setTab('mine')} style={styles.tab} accessibilityRole="tab" accessibilityState={{ selected: tab === 'mine' }}>
          <Text style={[styles.tabText, tab === 'mine' && styles.tabTextOn]}>Your videos</Text>
          {tab === 'mine' ? <View style={styles.tabLine} /> : null}
        </Pressable>
        <Pressable onPress={() => setTab('search')} style={styles.tab} accessibilityRole="tab" accessibilityState={{ selected: tab === 'search' }}>
          <Text style={[styles.tabText, tab === 'search' && styles.tabTextOn]}>Search</Text>
          {tab === 'search' ? <View style={styles.tabLine} /> : null}
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {selected ? (
          <View style={styles.selectedChip}>
            <Ionicons name="checkmark-circle" size={15} color="#FE2C55" />
            <Text style={styles.selectedText} numberOfLines={1}>
              {selected.title}{selected.username ? ` · @${selected.username}` : ''}
            </Text>
          </View>
        ) : null}

        {loading ? <ActivityIndicator color="#FE2C55" style={styles.loader} /> : null}
        {!loading && error ? (
          <Pressable onPress={() => setReloadKey((value) => value + 1)} style={styles.emptyBox} accessibilityRole="button">
            <Text style={styles.emptyTitle}>{error}</Text>
            <Text style={styles.emptyHint}>Tap to try again.</Text>
          </Pressable>
        ) : null}
        {!loading && !error && tab === 'search' && !query.trim() ? (
          <View style={styles.emptyBox}>
            <Ionicons name="search-outline" size={34} color="#888" />
            <Text style={styles.emptyTitle}>Search Esogram videos</Text>
            <Text style={styles.emptyHint}>Type a caption, title or hashtag in the search box.</Text>
          </View>
        ) : null}
        {!loading && !error && videos.length === 0 && !(tab === 'search' && !query.trim()) ? (
          <View style={styles.emptyBox}>
            <Ionicons name={tab === 'mine' ? 'videocam-outline' : 'search-outline'} size={34} color="#888" />
            <Text style={styles.emptyTitle}>{tab === 'mine' ? 'No videos yet' : 'No videos found'}</Text>
            <Text style={styles.emptyHint}>
              {tab === 'mine' ? 'Post a reel first, then link it inside a post.' : 'Try a different search.'}
            </Text>
          </View>
        ) : null}

        {!loading && !error ? videos.map((video) => {
          const active = selected?.id === video.id;
          const duration = durationLabel(video.duration);
          return (
            <Pressable
              key={video.id}
              onPress={() => setSelected(video)}
              style={[styles.row, active && styles.rowOn]}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={`${video.title} by ${video.username}`}>
              <View style={styles.thumb}>
                {video.thumbUrl ? (
                  <Image source={{ uri: video.thumbUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
                ) : (
                  <Ionicons name="videocam-outline" size={26} color="#888" />
                )}
                {duration ? <Text style={styles.duration}>{duration}</Text> : null}
              </View>
              <View style={styles.info}>
                <Text style={styles.rowTitle} numberOfLines={2}>{video.title}</Text>
                <Text style={styles.handle} numberOfLines={1}>@{video.username}</Text>
                <View style={styles.metaRow}>
                  <Ionicons name="videocam-outline" size={12} color="#777" />
                  <Text style={styles.meta} numberOfLines={1}>{viewsLabel(video.views)}</Text>
                </View>
              </View>
              <View style={[styles.radio, active && styles.radioOn]}>
                {active ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
              </View>
            </Pressable>
          );
        }) : null}
      </ScrollView>

      <View style={styles.footer}>
        <Text style={styles.footerHint}>
          {selected ? '1 video selected' : 'Choose one video to link'}
        </Text>
        <Pressable
          onPress={() => { if (selected) onDone(selected); }}
          disabled={!selected}
          style={[styles.primary, !selected && styles.primaryDisabled]}
          accessibilityRole="button"
          accessibilityLabel="Link selected video">
          <Text style={styles.primaryText}>Link selected video</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 11, backgroundColor: '#FFFFFF' },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 10 },
  icon: { width: 46, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '800', color: '#161616' },
  clear: { minWidth: 64, height: 44, alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: 8 },
  clearText: { color: '#FE2C55', fontSize: 14, fontWeight: '800' },
  searchBox: {
    marginHorizontal: 16,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: '#F3F3F3',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  searchInput: { flex: 1, color: '#171717', fontSize: 15, paddingVertical: 8 },
  tabs: { flexDirection: 'row', gap: 20, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 8 },
  tab: { paddingBottom: 6 },
  tabText: { color: '#7F7F88', fontSize: 13, fontWeight: '700' },
  tabTextOn: { color: '#161616' },
  tabLine: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, borderRadius: 2, backgroundColor: '#FE2C55' },
  list: { paddingHorizontal: 16, paddingBottom: 16, gap: 9 },
  selectedChip: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFF0F4',
    borderRadius: 8,
    paddingVertical: 5,
    paddingHorizontal: 8,
  },
  selectedText: { flexShrink: 1, color: '#3D3D42', fontSize: 11.5, fontWeight: '700' },
  loader: { paddingVertical: 28 },
  emptyBox: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 24, gap: 8 },
  emptyTitle: { color: '#161616', fontSize: 15, fontWeight: '800', textAlign: 'center' },
  emptyHint: { color: '#777', fontSize: 13, lineHeight: 19, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 9,
    borderRadius: 15,
    backgroundColor: '#F7F7F8',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  rowOn: { borderColor: '#FE2C55', backgroundColor: '#FFF4F6' },
  thumb: {
    width: 78,
    height: 96,
    borderRadius: 11,
    overflow: 'hidden',
    backgroundColor: '#E5E5E9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  duration: {
    position: 'absolute',
    right: 5,
    bottom: 5,
    overflow: 'hidden',
    backgroundColor: 'rgba(0,0,0,0.72)',
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 2,
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '700',
  },
  info: { flex: 1, minWidth: 0, gap: 3 },
  rowTitle: { color: '#161616', fontSize: 14.5, lineHeight: 19, fontWeight: '800' },
  handle: { color: '#616161', fontSize: 12 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  meta: { color: '#777', fontSize: 11.5 },
  radio: {
    width: 25,
    height: 25,
    borderRadius: 13,
    borderWidth: 1.6,
    borderColor: '#8A8A90',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 3,
  },
  radioOn: { backgroundColor: '#FE2C55', borderColor: '#FE2C55' },
  footer: { paddingHorizontal: 16, paddingTop: 10, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E5E5E9' },
  footerHint: { color: '#777', fontSize: 11.5, textAlign: 'center' },
  primary: { minHeight: 50, borderRadius: 14, backgroundColor: '#FE2C55', alignItems: 'center', justifyContent: 'center' },
  primaryDisabled: { opacity: 0.45 },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
