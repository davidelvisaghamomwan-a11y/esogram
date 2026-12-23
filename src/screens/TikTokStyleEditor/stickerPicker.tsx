import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import { MOCK_LOCATIONS } from '@/lib/mockLocations';
import type { StickerKind, StickerMeta } from '@/src/types/create';

/** A special sticker chosen in the shared sheet, with the data the posted video needs. */
export type SpecialStickerPick = {
  kind: StickerKind;
  emoji: string;
  label: string;
  meta?: StickerMeta;
};

const LEGACY_EMOJI = [
  ['😀', 'Smile'], ['🔥', 'Fire'], ['❤️', 'Heart'], ['⭐', 'Star'], ['🎉', 'Celebrate'], ['✨', 'Sparkle'],
  ['💯', 'Hundred'], ['🙌', 'Hands'], ['😂', 'Laugh'], ['🌟', 'Glowing star'], ['😍', 'Heart eyes'],
  ['🎄', 'Christmas tree'], ['⛄', 'Snowman'], ['🎅', 'Santa'], ['🔔', 'Bell'], ['💖', 'Sparkling heart'],
] as const;

const HASHTAG_SUGGESTIONS = [
  'travel', 'food', 'love', 'fashion', 'music', 'art', 'fitness', 'nature',
  'comedy', 'dance', 'christmas', 'summer', 'vlog', 'daily', 'weekend', 'friends',
];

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
  | { kind: 'giphy'; gif: GiphyGif; isGif: boolean };

type SpecialPanel = 'location' | 'mention' | 'hashtag' | 'poll' | null;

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

type TopTab = 'stickers' | 'favorites' | 'emoji' | 'seasonal' | 'sparkle';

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

function matchesQuery(label: string, keywords: string[], query: string) {
  if (!query) return true;
  return `${label} ${keywords.join(' ')}`.toLowerCase().includes(query);
}

type PillProps = {
  label: string;
  icon: string;
  iconColor: string;
  iconType?: 'ion' | 'mci' | 'emoji';
  selected?: boolean;
  onPress: () => void;
};

function SpecialPill({ label, icon, iconColor, iconType = 'ion', selected, onPress }: PillProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} sticker`}
      accessibilityState={{ selected: Boolean(selected) }}
      onPress={onPress}
      style={[styles.modePill, selected && styles.modePillActive]}>
      {iconType === 'emoji' ? (
        <Text style={styles.pillEmoji}>{icon}</Text>
      ) : iconType === 'mci' ? (
        <MaterialCommunityIcons name={icon as never} size={22} color={iconColor} />
      ) : (
        <Ionicons name={icon as never} size={21} color={iconColor} />
      )}
      <Text style={styles.modePillLabel}>{label}</Text>
    </Pressable>
  );
}

export function EditorStickerPicker({
  favorites,
  onFavorite,
  onPick,
  onPickSpecial,
  onClose,
  mentionUsers = [],
}: {
  favorites: readonly string[];
  onFavorite: (item: string) => void;
  onPick: (emoji: string, label: string) => void;
  /** Shared handler for Location, Mention, Hashtag, Poll and live time stickers. */
  onPickSpecial?: (pick: SpecialStickerPick) => void;
  onClose: () => void;
  /** Account handles offered in the mention search. */
  mentionUsers?: readonly string[];
}) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const [topTab, setTopTab] = useState<TopTab>('stickers');
  const [gifMode, setGifMode] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [special, setSpecial] = useState<SpecialPanel>(null);
  const [specialQuery, setSpecialQuery] = useState('');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionA, setPollOptionA] = useState('');
  const [pollOptionB, setPollOptionB] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [giphyStickers, setGiphyStickers] = useState<GiphyGif[]>([]);
  const [giphyGifs, setGiphyGifs] = useState<GiphyGif[]>([]);
  const [searchResults, setSearchResults] = useState<GiphyGif[]>([]);
  const [giphyLoading, setGiphyLoading] = useState(false);
  const [giphyError, setGiphyError] = useState(false);
  const [searching, setSearching] = useState(false);
  const searchInput = useRef<TextInput>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stripHeight = Math.max(64, insets.top + 56);
  const tileSize = Math.floor((screenWidth - 24 - 54) / 4);
  const term = query.trim().toLowerCase();
  const configured = isGiphyConfigured();
  const clock = formatClock(now);
  const date = formatDate(now);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => () => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
  }, []);

  const showUnavailable = useCallback((name: string) => {
    setNotice(`${name} is not available in the photo editor yet.`);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 2200);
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
    setSpecial(null);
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
    ];
    const normal = localMatches[0];
    if (normal) list.push(glyphEntry(normal));
    list.push(...giphyMatches.map((gif) => gifEntry(gif, false)));
    list.push(...localMatches.slice(normal ? 1 : 0).map(glyphEntry));
    return list;
  }, [clock.hours, clock.minutes, date.day, date.month, favorites, gifEntry, gifMode, giphyGifs, giphyStickers, glyphEntry, searchResults, term, topTab]);

  const pickUpload = useCallback(async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (result.canceled || !result.assets?.[0]?.uri) return;
    onPick(result.assets[0].uri, 'Upload');
  }, [onPick]);

  const selectTopTab = useCallback((next: TopTab) => {
    setGifMode(false);
    setSearchOpen(false);
    setSpecial(null);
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

  const openSpecial = useCallback((panel: Exclude<SpecialPanel, null>) => {
    setSpecial(panel);
    setSpecialQuery('');
    setSearchOpen(false);
    setQuery('');
    setGifMode(false);
    setNotice(null);
  }, []);

  const finishSpecial = useCallback((pick: SpecialStickerPick) => {
    setSpecial(null);
    setSpecialQuery('');
    if (onPickSpecial) onPickSpecial(pick);
    else onPick(pick.emoji, pick.label);
  }, [onPick, onPickSpecial]);

  const closeSpecial = useCallback(() => {
    setSpecial(null);
    setSpecialQuery('');
  }, []);

  const specialTerm = specialQuery.trim().replace(/^[@#]/, '').toLowerCase();
  const locationMatches = useMemo(
    () => MOCK_LOCATIONS.filter((item) => !specialTerm || `${item.name} ${item.city} ${item.country} ${item.address}`.toLowerCase().includes(specialTerm)),
    [specialTerm]
  );
  const mentionMatches = useMemo(
    () => mentionUsers.filter((name) => !specialTerm || name.toLowerCase().includes(specialTerm)),
    [mentionUsers, specialTerm]
  );
  const hashtagMatches = useMemo(
    () => HASHTAG_SUGGESTIONS.filter((tag) => !specialTerm || tag.includes(specialTerm)),
    [specialTerm]
  );

  const emptyMessage = topTab === 'favorites' && !gifMode
    ? 'Long-press a sticker to add it here.'
    : gifMode && (giphyError || !configured)
      ? 'GIFs are not available right now.'
      : term ? 'No stickers found.' : 'No stickers yet.';

  const showGifSpinner = gifMode && giphyLoading && entries.length === 0;
  const canAddPoll = pollQuestion.trim().length > 0 && pollOptionA.trim().length > 0 && pollOptionB.trim().length > 0;

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close stickers"
        onPress={onClose}
        style={[styles.closeStrip, { height: stripHeight }]}
      />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 8 }]}>
        <View style={styles.dragHandle} />
        <View style={styles.iconRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={searchOpen ? 'Close sticker search' : 'Search stickers'}
            accessibilityState={{ selected: searchOpen }}
            onPress={toggleSearch}
            style={styles.iconButton}>
            <Ionicons name="search" size={28} color="#FFFFFF" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Favorite stickers"
            accessibilityState={{ selected: topTab === 'favorites' && !gifMode }}
            onPress={() => selectTopTab(topTab === 'favorites' ? 'stickers' : 'favorites')}
            style={[styles.iconButton, topTab === 'favorites' && !gifMode && styles.iconButtonSelected]}>
            <Ionicons name={topTab === 'favorites' && !gifMode ? 'star' : 'star-outline'} size={28} color="#FFFFFF" />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Stickers"
            accessibilityState={{ selected: topTab === 'stickers' && !gifMode }}
            onPress={() => selectTopTab('stickers')}
            style={[styles.iconButton, styles.stickerIconButton, topTab === 'stickers' && !gifMode && styles.iconButtonSelected]}>
            <MaterialCommunityIcons name="sticker-emoji" size={29} color="#FFFFFF" />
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
            <Text style={styles.topEmoji}>🎅</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sparkle stickers"
            accessibilityState={{ selected: topTab === 'sparkle' && !gifMode }}
            onPress={() => selectTopTab('sparkle')}
            style={[styles.iconButton, topTab === 'sparkle' && !gifMode && styles.iconButtonSelected]}>
            <Ionicons name="sparkles" size={28} color="#FFFFFF" />
          </Pressable>
        </View>

        <View style={styles.pillRow}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRowContent}>
            <SpecialPill label="Location" icon="location" iconColor="#2FE1D1" onPress={() => openSpecial('location')} />
            <SpecialPill label="Emoji" icon="😍" iconColor="#FFD54A" iconType="emoji" onPress={() => selectTopTab('emoji')} />
            <SpecialPill label="Emoji slider" icon="😍" iconColor="#FF7B96" iconType="emoji" onPress={() => showUnavailable('Emoji slider')} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="GIF sticker"
              accessibilityState={{ selected: gifMode }}
              onPress={() => { setSpecial(null); setGifMode((value) => !value); }}
              style={[styles.modePill, gifMode && styles.modePillActive]}>
              <MaterialCommunityIcons name="file-gif-box" size={22} color="#FFE066" />
              <Text style={styles.modePillLabel}>GIF</Text>
            </Pressable>
          </ScrollView>
        </View>
        <View style={styles.pillRow}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRowContent}>
            <SpecialPill label="LIVE time" icon="radio-button-on" iconColor="#FF3B5C" onPress={() => finishSpecial({ kind: 'Timer', emoji: '🔴', label: `LIVE ${timeLabel(new Date())}`, meta: { liveTime: true } })} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Magnifier sticker"
              accessibilityState={{ selected: searchOpen }}
              onPress={focusSearch}
              style={[styles.modePill, searchOpen && styles.modePillActive]}>
              <Ionicons name="search-circle" size={22} color="#55A8FF" />
              <Text style={styles.modePillLabel}>Magnifier</Text>
            </Pressable>
            <SpecialPill label="Mention" icon="at" iconColor="#C784FF" onPress={() => openSpecial('mention')} />
          </ScrollView>
        </View>
        <View style={styles.pillRow}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRowContent}>
            <SpecialPill label="Hashtag" icon="pound" iconColor="#FF9A5C" iconType="mci" onPress={() => openSpecial('hashtag')} />
            <SpecialPill label="Poll" icon="stats-chart" iconColor="#FFE066" onPress={() => openSpecial('poll')} />
            <SpecialPill label="Donation" icon="earth" iconColor="#55A8FF" onPress={() => showUnavailable('Donation')} />
          </ScrollView>
        </View>
        {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}

        {searchOpen && !special ? (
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

        {special ? (
          <ScrollView
            style={styles.gridScroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.specialContent}>
            <View style={styles.specialHeader}>
              <Pressable accessibilityRole="button" accessibilityLabel="Back to stickers" onPress={closeSpecial} style={styles.specialBack}>
                <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
              </Pressable>
              <Text style={styles.specialTitle}>
                {special === 'location' ? 'Location' : special === 'mention' ? 'Mention' : special === 'hashtag' ? 'Hashtag' : 'Poll'}
              </Text>
            </View>

            {special === 'poll' ? (
              <View style={styles.pollForm}>
                <TextInput
                  value={pollQuestion}
                  onChangeText={setPollQuestion}
                  accessibilityLabel="Poll question"
                  placeholder="Ask a question"
                  placeholderTextColor="#8E8E93"
                  style={styles.formInput}
                />
                <TextInput
                  value={pollOptionA}
                  onChangeText={setPollOptionA}
                  accessibilityLabel="Poll option 1"
                  placeholder="Option 1"
                  placeholderTextColor="#8E8E93"
                  style={styles.formInput}
                />
                <TextInput
                  value={pollOptionB}
                  onChangeText={setPollOptionB}
                  accessibilityLabel="Poll option 2"
                  placeholder="Option 2"
                  placeholderTextColor="#8E8E93"
                  style={styles.formInput}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Add poll sticker"
                  disabled={!canAddPoll}
                  onPress={() => {
                    const pick: SpecialStickerPick = {
                      kind: 'Poll',
                      emoji: '📊',
                      label: pollQuestion.trim(),
                      meta: { question: pollQuestion.trim(), options: [pollOptionA.trim(), pollOptionB.trim()] },
                    };
                    setPollQuestion('');
                    setPollOptionA('');
                    setPollOptionB('');
                    finishSpecial(pick);
                  }}
                  style={[styles.addButton, !canAddPoll && styles.addButtonDisabled]}>
                  <Text style={styles.addButtonLabel}>Add poll</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <View style={styles.searchRow}>
                  {special === 'hashtag' ? (
                    <MaterialCommunityIcons name="pound" size={18} color="#9A9A9E" />
                  ) : (
                    <Ionicons name={special === 'mention' ? 'at' : 'search'} size={18} color="#9A9A9E" />
                  )}
                  <TextInput
                    accessibilityLabel={`Search ${special}`}
                    value={specialQuery}
                    onChangeText={setSpecialQuery}
                    placeholder={special === 'location' ? 'Search places' : special === 'mention' ? 'Search people' : 'Search hashtags'}
                    placeholderTextColor="#8E8E93"
                    autoCorrect={false}
                    autoCapitalize="none"
                    style={styles.searchInput}
                  />
                </View>
                {special === 'location' ? (
                  <>
                    {locationMatches.map((place) => (
                      <Pressable
                        key={place.id}
                        accessibilityRole="button"
                        accessibilityLabel={`Add location ${place.name}`}
                        onPress={() => finishSpecial({ kind: 'Location', emoji: '📍', label: place.name, meta: { place: place.name, locationId: place.id } })}
                        style={styles.resultRow}>
                        <View style={styles.resultText}>
                          <Text style={styles.resultLabel}>{place.name}</Text>
                          <Text style={styles.resultSub}>{place.address}</Text>
                        </View>
                        <Ionicons name="add-circle-outline" size={23} color="#FFFFFF" />
                      </Pressable>
                    ))}
                    {specialQuery.trim() && !locationMatches.some((place) => place.name.toLowerCase() === specialTerm) ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Add location ${specialQuery.trim()}`}
                        onPress={() => finishSpecial({ kind: 'Location', emoji: '📍', label: specialQuery.trim(), meta: { place: specialQuery.trim() } })}
                        style={styles.resultRow}>
                        <Text style={styles.resultLabel}>Add “{specialQuery.trim()}”</Text>
                        <Ionicons name="add-circle-outline" size={23} color="#FFFFFF" />
                      </Pressable>
                    ) : null}
                  </>
                ) : null}
                {special === 'mention' ? (
                  <>
                    {mentionMatches.map((name) => (
                      <Pressable
                        key={name}
                        accessibilityRole="button"
                        accessibilityLabel={`Add mention @${name}`}
                        onPress={() => finishSpecial({ kind: 'Mention', emoji: '@', label: `@${name}`, meta: { username: name.replace(/^@/, '') } })}
                        style={styles.resultRow}>
                        <Text style={styles.resultLabel}>@{name}</Text>
                        <Ionicons name="add-circle-outline" size={23} color="#FFFFFF" />
                      </Pressable>
                    ))}
                    {specialQuery.trim() && !mentionMatches.some((name) => name.toLowerCase() === specialTerm) ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Add mention @${specialTerm}`}
                        onPress={() => finishSpecial({ kind: 'Mention', emoji: '@', label: `@${specialTerm}`, meta: { username: specialTerm } })}
                        style={styles.resultRow}>
                        <Text style={styles.resultLabel}>@{specialTerm}</Text>
                        <Ionicons name="add-circle-outline" size={23} color="#FFFFFF" />
                      </Pressable>
                    ) : null}
                    {!mentionMatches.length && !specialQuery.trim() ? <Text style={styles.emptyHint}>Type a username to mention.</Text> : null}
                  </>
                ) : null}
                {special === 'hashtag' ? (
                  <>
                    {hashtagMatches.map((tag) => (
                      <Pressable
                        key={tag}
                        accessibilityRole="button"
                        accessibilityLabel={`Add hashtag #${tag}`}
                        onPress={() => finishSpecial({ kind: 'Hashtag', emoji: '#', label: `#${tag}`, meta: { tag } })}
                        style={styles.resultRow}>
                        <Text style={styles.resultLabel}>#{tag}</Text>
                        <Ionicons name="add-circle-outline" size={23} color="#FFFFFF" />
                      </Pressable>
                    ))}
                    {specialQuery.trim() && !hashtagMatches.some((tag) => tag === specialTerm) ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Add hashtag #${specialTerm}`}
                        onPress={() => finishSpecial({ kind: 'Hashtag', emoji: '#', label: `#${specialTerm}`, meta: { tag: specialTerm } })}
                        style={styles.resultRow}>
                        <Text style={styles.resultLabel}>#{specialTerm}</Text>
                        <Ionicons name="add-circle-outline" size={23} color="#FFFFFF" />
                      </Pressable>
                    ) : null}
                  </>
                ) : null}
              </>
            )}
          </ScrollView>
        ) : (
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
        )}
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
    backgroundColor: '#161616',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    overflow: 'hidden',
  },
  dragHandle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#5A5A5E',
    marginTop: 9,
    marginBottom: 2,
  },
  iconRow: {
    height: 58,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconButton: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickerIconButton: { width: 72, height: 48, borderRadius: 22 },
  iconButtonSelected: { backgroundColor: '#2F2F2F' },
  topEmoji: { fontSize: 26 },
  pillRow: { height: 48, marginBottom: 9 },
  pillRowContent: {
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 8,
  },
  modePill: {
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 17,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#242424',
  },
  modePillActive: { backgroundColor: '#36363A' },
  modePillLabel: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  pillEmoji: { fontSize: 22 },
  notice: {
    color: '#D0D0D4',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    paddingBottom: 6,
    paddingHorizontal: 16,
  },
  searchRow: {
    marginHorizontal: 12,
    marginBottom: 10,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#242426',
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
    paddingHorizontal: 12,
    paddingBottom: 28,
    columnGap: 18,
    rowGap: 18,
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
    minWidth: 32,
    height: 44,
    borderRadius: 6,
    paddingHorizontal: 4,
    backgroundColor: '#2F2F2F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clockText: { color: '#FFFFFF', fontSize: 21, fontWeight: '800', letterSpacing: 0.5 },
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
  specialContent: { paddingHorizontal: 16, paddingBottom: 28, gap: 6 },
  specialHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  specialBack: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#242424' },
  specialTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  resultRow: {
    minHeight: 52,
    borderRadius: 12,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#202022',
  },
  resultText: { flex: 1 },
  resultLabel: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  resultSub: { color: '#9A9A9E', fontSize: 12, fontWeight: '500', marginTop: 2 },
  emptyHint: { color: '#9A9A9E', fontSize: 14, fontWeight: '600', paddingVertical: 18, textAlign: 'center' },
  pollForm: { gap: 10 },
  formInput: {
    height: 48,
    borderRadius: 12,
    backgroundColor: '#242426',
    paddingHorizontal: 14,
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  addButton: {
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FF2856',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  addButtonDisabled: { opacity: 0.45 },
  addButtonLabel: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
});
