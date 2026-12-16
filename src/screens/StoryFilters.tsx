/**
 * Esogram STORY — FILTERS Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ X        Filters            (?)  │
 *   ├──────────────────────────────────┤
 *   │  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐    │
 *   │  │        (camera)          │    │  EMPTY user photo placeholder
 *   │  │ USER PHOTO WILL GO HERE  │    │  + warm filter overlay tint
 *   │  │         - EMPTY -        │    │  on top of the photo
 *   │  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘    │
 *   │ ████████████████████████████████ │
 *   │ █ (Normal)(Clarendon)(Juno✓)  █ │  BLACK #000000 sheet
 *   │ █ (Lark)(Moon)(Valencia)      █ │  circles + white/gray labels
 *   │ █ Intensity              70%  █ │  BLUE #2196F3 left track,
 *   │ █ ─────●──────                █ │  GRAY #333333 right, WHITE dot
 *   │ █ [          Done            ]█ │  BLUE #2196F3, white text
 *   └──────────────────────────────────┘
 *
 * No photo is hardcoded: the top box is empty unless the user's own photo URI
 * is passed. A filter applies on top of the photo as a color overlay. Swipe
 * left or right on the photo to change the filter. Drag the slider to change
 * the intensity (0% = no filter, 100% = full filter). Done saves
 * filter = { name, intensity } to the shared draft and returns to the Editor.
 * X cancels and resets the filter to Normal 0%.
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  Image,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  setStoryFilterDraft,
  type StoryFilterKey,
} from '../navigation/storyFilterDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const MUTED = '#9CA3AF';
const BLUE = '#2196F3';
const TRACK_REST = '#333333';
const PLACEHOLDER_BG = '#F3F4F6';
const PLACEHOLDER_BORDER = '#C4C9D0';

type FilterOption = {
  key: StoryFilterKey;
  label: string;
  /** Circle color from the exact palette. */
  circle: string;
  /** Overlay color applied on top of the photo. */
  tint: string;
  /** Overlay opacity at 100% intensity. */
  maxOpacity: number;
  /** Circle highlight (optional second tone). */
  highlight?: string;
};

const FILTER_OPTIONS: FilterOption[] = [
  { key: 'normal', label: 'Normal', circle: '#9CA3AF', tint: 'transparent', maxOpacity: 0 },
  {
    key: 'clarendon',
    label: 'Clarendon',
    circle: '#2196F3',
    tint: '#2196F3',
    maxOpacity: 0.38,
    highlight: '#1E88E5',
  },
  {
    key: 'juno',
    label: 'Juno',
    circle: '#F97316',
    tint: '#F97316',
    maxOpacity: 0.45,
    highlight: '#FBBF24',
  },
  {
    key: 'lark',
    label: 'Lark',
    circle: '#A7F3D0',
    tint: '#A7F3D0',
    maxOpacity: 0.42,
    highlight: '#6EE7B7',
  },
  {
    key: 'moon',
    label: 'Moon',
    circle: '#000000',
    tint: '#000000',
    maxOpacity: 0.55,
    highlight: '#FFFFFF',
  },
  {
    key: 'valencia',
    label: 'Valencia',
    circle: '#F9A8D4',
    tint: '#F9A8D4',
    maxOpacity: 0.42,
    highlight: '#FBCFE8',
  },
];

function hexToRgba(hex: string, alpha: number): string {
  if (hex === 'transparent') return 'transparent';
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

export default function StoryFilters() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ photoUri?: string }>();
  const userSelectedPhoto = typeof params.photoUri === 'string' && params.photoUri ? params.photoUri : null;

  // Function Step 1: default is Normal 0%.
  const [filterKey, setFilterKey] = useState<StoryFilterKey>('normal');
  const [intensity, setIntensity] = useState(0);

  const current = useMemo(
    () => FILTER_OPTIONS.find((item) => item.key === filterKey) ?? FILTER_OPTIONS[0],
    [filterKey],
  );
  const overlayColor = hexToRgba(current.tint, (current.maxOpacity * intensity) / 100);
  const isNormal = filterKey === 'normal';
  const effectiveIntensity = isNormal ? 0 : intensity;

  /* ---------------- Swipe left/right on the photo ---------------- */
  const touchStartX = useRef<number | null>(null);
  const stepFilter = (direction: 1 | -1) => {
    const index = FILTER_OPTIONS.findIndex((item) => item.key === filterKey);
    const nextIndex = (index + direction + FILTER_OPTIONS.length) % FILTER_OPTIONS.length;
    const next = FILTER_OPTIONS[nextIndex];
    setFilterKey(next.key);
    setIntensity((value) => {
      if (next.key === 'normal') return 0;
      if (value === 0) return next.key === 'juno' ? 70 : 100;
      return value;
    });
  };

  const selectFilter = (option: FilterOption) => {
    setFilterKey(option.key);
    setIntensity((value) => {
      if (option.key === 'normal') return 0;
      if (value === 0) return option.key === 'juno' ? 70 : 100;
      return value;
    });
  };

  /* ---------------- Intensity slider ---------------- */
  const trackWidth = useRef(1);

  const updateFromX = (x: number) => {
    const ratio = Math.max(0, Math.min(1, x / trackWidth.current));
    setIntensity(Math.round(ratio * 100));
  };

  const sliderPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => {
        updateFromX(event.nativeEvent.locationX);
      },
      onPanResponderMove: (event) => {
        updateFromX(event.nativeEvent.locationX);
      },
    }),
  ).current;

  const onClose = () => {
    // Step 6: X = cancel, back to Normal, no filter.
    setStoryFilterDraft({ name: 'normal', intensity: 0 });
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  };

  const onDone = () => {
    setStoryFilterDraft({
      name: filterKey,
      intensity: isNormal ? 0 : intensity,
    });
    if (router.canGoBack()) router.back();
    else router.replace('/story/editor' as never);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: X, Filters, help */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.topBtn}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Cancel filters, back to Normal with no filter">
          <Ionicons name="close" size={28} color={BLACK} />
        </Pressable>
        <Text style={styles.topTitle}>Filters</Text>
        <View style={styles.topBtn}>
          <Ionicons name="help-circle-outline" size={26} color={BLACK} />
        </View>
      </View>

      {/* Top: empty user photo placeholder + filter overlay tint */}
      <View
        style={styles.photoArea}
        onTouchStart={(event) => {
          touchStartX.current = event.nativeEvent.pageX;
        }}
        onTouchEnd={(event) => {
          const start = touchStartX.current;
          touchStartX.current = null;
          if (start === null) return;
          const dx = event.nativeEvent.pageX - start;
          if (Math.abs(dx) > 36) stepFilter(dx < 0 ? 1 : -1);
        }}>
        <View style={styles.photoBox}>
          {userSelectedPhoto ? (
            <Image source={{ uri: userSelectedPhoto }} style={styles.userPhoto} resizeMode="cover" />
          ) : (
            <View style={styles.emptyPhoto} pointerEvents="none">
              <Ionicons name="camera-outline" size={60} color="#AEB4BD" />
              <Text style={styles.emptyPhotoText}>{'USER PHOTO\nWILL GO HERE - EMPTY'}</Text>
            </View>
          )}

          {/* Filter tint over the photo (or over the empty placeholder) */}
          {!isNormal && effectiveIntensity > 0 ? (
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: overlayColor },
                filterKey === 'moon' ? styles.grayscaleOverlay : null,
              ]}
              pointerEvents="none"
            />
          ) : null}
          {/* Moon also adds a light layer for the black-to-white look */}
          {filterKey === 'moon' && effectiveIntensity > 0 ? (
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: hexToRgba('#FFFFFF', (0.18 * effectiveIntensity) / 100) },
              ]}
              pointerEvents="none"
            />
          ) : null}
        </View>
      </View>

      {/* Bottom sheet: BLACK, filter circles, intensity slider, Done */}
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.handle} />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}>
          {FILTER_OPTIONS.map((option) => {
            const selected = option.key === filterKey;
            return (
              <View key={option.key} style={styles.filterCell}>
                <Pressable
                  style={styles.circleWrap}
                  onPress={() => selectFilter(option)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${option.label} filter`}>
                  <View
                    style={[
                      styles.circle,
                      { backgroundColor: option.circle },
                      option.key === 'moon' ? styles.circleMoon : null,
                      selected ? styles.circleSelected : null,
                    ]}>
                    {/* Soft second tone, like the sketch's circle gradients */}
                    {option.highlight ? (
                      <View
                        style={[
                          styles.circleHighlight,
                          {
                            backgroundColor: option.highlight,
                            opacity: option.key === 'moon' ? 0.28 : 0.55,
                          },
                        ]}
                      />
                    ) : null}
                  </View>
                  {selected ? (
                    <View style={styles.checkBadge}>
                      <Ionicons name="checkmark" size={13} color={WHITE} />
                    </View>
                  ) : null}
                </Pressable>
                <Text
                  style={[styles.filterLabel, selected ? styles.filterLabelSelected : null]}
                  numberOfLines={1}>
                  {option.label}
                </Text>
              </View>
            );
          })}
        </ScrollView>

        <View style={styles.divider} />

        <View style={styles.intensityHead}>
          <Text style={styles.intensityTitle}>Intensity</Text>
          <Text style={styles.intensityValue}>{effectiveIntensity}%</Text>
        </View>
        <View
          style={styles.sliderTouch}
          onLayout={(event) => {
            trackWidth.current = Math.max(1, event.nativeEvent.layout.width);
          }}
          {...sliderPan.panHandlers}>
          <View style={styles.sliderTrack}>
            <View
              style={[
                styles.sliderFill,
                { width: `${effectiveIntensity}%`, backgroundColor: isNormal ? MUTED : BLUE },
              ]}
            />
          </View>
          <View
            style={[
              styles.sliderDot,
              { left: `${effectiveIntensity}%` },
              isNormal ? styles.sliderDotDim : null,
            ]}
          />
        </View>
        <View style={styles.sliderLabels}>
          <Text style={styles.sliderEnd}>0%</Text>
          <Text style={styles.sliderEnd}>100%</Text>
        </View>

        <Pressable
          style={styles.doneButton}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done, apply filter">
          <Text style={styles.doneButtonText}>Done</Text>
        </Pressable>
      </View>
    </View>
  );
}

const CIRCLE_SIZE = 58;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  topBar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  topBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  topTitle: { color: BLACK, fontSize: 19, fontFamily: fonts2026.sansBold },
  photoArea: {
    flex: 1,
    marginHorizontal: 16,
    marginBottom: 14,
    padding: 14,
    borderRadius: 22,
    backgroundColor: '#F3F4F6',
  },
  photoBox: {
    flex: 1,
    borderRadius: 16,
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
  },
  emptyPhotoText: {
    color: '#9CA3AF',
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    letterSpacing: 0.3,
    fontFamily: fonts2026.sansMedium,
  },
  grayscaleOverlay: { opacity: 1 },
  sheet: {
    backgroundColor: BLACK,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 8,
    paddingHorizontal: 0,
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#4B5563',
    marginBottom: 10,
  },
  filterRow: { paddingHorizontal: 14, gap: 14, alignItems: 'flex-start' },
  filterCell: { alignItems: 'center', width: CIRCLE_SIZE + 8 },
  circleWrap: { width: CIRCLE_SIZE + 8, height: CIRCLE_SIZE + 8, alignItems: 'center', justifyContent: 'center' },
  circle: {
    width: CIRCLE_SIZE,
    height: CIRCLE_SIZE,
    borderRadius: CIRCLE_SIZE / 2,
    overflow: 'hidden',
  },
  circleMoon: {
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  circleSelected: {
    borderWidth: 3,
    borderColor: WHITE,
  },
  circleHighlight: {
    position: 'absolute',
    left: '-20%',
    bottom: '-35%',
    width: '130%',
    height: '95%',
    borderRadius: CIRCLE_SIZE,
  },
  checkBadge: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: BLACK,
  },
  filterLabel: {
    color: MUTED,
    fontSize: 13,
    marginTop: 4,
    fontFamily: fonts2026.sans,
  },
  filterLabelSelected: { color: WHITE, fontFamily: fonts2026.sansSemiBold },
  divider: { height: 1, backgroundColor: '#1F2937', marginHorizontal: 16, marginTop: 12 },
  intensityHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginTop: 14,
  },
  intensityTitle: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sans },
  intensityValue: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sans },
  sliderTouch: {
    height: 36,
    marginHorizontal: 16,
    marginTop: 6,
    justifyContent: 'center',
  },
  sliderTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: TRACK_REST,
    overflow: 'hidden',
  },
  sliderFill: { height: 4, borderRadius: 2 },
  sliderDot: {
    position: 'absolute',
    top: 8,
    width: 20,
    height: 20,
    marginLeft: -10,
    borderRadius: 10,
    backgroundColor: WHITE,
  },
  sliderDotDim: { opacity: 0.85 },
  sliderLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  sliderEnd: { color: MUTED, fontSize: 13, fontFamily: fonts2026.sans },
  doneButton: {
    height: 52,
    borderRadius: 26,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 16,
    marginTop: 14,
  },
  doneButtonText: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sansBold },
});
