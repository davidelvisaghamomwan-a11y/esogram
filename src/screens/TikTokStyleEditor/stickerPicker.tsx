import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Asset } from 'expo-asset';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { EMOJIS, STICKERS } from '@/data/mockStickers';
import { gifPreview, isGiphyConfigured, searchGifs, trending, trendingStickers, type GiphyGif } from '@/lib/giphy';
import { useKeyboardHeight } from '@/lib/hooks/useKeyboardHeight';
import { stickerPickerSheetLayout } from './photoSheetLayout';
import type { StickerKind } from '@/src/types/create';

const LEGACY_EMOJI = [
  ['😀', 'Smile'], ['🔥', 'Fire'], ['❤️', 'Heart'], ['⭐', 'Star'], ['🎉', 'Celebrate'], ['✨', 'Sparkle'],
  ['💯', 'Hundred'], ['🙌', 'Hands'], ['😂', 'Laugh'], ['🌟', 'Glowing star'], ['😍', 'Heart eyes'],
  ['🎄', 'Christmas tree'], ['⛄', 'Snowman'], ['🎅', 'Santa'], ['🔔', 'Bell'], ['💖', 'Sparkling heart'],
] as const;

type GlyphItem = {
  glyph: string;
  label: string;
  keywords: string[];
};

type GridEntry =
  | { kind: 'upload' }
  | { kind: 'time'; hours: string; minutes: string }
  | { kind: 'date'; month: string; day: string }
  | { kind: 'glyph'; glyph: string; label: string; favoriteKey: string }
  | { kind: 'giphy'; gif: GiphyGif; isGif: boolean }
  | { kind: 'art'; id: string; label: string; source: number }
  | { kind: 'weather' }
  | { kind: 'weatherBack' }
  | { kind: 'weatherOption'; id: string; glyph: string; label: string };

const GIPHY_CACHE = new Map<string, GiphyGif>();

function rememberGiphy(list: GiphyGif[]) {
  list.forEach((gif) => GIPHY_CACHE.set(gif.id, gif));
}

function dedupe(items: GlyphItem[]): GlyphItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.glyph)) return false;
    seen.add(item.glyph);
    return true;
  });
}

// Existing Esogram stickers and emoji, kept as glyph stickers until real art packs exist.
const STICKER_ITEMS = dedupe([
  ...STICKERS.map((item) => ({ glyph: item.glyph, label: item.name, keywords: item.keywords })),
  ...LEGACY_EMOJI.map(([glyph, label]) => ({ glyph, label, keywords: [label.toLowerCase()] })),
]);

const EMOJI_ITEMS = dedupe(EMOJIS.map((item) => ({
  glyph: item.emoji,
  label: item.name,
  keywords: [item.name.toLowerCase(), item.category, ...item.keywords],
})));

const GLYPH_BY_KEY = new Map<string, GlyphItem>();
[...STICKER_ITEMS, ...EMOJI_ITEMS].forEach((item) => {
  if (!GLYPH_BY_KEY.has(item.glyph)) GLYPH_BY_KEY.set(item.glyph, item);
});

const SEASONAL_WORDS = ['christmas', 'winter', 'snow', 'season', 'sun', 'rainbow', 'flower', 'morning', 'spring', 'summer', 'autumn'];
const SEASONAL_GLYPHS = ['🎄', '⛄', '🎅', '🔔', '☀️', '🌈', '🌻'];
const SPARKLE_WORDS = ['sparkle', 'star', 'glow', 'shiny', 'magic'];
const SPARKLE_GLYPHS = ['✨', '🌟', '💖', '💫', '⭐', '💥', '🌈', '🌸', '⚡'];

const SEASONAL_ITEMS = STICKER_ITEMS.filter((item) =>
  SEASONAL_GLYPHS.includes(item.glyph) || item.keywords.some((word) => SEASONAL_WORDS.includes(word.toLowerCase()))
);
const SPARKLE_ITEMS = STICKER_ITEMS.filter((item) =>
  SPARKLE_GLYPHS.includes(item.glyph) || item.keywords.some((word) => SPARKLE_WORDS.includes(word.toLowerCase()))
);


// Bundled hand-drawn sticker art pack. These are real PNG images, not font glyphs.
const ART_ITEMS = [
  { id: 'heart', label: 'Heart', keywords: ['love', 'like', 'pink'], source: require('../../../assets/stickers/art/heart.png') },
  { id: 'star', label: 'Star', keywords: ['favorite', 'gold'], source: require('../../../assets/stickers/art/star.png') },
  { id: 'sparkle', label: 'Sparkle', keywords: ['magic', 'shine'], source: require('../../../assets/stickers/art/sparkle.png') },
  { id: 'fire', label: 'Fire', keywords: ['hot', 'flame'], source: require('../../../assets/stickers/art/fire.png') },
  { id: 'rainbow', label: 'Rainbow', keywords: ['rain', 'sky', 'color'], source: require('../../../assets/stickers/art/rainbow.png') },
  { id: 'crown', label: 'Crown', keywords: ['king', 'queen', 'royal'], source: require('../../../assets/stickers/art/crown.png') },
  { id: 'flower', label: 'Flower', keywords: ['pink', 'spring', 'bloom'], source: require('../../../assets/stickers/art/flower.png') },
  { id: 'bolt', label: 'Lightning', keywords: ['bolt', 'power', 'energy'], source: require('../../../assets/stickers/art/bolt.png') },
  { id: 'party', label: 'Party', keywords: ['celebrate', 'confetti', 'fun'], source: require('../../../assets/stickers/art/party.png') },
  { id: 'camera', label: 'Camera', keywords: ['photo', 'photography', 'snap'], source: require('../../../assets/stickers/art/camera.png') },
  { id: 'music', label: 'Music', keywords: ['song', 'note', 'sound'], source: require('../../../assets/stickers/art/music.png') },
  { id: 'thumbs', label: 'Thumbs up', keywords: ['like', 'yes', 'good'], source: require('../../../assets/stickers/art/thumbs.png') },
] as const;

const WEATHER_OPTIONS = [
  { id: 'sunny', glyph: '☀️', label: 'Sunny · 24°', keywords: ['weather', 'sun', 'warm', 'hot'] },
  { id: 'partly', glyph: '⛅', label: 'Partly cloudy · 21°', keywords: ['weather', 'sun', 'cloud', 'mild'] },
  { id: 'cloudy', glyph: '☁️', label: 'Cloudy · 18°', keywords: ['weather', 'cloud', 'cool'] },
  { id: 'rain', glyph: '🌧️', label: 'Rain · 17°', keywords: ['weather', 'rain', 'wet', 'umbrella'] },
  { id: 'thunder', glyph: '⛈️', label: 'Thunder · 15°', keywords: ['weather', 'storm', 'lightning'] },
  { id: 'snow', glyph: '❄️', label: 'Snow · -2°', keywords: ['weather', 'snow', 'cold', 'winter'] },
  { id: 'night', glyph: '🌙', label: 'Clear night · 16°', keywords: ['weather', 'night', 'moon', 'clear'] },
  { id: 'windy', glyph: '🌬️', label: 'Windy · 19°', keywords: ['weather', 'wind', 'breeze'] },
] as const;

type TopTab = 'art' | 'stickers' | 'favorites' | 'emoji' | 'seasonal' | 'sparkle';

function formatClock(date: Date) {
  return {
    hours: String(date.getHours()).padStart(2, '0'),
    minutes: String(date.getMinutes()).padStart(2, '0'),
  };
}

function formatDate(date: Date) {
  const month = date.toLocaleDateString([], { month: 'short' })
    .replace(/[^A-Za-z\u00C0-\u024F]/g, '').toUpperCase() || String(date.getMonth() + 1);
  return { month, day: String(date.getDate()) };
}

function timeLabel(date: Date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function dateLabel(date: Date) {
  const formatted = formatDate(date);
  return `${formatted.month} ${formatted.day}`.trim();
}

function matchesQuery(label: string, keywords: readonly string[], query: string) {
  if (!query) return true;
  return `${label} ${keywords.join(' ')}`.toLowerCase().includes(query);
}

export function EditorStickerPicker({ favorites, onFavorite, onPick, onClose }: {
  favorites: readonly string[];
  onFavorite: (item: string) => void;
  onPick: (emoji: string, label: string, art?: boolean, kind?: StickerKind) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const keyboardHeight = useKeyboardHeight();
  const { stripHeight, bottomPadding } = stickerPickerSheetLayout(insets.top, insets.bottom, keyboardHeight > 0);
  const [topTab, setTopTab] = useState<TopTab>('stickers');
  const [gifMode, setGifMode] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [giphyStickers, setGiphyStickers] = useState<GiphyGif[]>([]);
  const [giphyGifs, setGiphyGifs] = useState<GiphyGif[]>([]);
  const [searchResults, setSearchResults] = useState<GiphyGif[]>([]);
  const [giphyLoading, setGiphyLoading] = useState(false);
  const [giphyError, setGiphyError] = useState(false);
  const [searching, setSearching] = useState(false);
  const [weatherOpen, setWeatherOpen] = useState(false);
  const searchInput = useRef<TextInput>(null);

  const tileSize = Math.floor((screenWidth - 20 - 18) / 4);
  const term = query.trim().toLowerCase();
  const configured = isGiphyConfigured();
  const clock = formatClock(now);
  const date = formatDate(now);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!configured) return;
    let alive = true;
    setGiphyLoading(true);
    void trendingStickers(24)
      .then((list) => {
        if (!alive) return;
        rememberGiphy(list);
        setGiphyStickers(list);
      })
      .catch(() => {
        if (alive) setGiphyError(true);
      })
      .finally(() => {
        if (alive) setGiphyLoading(false);
      });
    return () => { alive = false; };
  }, [configured]);

  useEffect(() => {
    if (!configured || !gifMode || giphyGifs.length > 0) return;
    let alive = true;
    setGiphyLoading(true);
    void trending(24)
      .then((list) => {
        if (!alive) return;
        rememberGiphy(list);
        setGiphyGifs(list);
      })
      .catch(() => {
        if (alive) setGiphyError(true);
      })
      .finally(() => {
        if (alive) setGiphyLoading(false);
      });
    return () => { alive = false; };
  }, [configured, gifMode, giphyGifs.length]);

  useEffect(() => {
    setSearchResults([]);
    if (!term || (!gifMode && topTab !== 'stickers')) {
      setSearching(false);
      return;
    }
    if (!configured) return;
    let alive = true;
    setSearching(true);
    const timer = setTimeout(() => {
      void searchGifs(term, !gifMode)
        .then((list) => {
          if (!alive) return;
          rememberGiphy(list);
          setSearchResults(list);
        })
        .catch(() => {
          if (alive) setSearchResults([]);
        })
        .finally(() => {
          if (alive) setSearching(false);
        });
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [configured, gifMode, term, topTab]);

  const focusSearch = useCallback(() => {
    setSearchOpen(true);
    setTimeout(() => searchInput.current?.focus(), 80);
  }, []);

  const glyphEntry = useCallback((item: GlyphItem): GridEntry => ({
    kind: 'glyph',
    glyph: item.glyph,
    label: item.label,
    favoriteKey: item.glyph,
  }), []);

  const gifEntry = useCallback((gif: GiphyGif, isGif: boolean): GridEntry => ({
    kind: 'giphy',
    gif,
    isGif,
  }), []);

  const entries = useMemo<GridEntry[]>(() => {
    if (weatherOpen && !gifMode) {
      const matches = WEATHER_OPTIONS.filter((item) => matchesQuery(item.label, item.keywords, term));
      return [
        ...(term ? [] : [{ kind: 'weatherBack' } as const]),
        ...matches.map((item) => ({ kind: 'weatherOption' as const, id: item.id, glyph: item.glyph, label: item.label })),
      ];
    }
    if (topTab === 'art' && !gifMode) {
      return ART_ITEMS
        .filter((item) => matchesQuery(item.label, item.keywords, term))
        .map((item) => ({ kind: 'art' as const, id: item.id, label: item.label, source: item.source }));
    }
    if (topTab === 'favorites' && !gifMode) {
      const list: GridEntry[] = [];
      favorites.forEach((key) => {
        if (key.startsWith('giphy:')) {
          const gif = GIPHY_CACHE.get(key.slice('giphy:'.length));
          if (gif) list.push(gifEntry(gif, false));
          return;
        }
        const local = GLYPH_BY_KEY.get(key);
        if (local) list.push(glyphEntry(local));
      });
      return list.filter((entry) => {
        if (entry.kind === 'glyph') return matchesQuery(entry.label, [entry.glyph], term);
        if (entry.kind === 'giphy') return matchesQuery(entry.gif.title, [entry.gif.username], term);
        return false;
      });
    }

    if (gifMode) {
      const list = term ? searchResults : giphyGifs;
      return list
        .filter((gif) => matchesQuery(gif.title, [gif.username], term))
        .map((gif) => gifEntry(gif, true));
    }

    if (topTab === 'emoji') {
      return EMOJI_ITEMS
        .filter((item) => matchesQuery(item.label, item.keywords, term))
        .map(glyphEntry);
    }
    if (topTab === 'seasonal') {
      return SEASONAL_ITEMS
        .filter((item) => matchesQuery(item.label, item.keywords, term))
        .map(glyphEntry);
    }
    if (topTab === 'sparkle') {
      return SPARKLE_ITEMS
        .filter((item) => matchesQuery(item.label, item.keywords, term))
        .map(glyphEntry);
    }

    const localMatches = STICKER_ITEMS.filter((item) => matchesQuery(item.label, item.keywords, term));
    const giphyMatches = (term ? searchResults : giphyStickers)
      .filter((gif) => matchesQuery(gif.title, [gif.username], term));
    if (term) {
      return [...giphyMatches.map((gif) => gifEntry(gif, false)), ...localMatches.map(glyphEntry)];
    }

    const list: GridEntry[] = [
      { kind: 'upload' },
      { kind: 'time', hours: clock.hours, minutes: clock.minutes },
      { kind: 'date', month: date.month, day: date.day },
      { kind: 'weather' },
    ];
    const normal = localMatches[0];
    if (normal) list.push(glyphEntry(normal));
    list.push(...giphyMatches.map((gif) => gifEntry(gif, false)));
    list.push(...localMatches.slice(normal ? 1 : 0).map(glyphEntry));
    return list;
  }, [clock.hours, clock.minutes, date.day, date.month, favorites, gifEntry, gifMode, giphyGifs, giphyStickers, glyphEntry, searchResults, term, topTab, weatherOpen]);

  const pickUpload = useCallback(async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (result.canceled || !result.assets?.[0]?.uri) return;
    onPick(result.assets[0].uri, 'Upload');
  }, [onPick]);

  const pickArt = useCallback(async (source: number, label: string) => {
    try {
      const asset = Asset.fromModule(source);
      await asset.downloadAsync();
      const uri = asset.localUri ?? asset.uri;
      const resolved = Platform.OS === 'web' && typeof window !== 'undefined' && !/^(https?:|data:)/.test(uri)
        ? `${window.location.origin}${uri.startsWith('/') ? '' : '/'}${uri}` : uri;
      onPick(resolved, label, true);
    } catch {
      // If the art cannot load, leave the picker open so another sticker can be chosen.
    }
  }, [onPick]);

  const selectTopTab = useCallback((next: TopTab) => {
    setGifMode(false);
    setWeatherOpen(false);
    setTopTab(next);
  }, []);

  const toggleSearch = useCallback(() => {
    if (searchOpen) {
      setSearchOpen(false);
      setQuery('');
      return;
    }
    focusSearch();
  }, [focusSearch, searchOpen]);

  const emptyMessage = topTab === 'favorites' && !gifMode
    ? 'Long-press a sticker to add it here.'
    : gifMode && (giphyError || !configured)
      ? 'GIFs are not available right now.'
      : term ? 'No stickers found.' : 'No stickers yet.';

  const showGifSpinner = gifMode && giphyLoading && entries.length === 0;

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close stickers"
        onPress={onClose}
        style={[styles.closeStrip, { height: stripHeight }]}
      />
      <View style={[styles.sheet, { paddingBottom: bottomPadding }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.iconRowScroll} contentContainerStyle={styles.iconRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={searchOpen ? 'Close sticker search' : 'Search stickers'}
            accessibilityState={{ selected: searchOpen }}
            onPress={toggleSearch}
            style={styles.iconButton}>
            <Ionicons name="search" size={26} color="#FFFFFF" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Favorite stickers"
            accessibilityState={{ selected: topTab === 'favorites' && !gifMode }}
            onPress={() => selectTopTab(topTab === 'favorites' ? 'stickers' : 'favorites')}
            style={[styles.iconButton, topTab === 'favorites' && !gifMode && styles.iconButtonSelected]}>
            <Ionicons name={topTab === 'favorites' && !gifMode ? 'star' : 'star-outline'} size={26} color="#FFFFFF" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Stickers"
            accessibilityState={{ selected: topTab === 'stickers' && !gifMode }}
            onPress={() => selectTopTab('stickers')}
            style={[styles.iconButton, topTab === 'stickers' && !gifMode && styles.iconButtonSelected]}>
            <MaterialCommunityIcons name="sticker-emoji" size={27} color="#FFFFFF" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Art stickers"
            accessibilityState={{ selected: topTab === 'art' && !gifMode }}
            onPress={() => selectTopTab('art')}
            style={[styles.iconButton, topTab === 'art' && !gifMode && styles.iconButtonSelected]}>
            <Ionicons name="color-palette" size={25} color="#FFFFFF" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Emoji stickers"
            accessibilityState={{ selected: topTab === 'emoji' && !gifMode }}
            onPress={() => selectTopTab('emoji')}
            style={[styles.iconButton, topTab === 'emoji' && !gifMode && styles.iconButtonSelected]}>
            <Text style={styles.topEmoji}>😍</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Seasonal stickers"
            accessibilityState={{ selected: topTab === 'seasonal' && !gifMode }}
            onPress={() => selectTopTab('seasonal')}
            style={[styles.iconButton, topTab === 'seasonal' && !gifMode && styles.iconButtonSelected]}>
            <Text style={styles.topEmoji}>🍂</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sparkle stickers"
            accessibilityState={{ selected: topTab === 'sparkle' && !gifMode }}
            onPress={() => selectTopTab('sparkle')}
            style={[styles.iconButton, topTab === 'sparkle' && !gifMode && styles.iconButtonSelected]}>
            <Ionicons name="sparkles" size={25} color="#FFFFFF" />
          </Pressable>
        </ScrollView>

        <View style={styles.pillRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="GIF stickers"
            accessibilityState={{ selected: gifMode }}
            onPress={() => setGifMode((value) => !value)}
            style={[styles.modePill, gifMode && styles.modePillActive]}>
            <MaterialCommunityIcons name="file-gif-box" size={23} color="#FFFFFF" />
            <Text style={styles.modePillLabel}>GIF</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Search stickers with Magnifier"
            accessibilityState={{ selected: searchOpen }}
            onPress={focusSearch}
            style={[styles.modePill, searchOpen && styles.modePillActive]}>
            <MaterialCommunityIcons name="image-search" size={22} color="#FFFFFF" />
            <Text style={styles.modePillLabel}>Magnifier</Text>
          </Pressable>
        </View>

        {searchOpen ? (
          <View style={styles.searchRow}>
            <Ionicons name="search" size={18} color="#9A9A9E" />
            <TextInput
              ref={searchInput}
              accessibilityLabel="Search stickers"
              value={query}
              onChangeText={setQuery}
              placeholder={gifMode ? 'Search GIFs' : 'Search stickers'}
              placeholderTextColor="#8E8E93"
              returnKeyType="search"
              autoCorrect={false}
              style={styles.searchInput}
            />
            {searching ? <ActivityIndicator size="small" color="#9A9A9E" /> : null}
            {query ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear sticker search" onPress={() => setQuery('')}>
                <Ionicons name="close-circle" size={19} color="#9A9A9E" />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <ScrollView
          style={styles.gridScroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.grid}>
          {entries.map((entry, index) => {
            if (entry.kind === 'upload') {
              return (
                <Pressable
                  key="action:upload"
                  accessibilityRole="button"
                  accessibilityLabel="Upload a sticker"
                  onPress={() => void pickUpload()}
                  style={[styles.tile, { width: tileSize, height: tileSize }]}>
                  <View style={styles.uploadIcon}>
                    <Ionicons name="cloud-upload-outline" size={30} color="#111111" />
                  </View>
                  <Text style={styles.actionLabel}>Upload</Text>
                </Pressable>
              );
            }
            if (entry.kind === 'time') {
              return (
                <Pressable
                  key="action:time"
                  accessibilityRole="button"
                  accessibilityLabel={`Add time sticker ${entry.hours}:${entry.minutes}`}
                  onPress={() => onPick(timeLabel(new Date()), 'Time')}
                  style={[styles.tile, { width: tileSize, height: tileSize }]}>
                  <View style={styles.clockTile}>
                    <View style={styles.clockBox}><Text style={styles.clockText}>{entry.hours}</Text></View>
                    <View style={styles.clockBox}><Text style={styles.clockText}>{entry.minutes}</Text></View>
                  </View>
                </Pressable>
              );
            }
            if (entry.kind === 'date') {
              return (
                <Pressable
                  key="action:date"
                  accessibilityRole="button"
                  accessibilityLabel={`Add date sticker ${entry.month} ${entry.day}`}
                  onPress={() => onPick(dateLabel(new Date()), 'Date')}
                  style={[styles.tile, { width: tileSize, height: tileSize }]}>
                  <View style={styles.dateCard}>
                    <Text style={styles.dateMonth}>{entry.month}</Text>
                    <Text style={styles.dateDay}>{entry.day}</Text>
                  </View>
                </Pressable>
              );
            }
            if (entry.kind === 'weather') {
              return (
                <Pressable
                  key="action:weather"
                  accessibilityRole="button"
                  accessibilityLabel="Add weather sticker"
                  onPress={() => { setWeatherOpen(true); setQuery(''); }}
                  style={[styles.tile, { width: tileSize, height: tileSize }]}>
                  <View style={styles.weatherTile}><Text style={styles.weatherTileIcon}>☀️</Text><Text style={styles.weatherTileLabel}>Weather</Text></View>
                </Pressable>
              );
            }
            if (entry.kind === 'weatherBack') {
              return (
                <Pressable
                  key="action:weather-back"
                  accessibilityRole="button"
                  accessibilityLabel="Back to stickers"
                  onPress={() => { setWeatherOpen(false); setQuery(''); }}
                  style={[styles.tile, { width: tileSize, height: tileSize }]}>
                  <View style={styles.weatherBack}><Ionicons name="arrow-back" size={24} color="#FFFFFF" /><Text style={styles.actionLabel}>Back</Text></View>
                </Pressable>
              );
            }
            if (entry.kind === 'weatherOption') {
              const [condition, temperature] = entry.label.split(' · ');
              return (
                <Pressable
                  key={`weather:${entry.id}:${index}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${entry.label} weather sticker`}
                  onPress={() => onPick(entry.glyph, entry.label, false, 'Weather')}
                  style={[styles.tile, { width: tileSize, height: tileSize }]}>
                  <View style={styles.weatherOption}><Text style={styles.weatherOptionIcon}>{entry.glyph}</Text>
                    <Text style={styles.weatherOptionTemp}>{temperature}</Text>
                    <Text style={styles.weatherOptionCondition}>{condition}</Text></View>
                </Pressable>
              );
            }
            if (entry.kind === 'art') {
              return (
                <Pressable
                  key={`art:${entry.id}:${index}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${entry.label} sticker`}
                  onPress={() => void pickArt(entry.source, entry.label)}
                  style={[styles.tile, { width: tileSize, height: tileSize }]}>
                  <Image source={entry.source} style={{ width: tileSize * 0.82, height: tileSize * 0.82 }} contentFit="contain" />
                </Pressable>
              );
            }
            if (entry.kind === 'glyph') {
              const favorited = favorites.includes(entry.favoriteKey);
              return (
                <Pressable
                  key={`glyph:${entry.favoriteKey}:${index}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${entry.label} sticker`}
                  accessibilityHint="Hold to toggle favorite"
                  accessibilityState={{ selected: favorited }}
                  onPress={() => onPick(entry.glyph, entry.label)}
                  onLongPress={() => onFavorite(entry.favoriteKey)}
                  style={[styles.tile, { width: tileSize, height: tileSize }]}>
                  <Text style={styles.glyph}>{entry.glyph}</Text>
                  {favorited ? <Ionicons name="star" size={14} color="#FCDC58" style={styles.favoriteMark} /> : null}
                </Pressable>
              );
            }
            return (
              <GiphyTile
                key={`giphy:${entry.gif.id}:${index}`}
                gif={entry.gif}
                isGif={entry.isGif}
                size={tileSize}
                favoriteKey={`giphy:${entry.gif.id}`}
                favorited={favorites.includes(`giphy:${entry.gif.id}`)}
                onFavorite={onFavorite}
                onPick={onPick}
              />
            );
          })}
          {showGifSpinner ? (
            <View style={styles.loadingRow}><ActivityIndicator color="#FFFFFF" /></View>
          ) : null}
          {!showGifSpinner && entries.length === 0 ? (
            <Text style={styles.emptyText}>{emptyMessage}</Text>
          ) : null}
        </ScrollView>
      </View>
    </View>
  );
}

function GiphyTile({ gif, isGif, size, favoriteKey, favorited, onFavorite, onPick }: {
  gif: GiphyGif;
  isGif: boolean;
  size: number;
  favoriteKey: string;
  favorited: boolean;
  onFavorite: (item: string) => void;
  onPick: (emoji: string, label: string) => void;
}) {
  const [failed, setFailed] = useState(false);
  const uri = gifPreview(gif);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  if (failed || !uri) return null;
  const title = gif.title || (isGif ? 'GIF' : 'Sticker');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Add ${title} ${isGif ? 'GIF' : 'sticker'}`}
      accessibilityHint="Hold to toggle favorite"
      accessibilityState={{ selected: favorited }}
      onPress={() => onPick(uri, title)}
      onLongPress={() => onFavorite(favoriteKey)}
      style={[styles.tile, styles.gifTile, { width: size, height: size }]}>
      <Image
        source={{ uri }}
        style={styles.gifImage}
        contentFit={isGif ? 'cover' : 'contain'}
        autoplay
        cachePolicy="memory-disk"
        transition={80}
        onError={() => setFailed(true)}
      />
      {favorited ? <Ionicons name="star" size={14} color="#FCDC58" style={styles.favoriteMark} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 70, elevation: 70 },
  closeStrip: { width: '100%' },
  sheet: {
    flex: 1,
    backgroundColor: '#111112',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    overflow: 'hidden',
  },
  iconRowScroll: { flexGrow: 0 },
  iconRow: {
    minHeight: 58,
    flexGrow: 1,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 2,
  },
  iconButton: {
    width: 48,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonSelected: { backgroundColor: '#2C2C2E' },
  topEmoji: { fontSize: 24 },
  pillRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 12,
  },
  modePill: {
    height: 40,
    borderRadius: 20,
    paddingHorizontal: 17,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#232326',
  },
  modePillActive: { backgroundColor: '#362B57' },
  modePillLabel: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  searchRow: {
    marginHorizontal: 12,
    marginBottom: 10,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#232326',
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: { flex: 1, color: '#FFFFFF', fontSize: 15, fontWeight: '600', paddingVertical: 0 },
  gridScroll: { flex: 1 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 10,
    paddingBottom: 24,
    columnGap: 6,
    rowGap: 8,
  },
  tile: { alignItems: 'center', justifyContent: 'center' },
  actionLabel: { color: '#FFFFFF', fontSize: 12, fontWeight: '800', marginTop: 3 },
  uploadIcon: {
    width: 54,
    height: 54,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clockTile: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  clockBox: {
    minWidth: 34,
    height: 44,
    borderRadius: 6,
    paddingHorizontal: 4,
    backgroundColor: '#2C2C2E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clockText: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', letterSpacing: 0.5 },
  dateCard: {
    width: 55,
    height: 58,
    borderRadius: 7,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateMonth: { color: '#E53935', fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  dateDay: { color: '#111111', fontSize: 26, fontWeight: '900', lineHeight: 29 },
  glyph: { fontSize: 48, lineHeight: 58 },
  gifTile: { borderRadius: 8, overflow: 'hidden' },
  gifImage: { width: '100%', height: '100%' },
  favoriteMark: { position: 'absolute', right: 5, top: 5 },
  loadingRow: { width: '100%', paddingVertical: 28, alignItems: 'center' },
  emptyText: { width: '100%', color: '#B8B8BC', fontSize: 14, fontWeight: '600', textAlign: 'center', paddingVertical: 32, paddingHorizontal: 24 },

  weatherTile: { alignItems: 'center', justifyContent: 'center', gap: 3 },
  weatherTileIcon: { fontSize: 30 },
  weatherTileLabel: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  weatherBack: { alignItems: 'center', justifyContent: 'center', gap: 4 },
  weatherOption: { width: '100%', height: '100%', borderRadius: 12, backgroundColor: '#1E2A44', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  weatherOptionIcon: { fontSize: 28, lineHeight: 32 },
  weatherOptionTemp: { color: '#FFFFFF', fontSize: 15, fontWeight: '900', marginTop: 2 },
  weatherOptionCondition: { color: '#C8D4EA', fontSize: 9.5, fontWeight: '700', marginTop: 1, textAlign: 'center' },
});

