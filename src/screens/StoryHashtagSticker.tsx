/**
 * Esogram STORY — HASHTAG STICKER Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ (X)     Hashtag Sticker     (?)  │
 *   ├──────────────────────────────────┤
 *   │  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐    │
 *   │  │        (camera)          │    │  EMPTY user photo placeholder
 *   │  │ USER PHOTO WILL GO HERE  │    │  + PINK #EC4899 hashtag pill
 *   │  │         - EMPTY -        │    │    on top, center
 *   │  │      ( # travel )        │    │
 *   │  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘    │
 *   │ ┌──────────────────────────────┐ │
 *   │ │ [ Search hashtags          ] │ │  #F3F4F6 search bar
 *   │ │ #  #travel                >  │ │  pink # on white, arrow right
 *   │ │ #  #naples                >  │ │
 *   │ │ #  #summer                >  │ │
 *   │ │ [          Done            ] │ │  PINK #EC4899, white text
 *   │ └──────────────────────────────┘ │
 *   └──────────────────────────────────┘
 *
 * No photo is hardcoded: the top box is empty unless the user's own photo URI
 * is passed. Search filters the hashtag list live. Tapping a row updates the
 * sticker preview. Done saves
 * hashtagSticker = { hashtag: '#travel', x: 0.5, y: 0.4, style: 'pink' }
 * to the shared sticker draft and returns to the Story Editor. X cancels.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addStoryStickerDraft } from '../navigation/storyStickerDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#111111';
const MUTED = '#6B7280';
const PINK = '#EC4899';
const PLACEHOLDER_BG = '#F3F4F6';
const PLACEHOLDER_BORDER = '#C4C9D0';
const SEARCH_BG = '#F3F4F6';
const LINE = '#E5E7EB';

const HASHTAGS = [
  '#travel',
  '#naples',
  '#summer',
  '#travelgram',
  '#food',
  '#music',
  '#art',
  '#fashion',
  '#fitness',
  '#photography',
  '#nature',
  '#love',
];

function uid() {
  return `tag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function StoryHashtagSticker() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string }>();
  const userSelectedPhoto = typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;

  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('#travel');

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase().replace(/^#/, '');
    if (!term) return HASHTAGS;
    return HASHTAGS.filter((tag) => tag.slice(1).toLowerCase().includes(term));
  }, [query]);

  const onClose = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/story/stickers' as never);
  };

  const onDone = () => {
    addStoryStickerDraft({
      id: uid(),
      type: 'hashtag',
      emoji: '#',
      label: selected,
      x: 0.5,
      y: 0.4,
      scale: 1,
      style: 'pink',
    });
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: X, Hashtag Sticker, help */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.roundBtn}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close without adding hashtag">
          <Ionicons name="close" size={26} color={BLACK} />
        </Pressable>
        <Text style={styles.topTitle}>Hashtag Sticker</Text>
        <View style={styles.roundBtn}>
          <Ionicons name="help-circle-outline" size={26} color={BLACK} />
        </View>
      </View>

      {/* Top: empty user photo placeholder + pink hashtag sticker */}
      <View style={styles.photoArea}>
        <View style={styles.photoBox}>
          {userSelectedPhoto ? (
            <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <Ionicons name="camera-outline" size={64} color="#AEB4BD" />
              <Text style={styles.emptyPhotoText}>{'USER PHOTO\nWILL GO HERE - EMPTY'}</Text>
            </View>
          )}

          {/* Pink hashtag pill on top, center */}
          <View style={styles.stickerWrap} pointerEvents="none">
            <View style={styles.stickerPill}>
              <Text style={styles.stickerHash}>#</Text>
              <Text style={styles.stickerText} numberOfLines={1}>
                {selected.slice(1)}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Bottom sheet: search, hashtag list, Done */}
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.handle} />
        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color={MUTED} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search hashtags"
            placeholderTextColor={MUTED}
            style={styles.searchInput}
            autoCorrect={false}
            autoCapitalize="none"
            accessibilityLabel="Search hashtags"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={MUTED} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView style={styles.list} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {filtered.map((tag) => {
            const active = selected === tag;
            return (
              <Pressable
                key={tag}
                style={[styles.row, active ? styles.rowActive : null]}
                onPress={() => setSelected(tag)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Hashtag ${tag}`}>
                <Text style={styles.rowHash}>#</Text>
                <Text style={styles.rowText}>{tag}</Text>
                <Ionicons name="chevron-forward" size={22} color="#9CA3AF" />
              </Pressable>
            );
          })}
          {filtered.length === 0 ? (
            <Text style={styles.emptyText}>No hashtags match your search.</Text>
          ) : null}
        </ScrollView>

        <Pressable
          style={styles.doneButton}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done, add hashtag sticker">
          <Text style={styles.doneButtonText}>Done</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
  roundBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: WHITE,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: { color: BLACK, fontSize: 19, fontFamily: fonts2026.sansBold },
  photoArea: { paddingHorizontal: 28, paddingTop: 4, paddingBottom: 14 },
  photoBox: {
    height: 300,
    borderRadius: 20,
    backgroundColor: PLACEHOLDER_BG,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: PLACEHOLDER_BORDER,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userPhoto: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  emptyPhoto: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 20,
    marginTop: -40,
  },
  emptyPhotoText: {
    color: '#9CA3AF',
    fontSize: 16,
    lineHeight: 21,
    textAlign: 'center',
    letterSpacing: 0.3,
    fontFamily: fonts2026.sansMedium,
  },
  stickerWrap: {
    position: 'absolute',
    bottom: 40,
    alignItems: 'center',
    maxWidth: '86%',
  },
  stickerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PINK,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 16,
    transform: [{ rotate: '-4deg' }],
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  stickerHash: {
    color: WHITE,
    fontSize: 28,
    fontFamily: fonts2026.sansBold,
  },
  stickerText: {
    color: WHITE,
    fontSize: 28,
    fontFamily: fonts2026.sansBold,
    flexShrink: 1,
  },
  sheet: {
    flex: 1,
    backgroundColor: WHITE,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#D1D5DB',
    marginBottom: 10,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    borderRadius: 12,
    backgroundColor: SEARCH_BG,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  searchInput: {
    flex: 1,
    color: BLACK,
    fontSize: 16,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  list: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 58,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
    paddingHorizontal: 4,
  },
  rowActive: { backgroundColor: '#FDF0F7' },
  rowHash: {
    color: PINK,
    fontSize: 24,
    fontFamily: fonts2026.sansBold,
    width: 22,
    textAlign: 'center',
  },
  rowText: { flex: 1, color: BLACK, fontSize: 18, fontFamily: fonts2026.sans },
  emptyText: { color: MUTED, fontSize: 14, textAlign: 'center', paddingVertical: 24, fontFamily: fonts2026.sans },
  doneButton: {
    height: 52,
    borderRadius: 12,
    backgroundColor: PINK,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  doneButtonText: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sansBold },
});
