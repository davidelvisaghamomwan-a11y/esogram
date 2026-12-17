/**
 * Esogram STORY — LOCATION STICKER Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ X        New story          ✓    │
 *   ├──────────────────────────────────┤
 *   │  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐    │
 *   │  │   ( 📍 Naples Italy )    │    │  EMPTY user photo placeholder
 *   │  │        (camera)          │    │  + BLUE #2196F3 location sticker
 *   │  │ USER PHOTO WILL GO HERE  │    │    on top, center
 *   │  │         - EMPTY -        │    │
 *   │  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘    │
 *   │ ┌──────────────────────────────┐ │
 *   │ │ [ Search for a location    ] │ │  #F3F4F6 search bar
 *   │ │ 📍 Naples Italy           >  │ │  blue pin on white, arrow right
 *   │ │ 📍 Rome Italy             >  │ │
 *   │ │ 📍 Milan Italy            >  │ │
 *   │ │ [          Done            ] │ │  BLUE #2196F3, white text
 *   │ └──────────────────────────────┘ │
 *   └──────────────────────────────────┘
 *
 * No photo is hardcoded: the top box is empty unless the user's own photo URI
 * is passed. Search filters the list live. Tapping a row updates the sticker
 * preview. Done saves
 * locationSticker = { name, lat, lng, x: 0.5, y: 0.3, style: 'blue' }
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
const BLUE = '#2196F3';
const PLACEHOLDER_BG = '#F3F4F6';
const PLACEHOLDER_BORDER = '#C4C9D0';
const SEARCH_BG = '#F3F4F6';
const LINE = '#E5E7EB';

type Place = { name: string; lat: number; lng: number };

const PLACES: Place[] = [
  { name: 'Naples Italy', lat: 40.8518, lng: 14.2681 },
  { name: 'Rome Italy', lat: 41.9028, lng: 12.4964 },
  { name: 'Milan Italy', lat: 45.4642, lng: 9.19 },
  { name: 'Napoli Italy', lat: 40.8518, lng: 14.2681 },
  { name: 'Venice Italy', lat: 45.4408, lng: 12.3155 },
  { name: 'Florence Italy', lat: 43.7696, lng: 11.2558 },
  { name: 'Turin Italy', lat: 45.0703, lng: 7.6869 },
  { name: 'Palermo Italy', lat: 38.1157, lng: 13.3615 },
  { name: 'Bologna Italy', lat: 44.4949, lng: 11.3426 },
  { name: 'Verona Italy', lat: 45.4384, lng: 10.9916 },
  { name: 'Genoa Italy', lat: 44.4056, lng: 8.9463 },
];

function uid() {
  return `loc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function StoryLocationSticker() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string }>();
  const userSelectedPhoto = typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;

  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Place>(PLACES[0]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return PLACES;
    return PLACES.filter((place) => place.name.toLowerCase().includes(term));
  }, [query]);

  const onClose = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/story/stickers' as never);
  };

  const onDone = () => {
    addStoryStickerDraft({
      id: uid(),
      type: 'location',
      emoji: '📍',
      label: selected.name,
      x: 0.5,
      y: 0.3,
      scale: 1,
      lat: selected.lat,
      lng: selected.lng,
      style: 'blue',
    });
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: X, New story, check */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.topBtn}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close without adding location">
          <Ionicons name="close" size={28} color={BLACK} />
        </Pressable>
        <Text style={styles.topTitle}>New story</Text>
        <Pressable
          style={styles.topBtn}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Confirm location">
          <Ionicons name="checkmark" size={28} color={BLACK} />
        </Pressable>
      </View>

      {/* Top: empty user photo placeholder + blue location sticker */}
      <View style={styles.photoArea}>
        <View style={styles.photoBox}>
          {userSelectedPhoto ? (
            <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <Ionicons name="camera-outline" size={64} color="#AEB4BD" />
              <Text style={styles.emptyPhotoText}>{'USER PHOTO WILL GO HERE\n- EMPTY -'}</Text>
            </View>
          )}

          {/* Blue location sticker on top, center */}
          <View style={styles.stickerWrap} pointerEvents="none">
            <View style={styles.stickerPill}>
              <Ionicons name="location" size={34} color={WHITE} />
              <Text style={styles.stickerText} numberOfLines={1}>
                {selected.name}
              </Text>
            </View>
            <View style={styles.stickerTail} />
          </View>
        </View>
      </View>

      {/* Bottom sheet: search, list, Done */}
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color={MUTED} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search for a location"
            placeholderTextColor={MUTED}
            style={styles.searchInput}
            autoCorrect={false}
            accessibilityLabel="Search for a location"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={MUTED} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView style={styles.list} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {filtered.map((place) => {
            const active = selected.name === place.name;
            return (
              <Pressable
                key={place.name}
                style={[styles.row, active ? styles.rowActive : null]}
                onPress={() => setSelected(place)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${place.name}${active ? ', selected' : ''}`}>
                <Ionicons name="location" size={24} color={BLUE} />
                <Text style={styles.rowText}>{place.name}</Text>
                <Ionicons name="chevron-forward" size={22} color="#9CA3AF" />
              </Pressable>
            );
          })}
          {filtered.length === 0 ? <Text style={styles.emptyText}>No locations match your search.</Text> : null}
        </ScrollView>

        <Pressable
          style={styles.doneButton}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done, add location sticker">
          <Text style={styles.doneButtonText}>Done</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  topBar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
  },
  topBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  topTitle: { color: BLACK, fontSize: 18, fontFamily: fonts2026.sansBold },
  photoArea: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 14 },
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
    gap: 12,
    paddingHorizontal: 20,
    marginTop: 40,
  },
  emptyPhotoText: {
    color: '#9CA3AF',
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    letterSpacing: 0.3,
    fontFamily: fonts2026.sansMedium,
  },
  stickerWrap: {
    position: 'absolute',
    top: 56,
    alignItems: 'center',
    maxWidth: '86%',
  },
  stickerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: BLUE,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 18,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  stickerText: {
    color: WHITE,
    fontSize: 28,
    fontFamily: fonts2026.sansBold,
    flexShrink: 1,
  },
  stickerTail: {
    width: 18,
    height: 18,
    backgroundColor: BLUE,
    transform: [{ rotate: '45deg' }],
    marginTop: -10,
    borderRadius: 3,
  },
  sheet: {
    flex: 1,
    backgroundColor: WHITE,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 14,
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 10,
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
  rowActive: { backgroundColor: '#F0F7FF' },
  rowText: { flex: 1, color: BLACK, fontSize: 18, fontFamily: fonts2026.sans },
  emptyText: { color: MUTED, fontSize: 14, textAlign: 'center', paddingVertical: 24, fontFamily: fonts2026.sans },
  doneButton: {
    height: 52,
    borderRadius: 12,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  doneButtonText: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sansBold },
});
