/**
 * Esogram STORY — GIPHY Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ (X)                              │
 *   │   ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐     │  EMPTY user photo placeholder
 *   │   │       (camera)         │  Aa │  + right round tool buttons
 *   │   │ USER PHOTO WILL GO HERE│  ☺  │  + chosen GIPHY loops on top
 *   │   │        - EMPTY -       │  ♫  │
 *   │   └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘  ⋮  │
 *   │ ┌──────────────────────────────┐ │
 *   │ │ GIPHY ● ● ● ●             X  │ │  black bold + pink/yellow/green/blue
 *   │ │ [ Search GIPHY             ] │ │  #F3F4F6 search bar
 *   │ │ Trending  Stickers  GIFs     │ │  Trending selected black + underline
 *   │ │ ┌────┐ ┌────┐ ┌────┐         │ │  3-column GIPHY grid, colored cards,
 *   │ │ │GIPHY│ │GIPHY│ │GIPHY│      │ │  white GIPHY badge bottom-left
 *   │ │ └────┘ └────┘ └────┘         │ │
 *   │ │ [          Done            ] │ │  BLACK #000000, white text
 *   │ └──────────────────────────────┘ │
 *   └──────────────────────────────────┘
 *
 * No user photo is hardcoded: the top box is empty unless the user's own photo
 * URI is passed. GIPHY content comes from the real GIPHY API through
 * lib/giphy (stickers/trending, stickers/search, gifs/trending, gifs/search).
 * Tap a GIPHY to place it on the photo (it loops). Done saves
 * giphySticker = { giphyId, giphyUrl, type: 'sticker' | 'gif', x, y, scale }
 * to the shared sticker draft and returns to the Story Editor. X cancels.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  gifPreview,
  gifUrl,
  isGiphyConfigured,
  searchGifs,
  trending,
  trendingStickers,
  type GiphyGif,
} from '@/lib/giphy';
import { addStoryStickerDraft } from '../navigation/storyStickerDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const MUTED = '#6B7280';
const PINK = '#EC4899';
const YELLOW = '#FACC15';
const GREEN = '#22C55E';
const BLUE = '#3B82F6';
const PLACEHOLDER_BG = '#F3F4F6';
const PLACEHOLDER_BORDER = '#C4C9D0';
const SEARCH_BG = '#F3F4F6';
const LINE = '#E5E7EB';

const CARD_COLORS = ['#EC4899', '#FACC15', '#22C55E', '#2196F3', '#9333EA', '#F97316'];
const DOT_COLORS = [PINK, YELLOW, GREEN, BLUE];

type Tab = 'trending' | 'stickers' | 'gifs';
const TABS: { key: Tab; label: string }[] = [
  { key: 'trending', label: 'Trending' },
  { key: 'stickers', label: 'Stickers' },
  { key: 'gifs', label: 'GIFs' },
];

type PlacedGif = {
  id: string;
  giphyId: string;
  giphyUrl: string;
  type: 'sticker' | 'gif';
  title: string;
  x: number;
  y: number;
  scale: number;
};

function uid() {
  return `gif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function StoryGiphy() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string }>();
  const userSelectedPhoto = typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;

  const [tab, setTab] = useState<Tab>('trending');
  const [query, setQuery] = useState('');
  const [gifs, setGifs] = useState<GiphyGif[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [placed, setPlaced] = useState<PlacedGif[]>([]);

  const configured = useMemo(() => isGiphyConfigured(), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    const timer = setTimeout(async () => {
      try {
        if (!configured) throw new Error('GIPHY is not configured.');
        const term = query.trim();
        const isSticker = tab !== 'gifs';
        let result: GiphyGif[];
        if (term) {
          result = await searchGifs(term, isSticker, 24);
        } else if (tab === 'gifs') {
          result = await trending(24);
        } else {
          result = await trendingStickers(24);
        }
        if (!alive) return;
        setGifs(result.filter((gif) => gif.id));
      } catch {
        if (!alive) return;
        setGifs([]);
        setError('GIPHY is unavailable right now.');
      } finally {
        if (alive) setLoading(false);
      }
    }, query.trim() ? 350 : 0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [configured, query, tab]);

  const placeGif = (gif: GiphyGif) => {
    const item: PlacedGif = {
      id: uid(),
      giphyId: gif.id,
      giphyUrl: gifPreview(gif) || gifUrl(gif),
      type: tab === 'gifs' || !gif.isSticker ? 'gif' : 'sticker',
      title: gif.title || 'GIPHY',
      x: 0.5,
      y: 0.42,
      scale: 1,
    };
    setPlaced((prev) => [...prev, item]);
  };

  const removePlaced = (id: string) => {
    setPlaced((prev) => prev.filter((item) => item.id !== id));
  };

  const onClose = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/story/stickers' as never);
  };

  const onDone = () => {
    placed.forEach((item) => {
      addStoryStickerDraft({
        id: item.id,
        type: 'gif',
        emoji: 'GIF',
        label: item.title,
        x: item.x,
        y: item.y,
        scale: item.scale,
        giphyId: item.giphyId,
        giphyUrl: item.giphyUrl,
        gifType: item.type,
      });
    });
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top: empty user photo placeholder + side tool buttons */}
      <View style={styles.topArea}>
        <Pressable
          style={styles.closeBtn}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close GIPHY without saving">
          <Ionicons name="close" size={24} color={BLACK} />
        </Pressable>

        <View style={styles.photoBox}>
          {userSelectedPhoto ? (
            <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <Ionicons name="camera-outline" size={56} color="#AEB4BD" />
              <Text style={styles.emptyPhotoText}>{'USER PHOTO WILL GO HERE -\nEMPTY'}</Text>
            </View>
          )}

          {/* Placed GIPHY loops on top of the photo box */}
          {placed.map((item) => (
            <Pressable
              key={item.id}
              style={[styles.placedGif, { left: `${item.x * 100}%`, top: `${item.y * 100}%` }]}
              onPress={() => removePlaced(item.id)}
              accessibilityRole="button"
              accessibilityLabel={`${item.title} GIPHY, tap to remove`}>
              <Image source={{ uri: item.giphyUrl }} style={styles.placedGifImage} resizeMode="contain" />
            </Pressable>
          ))}
        </View>

        <View style={styles.sideTools} pointerEvents="none">
          <View style={styles.sideBtn}>
            <Text style={styles.sideAa}>Aa</Text>
          </View>
          <View style={styles.sideBtn}>
            <Ionicons name="happy-outline" size={22} color={BLACK} />
          </View>
          <View style={styles.sideBtn}>
            <Ionicons name="musical-notes" size={22} color={BLACK} />
          </View>
          <View style={styles.sideBtn}>
            <Ionicons name="paper-plane-outline" size={22} color={BLACK} />
          </View>
          <View style={styles.sideBtn}>
            <Ionicons name="bookmark" size={22} color={BLACK} />
          </View>
          <View style={styles.sideBtn}>
            <Ionicons name="ellipsis-horizontal" size={22} color={BLACK} />
          </View>
        </View>
      </View>

      {/* Bottom sheet: GIPHY header, search, tabs, grid, Done */}
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 10 }]}>
        <View style={styles.headerRow}>
          <View style={styles.brandRow}>
            <Text style={styles.brandText}>GIPHY</Text>
            {DOT_COLORS.map((color) => (
              <View key={color} style={[styles.brandDot, { backgroundColor: color }]} />
            ))}
          </View>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close GIPHY">
            <Ionicons name="close" size={24} color={BLACK} />
          </Pressable>
        </View>

        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color={MUTED} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search GIPHY"
            placeholderTextColor={MUTED}
            style={styles.searchInput}
            autoCorrect={false}
            accessibilityLabel="Search GIPHY"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={MUTED} />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.tabsRow}>
          {TABS.map((item) => {
            const active = tab === item.key;
            return (
              <Pressable
                key={item.key}
                style={styles.tabBtn}
                onPress={() => setTab(item.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${item.label} tab`}>
                <Text style={[styles.tabText, active ? styles.tabTextActive : null]}>{item.label}</Text>
                {active ? <View style={styles.tabUnderline} /> : null}
              </Pressable>
            );
          })}
        </View>

        <ScrollView
          style={styles.gridScroll}
          contentContainerStyle={styles.grid}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {loading && gifs.length === 0 ? <ActivityIndicator style={styles.loader} color={BLACK} /> : null}
          {error ? <Text style={styles.emptyText}>{error}</Text> : null}
          {!loading && !error && gifs.length === 0 ? (
            <Text style={styles.emptyText}>No GIPHY results found.</Text>
          ) : null}
          {gifs.map((gif, index) => {
            const uri = gifPreview(gif) || gifUrl(gif);
            return (
              <Pressable
                key={gif.id}
                style={[styles.card, { backgroundColor: CARD_COLORS[index % CARD_COLORS.length] }]}
                onPress={() => placeGif(gif)}
                accessibilityRole="button"
                accessibilityLabel={`Add GIPHY ${gif.title || 'sticker'}`}>
                {uri ? <Image source={{ uri }} style={styles.cardImage} resizeMode="contain" /> : null}
                <View style={styles.giphyBadge}>
                  <Text style={styles.giphyBadgeText}>GIPHY</Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        <Pressable
          style={[styles.doneButton, placed.length ? null : styles.disabled]}
          onPress={onDone}
          disabled={placed.length === 0}
          accessibilityRole="button"
          accessibilityLabel="Done, add GIPHY sticker">
          <Text style={styles.doneButtonText}>Done</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  disabled: { opacity: 0.45 },
  topArea: {
    height: 250,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  closeBtn: {
    position: 'absolute',
    top: 6,
    left: 14,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  photoBox: {
    width: '78%',
    height: 200,
    borderRadius: 18,
    backgroundColor: PLACEHOLDER_BG,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: PLACEHOLDER_BORDER,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userPhoto: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  emptyPhoto: { alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 16 },
  emptyPhotoText: {
    color: '#9CA3AF',
    fontSize: 14,
    lineHeight: 19,
    textAlign: 'center',
    letterSpacing: 0.2,
    fontFamily: fonts2026.sansMedium,
  },
  placedGif: {
    position: 'absolute',
    width: 110,
    height: 110,
    marginLeft: -55,
    marginTop: -55,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placedGifImage: { width: '100%', height: '100%' },
  sideTools: {
    position: 'absolute',
    right: 10,
    top: 8,
    gap: 8,
  },
  sideBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  sideAa: { color: BLACK, fontSize: 16, fontFamily: fonts2026.sansBold },
  sheet: {
    flex: 1,
    backgroundColor: WHITE,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 14,
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  brandText: { color: BLACK, fontSize: 24, fontFamily: fonts2026.sansHeadline, letterSpacing: 0.5, marginRight: 4 },
  brandDot: { width: 8, height: 8, borderRadius: 4 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    borderRadius: 12,
    backgroundColor: SEARCH_BG,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    color: BLACK,
    fontSize: 16,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  tabsRow: { flexDirection: 'row', gap: 22, marginBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: LINE },
  tabBtn: { paddingBottom: 8, alignItems: 'center' },
  tabText: { color: MUTED, fontSize: 16, fontFamily: fonts2026.sansMedium },
  tabTextActive: { color: BLACK, fontFamily: fonts2026.sansBold },
  tabUnderline: { position: 'absolute', bottom: -1, left: 0, right: 0, height: 2, backgroundColor: BLACK },
  gridScroll: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 8 },
  loader: { width: '100%', marginTop: 24 },
  emptyText: { width: '100%', color: MUTED, fontSize: 14, textAlign: 'center', paddingVertical: 24, fontFamily: fonts2026.sans },
  card: {
    width: '31.5%',
    aspectRatio: 1,
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardImage: { width: '100%', height: '100%' },
  giphyBadge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    backgroundColor: WHITE,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },
  giphyBadgeText: { color: BLACK, fontSize: 10, fontFamily: fonts2026.sansHeadline, letterSpacing: 0.3 },
  doneButton: {
    height: 52,
    borderRadius: 12,
    backgroundColor: BLACK,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  doneButtonText: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sansBold },
});
