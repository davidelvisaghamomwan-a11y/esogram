import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { apiRequest } from '@/lib/api';
import { fetchGlobalTracks, formatTrackTime, type AudioTrack } from '@/lib/globalMusic';
import { useTheme } from '@/lib/theme';
import { useAudioPreviewStore } from '@/store/audioPreviewStore';
import { useMusicStore } from '@/store/musicStore';
import type { CreateAudioPreset } from '../navigation/createFlow';

type RelatedVideo = {
  id: string;
  thumbnail?: string;
  posterUrl?: string;
  thumbnailUrl?: string;
  imageUrl?: string;
  thumbnail_url?: string;
  poster_url?: string;
  image_url?: string;
  caption?: string;
  title?: string;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  onDiscover: () => void;
  onSelect: (track: CreateAudioPreset) => void;
};

const SETTINGS_KEY = 'recentSoundSearches';
const MAX_RECENT = 10;

export default function CameraSoundSearchPage({ visible, onClose, onDiscover, onSelect }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [suggestions, setSuggestions] = useState<AudioTrack[]>([]);
  const [results, setResults] = useState<AudioTrack[]>([]);
  const [videos, setVideos] = useState<RelatedVideo[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [searching, setSearching] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setQuery('');
    setSubmitted(false);
    setResults([]);
    setVideos([]);
    setError('');
    setLoadingSuggestions(true);
    void Promise.all([
      apiRequest<Record<string, unknown>>('/api/settings', undefined, 12000, false, true)
        .then((settings) => {
          const value = settings[SETTINGS_KEY];
          if (active && Array.isArray(value)) {
            setRecent(value.filter((item): item is string => typeof item === 'string').slice(0, MAX_RECENT));
          }
        })
        .catch(() => { if (active) setRecent([]); }),
      fetchGlobalTracks('', 0, '', undefined)
        .then((tracks) => { if (active) setSuggestions(tracks.slice(0, 8)); })
        .catch(() => { if (active) setSuggestions([]); }),
    ]).finally(() => { if (active) setLoadingSuggestions(false); });
    return () => { active = false; };
  }, [visible]);

  const persistRecent = useCallback(async (next: string[]) => {
    setRecent(next);
    try {
      await apiRequest('/api/settings/' + SETTINGS_KEY, {
        method: 'PATCH',
        body: JSON.stringify({ value: next.slice(0, MAX_RECENT) }),
      }, 12000, false, true);
    } catch {
      // The visible list remains usable offline; it will be reloaded from the account on next open.
    }
  }, []);

  const runSearch = useCallback(async (raw: string) => {
    const value = raw.trim().replace(/\\s+/g, ' ').slice(0, 100);
    if (!value) return;
    Keyboard.dismiss();
    setQuery(value);
    setSubmitted(true);
    setSearching(true);
    setError('');
    setVideos([]);
    const next = [value, ...recent.filter((item) => item.toLocaleLowerCase() !== value.toLocaleLowerCase())].slice(0, MAX_RECENT);
    void persistRecent(next);
    try {
      const tracks = await fetchGlobalTracks(value, 0, '');
      setResults(tracks);
      if (tracks[0]) {
        // Related clips are real Esogram posts using the matched audio, not fabricated preview cards.
        const related = await apiRequest<{ reels?: RelatedVideo[] }>(
          `/api/audio/${encodeURIComponent(tracks[0].id)}/reels?limit=8`,
          undefined,
          12000
        ).catch(() => ({ reels: [] }));
        setVideos(Array.isArray(related.reels) ? related.reels : []);
      }
    } catch {
      setResults([]);
      setError('Sounds could not load. Check your connection and try again.');
    } finally {
      setSearching(false);
    }
  }, [persistRecent, recent]);

  const removeRecent = (value: string) => {
    void persistRecent(recent.filter((item) => item !== value));
  };

  const chooseTrack = (track: AudioTrack) => {
    setSelectedId(track.id);
    useAudioPreviewStore.getState().stop();
    useMusicStore.getState().remember(track.id, track);
    onSelect({
      id: track.id,
      title: track.title,
      artist: track.artist,
      streamUrl: track.previewUrl,
      trackDuration: track.durationSec,
      trimStart: 0,
      trimDuration: Math.min(15, track.durationSec),
    });
  };

  const displayedRecent = expanded ? recent : recent.slice(0, 4);
  const videoRows = useMemo(() => videos.slice(0, 8), [videos]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={[styles.screen, { backgroundColor: '#FFFFFF', paddingTop: insets.top }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.headerIcon} accessibilityRole="button" accessibilityLabel="Close sound search">
            <Ionicons name="close" size={27} color="#171717" />
          </Pressable>
          <View style={styles.headerHeading}><Text style={styles.headerTitle}>Sounds</Text><Ionicons name="chevron-down" size={15} color="#171717" /></View>
          <View style={styles.headerIcon} />
        </View>

        <View style={styles.searchRow}>
          <View style={styles.searchField}>
            <Ionicons name="search" size={19} color="#858585" />
            <TextInput
              value={query}
              onChangeText={(value) => { setQuery(value); if (submitted) setSubmitted(false); }}
              onSubmitEditing={() => void runSearch(query)}
              placeholder="Search"
              placeholderTextColor="#8B8B8B"
              returnKeyType="search"
              autoCorrect={false}
              autoCapitalize="none"
              style={styles.searchInput}
              accessibilityLabel="Search sounds"
              autoFocus
            />
            {query.length > 0 ? (
              <Pressable onPress={() => { setQuery(''); setSubmitted(false); setResults([]); setVideos([]); }} accessibilityRole="button" accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={18} color="#8B8B8B" />
              </Pressable>
            ) : null}
          </View>
          <Pressable onPress={() => void runSearch(query)} style={styles.searchAction} accessibilityRole="button">
            <Text style={styles.searchActionText}>Search</Text>
          </Pressable>
          {submitted ? (
            <Pressable onPress={() => { setSubmitted(false); setResults([]); setVideos([]); }} style={styles.filterButton} accessibilityRole="button" accessibilityLabel="Clear results">
              <Ionicons name="options-outline" size={21} color="#222222" />
            </Pressable>
          ) : null}
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          {!submitted ? (
            <>
              <Pressable onPress={onDiscover} style={styles.discoverRow} accessibilityRole="button">
                <View style={styles.discoverIcon}><Ionicons name="musical-notes" size={20} color="#333333" /></View>
                <Text style={styles.discoverText}>Discover more sounds</Text>
                <Ionicons name="chevron-forward" size={19} color="#8C8C8C" />
              </Pressable>

              {recent.length > 0 ? (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Recent searches</Text>
                  {displayedRecent.map((item) => (
                    <View key={item} style={styles.recentRow}>
                      <Pressable onPress={() => void runSearch(item)} style={styles.recentTap} accessibilityRole="button">
                        <Ionicons name="time-outline" size={19} color="#777777" />
                        <Text numberOfLines={1} style={styles.recentText}>{item}</Text>
                      </Pressable>
                      <Pressable onPress={() => removeRecent(item)} style={styles.deleteRecent} accessibilityRole="button" accessibilityLabel={`Remove ${item} from recent searches`}>
                        <Ionicons name="close" size={18} color="#777777" />
                      </Pressable>
                    </View>
                  ))}
                  {recent.length > 4 ? (
                    <Pressable onPress={() => setExpanded((value) => !value)} style={styles.seeMore}>
                      <Text style={styles.seeMoreText}>{expanded ? 'See less' : 'See more'}</Text>
                      <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={15} color="#777777" />
                    </Pressable>
                  ) : null}
                </View>
              ) : null}

              <View style={styles.section}>
                <Text style={styles.sectionTitle}>You may like</Text>
                {loadingSuggestions ? <ActivityIndicator style={{ marginTop: 16 }} color="#FE2C55" /> : null}
                {!loadingSuggestions && suggestions.map((track) => (
                  <Pressable key={track.id} onPress={() => void runSearch(track.title)} style={styles.suggestionRow} accessibilityRole="button">
                    <View style={styles.bullet} />
                    <View style={styles.suggestionCopy}>
                      <Text numberOfLines={1} style={styles.suggestionTitle}>{track.title}</Text>
                      <Text numberOfLines={1} style={styles.suggestionArtist}>{track.artist}</Text>
                    </View>
                  </Pressable>
                ))}
                {!loadingSuggestions && suggestions.length === 0 ? (
                  <Text style={styles.emptyText}>Suggestions will appear when music is available.</Text>
                ) : null}
              </View>
            </>
          ) : (
            <>
              {searching ? <View style={styles.loadingState}><ActivityIndicator color="#FE2C55" /><Text style={styles.loadingText}>Searching sounds…</Text></View> : null}
              {error ? <Text style={styles.emptyText}>{error}</Text> : null}
              {!searching && !error && results.length === 0 ? <Text style={styles.emptyText}>No sounds found for “{query}”.</Text> : null}

              {videoRows.length > 0 ? (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Videos with related sounds</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.videoStrip}>
                    {videoRows.map((video) => {
                      const uri = video.thumbnailUrl ?? video.posterUrl ?? video.thumbnail ?? video.imageUrl ?? video.thumbnail_url ?? video.poster_url ?? video.image_url;
                      return (
                        <View key={video.id} style={styles.videoCard}>
                          {uri ? <Image source={{ uri }} style={styles.videoThumb} contentFit="cover" /> : <View style={[styles.videoThumb, styles.videoPlaceholder]}><Ionicons name="play" size={22} color="#FFFFFF" /></View>}
                          <Text numberOfLines={2} style={styles.videoCaption}>{video.caption ?? video.title ?? 'Video using this sound'}</Text>
                        </View>
                      );
                    })}
                  </ScrollView>
                </View>
              ) : null}

              {results.map((track) => (
                <View key={track.id} style={styles.resultRow}>
                  {track.artworkUrl ? <Image source={{ uri: track.artworkUrl }} style={styles.cover} contentFit="cover" /> : (
                    <View style={[styles.cover, styles.coverPlaceholder]}><Ionicons name="musical-note" size={23} color="#888888" /></View>
                  )}
                  <View style={styles.resultCopy}>
                    <Text numberOfLines={1} style={styles.resultTitle}>{track.title}</Text>
                    <Text numberOfLines={1} style={styles.resultMeta}>{track.artist}</Text>
                    <Text numberOfLines={1} style={styles.resultMeta}>{formatTrackTime(track.durationSec)} · {(track.postsCount ?? 0).toLocaleString()} posts</Text>
                  </View>
                  <Pressable onPress={() => chooseTrack(track)} style={styles.selectSound} accessibilityRole="button" accessibilityLabel={`Use ${track.title}`}>
                    <Ionicons name={selectedId === track.id ? 'checkmark' : 'checkmark'} size={18} color="#FFFFFF" />
                  </Pressable>
                </View>
              ))}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 },
  headerIcon: { width: 42, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerHeading: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  headerTitle: { color: '#171717', fontSize: 18, fontWeight: '800' },
  searchRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 10, paddingTop: 8, paddingBottom: 13 },
  searchField: { flex: 1, minHeight: 42, borderRadius: 10, backgroundColor: '#F1F1F2', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 11 },
  searchInput: { flex: 1, paddingVertical: 8, color: '#171717', fontSize: 15 },
  searchAction: { paddingVertical: 10, paddingHorizontal: 1 },
  searchActionText: { color: '#FE2C55', fontSize: 15, fontWeight: '700' },
  filterButton: { width: 26, alignItems: 'center' },
  content: { paddingBottom: 30 },
  discoverRow: { minHeight: 55, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 17, gap: 12 },
  discoverIcon: { width: 30, alignItems: 'center' },
  discoverText: { flex: 1, color: '#242424', fontSize: 14, fontWeight: '600' },
  section: { paddingTop: 20 },
  sectionTitle: { color: '#181818', fontSize: 16, fontWeight: '800', paddingHorizontal: 17, paddingBottom: 8 },
  recentRow: { minHeight: 43, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 17 },
  recentTap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 43 },
  recentText: { flex: 1, color: '#333333', fontSize: 14 },
  deleteRecent: { width: 34, height: 42, alignItems: 'flex-end', justifyContent: 'center' },
  seeMore: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 9 },
  seeMoreText: { color: '#777777', fontSize: 13 },
  suggestionRow: { minHeight: 39, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 19, gap: 12 },
  bullet: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#FE2C55' },
  suggestionCopy: { flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 7 },
  suggestionTitle: { color: '#303030', fontSize: 14, fontWeight: '600', flexShrink: 1 },
  suggestionArtist: { color: '#888888', fontSize: 12, flexShrink: 1 },
  emptyText: { color: '#858585', fontSize: 14, textAlign: 'center', paddingHorizontal: 24, paddingVertical: 28 },
  loadingState: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10, padding: 28 },
  loadingText: { color: '#777777', fontSize: 13 },
  videoStrip: { paddingHorizontal: 17, gap: 10 },
  videoCard: { width: 112 },
  videoThumb: { width: 112, height: 142, borderRadius: 8, backgroundColor: '#D8D8D8' },
  videoPlaceholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#8B8B8B' },
  videoCaption: { color: '#333333', fontSize: 12, marginTop: 5 },
  resultRow: { minHeight: 76, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 11 },
  cover: { width: 54, height: 54, borderRadius: 5, backgroundColor: '#EEEEEE' },
  coverPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  resultCopy: { flex: 1, gap: 2 },
  resultTitle: { color: '#202020', fontSize: 14, fontWeight: '800' },
  resultMeta: { color: '#858585', fontSize: 11 },
  selectSound: { width: 34, height: 34, borderRadius: 18, backgroundColor: '#FE2C55', alignItems: 'center', justifyContent: 'center' },
});
