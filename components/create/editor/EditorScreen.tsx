/**
 * Feed Photo Editor — pixel layout for the post photo step.
 *
 * Four zones from top to bottom:
 *   1. black header: back chevron, "Edit", blue "Next"
 *   2. black preview stage with a Skia Canvas and live ColorMatrix
 *   3. black Filters / Adjust pill and the 60 fps slider
 *   4. white bottom sheet: category chips, filter circles, disclaimer
 *
 * Skia draws the preview and the eight 62 px thumbnails. The source photo is
 * downscaled once to a 150x150 JPEG for the thumbnails so Android never keeps
 * many full-size bitmaps in memory.
 */
import { Ionicons } from '@expo/vector-icons';
import {
  Canvas,
  ColorMatrix,
  Image as SkiaImage,
  Skia,
  type SkImage,
} from '@shopify/react-native-skia';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image as RNImage,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useDerivedValue,
  useSharedValue,
} from 'react-native-reanimated';
import {
  ADJUSTMENT_ITEMS,
  DEFAULT_EDITOR_ADJUSTMENTS,
  FILTER_CATEGORIES,
  FILTER_PRESETS,
  buildAdjustmentsMatrix,
  interpolateMatrix,
  multiplyColorMatrices,
  type AdjustmentKey,
  type EditorAdjustments,
  type FilterCategoryId,
  type FilterPreset,
} from './FilterPresets';
import { CustomSlider } from './CustomSlider';

export type EditorResult = {
  filterId: string;
  filterName: string;
  /** 0 to 1. */
  intensity: number;
  adjustments: EditorAdjustments;
};

type Props = {
  uri: string;
  /** Original photo size, used to lock the preview aspect ratio. */
  width?: number;
  height?: number;
  /** Filter id or name already saved in the create store. */
  initialFilter?: string;
  /** 0 to 1. */
  initialIntensity?: number;
  initialAdjustments?: Partial<EditorAdjustments>;
  onBack: () => void;
  onNext: (result: EditorResult) => void;
};

function completeAdjustments(input?: Partial<EditorAdjustments>): EditorAdjustments {
  const next = { ...DEFAULT_EDITOR_ADJUSTMENTS };
  if (!input) return next;
  (Object.keys(DEFAULT_EDITOR_ADJUSTMENTS) as AdjustmentKey[]).forEach((key) => {
    const value = input[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      next[key] = Math.max(-100, Math.min(100, value));
    }
  });
  return next;
}

/** Decode a JPEG base64 string straight into a Skia image. */
function useSkiaImageFromBase64(base64: string | null): SkImage | null {
  const [image, setImage] = useState<SkImage | null>(null);
  useEffect(() => {
    if (Platform.OS === 'web' || !base64) {
      setImage(null);
      return;
    }
    try {
      const data = Skia.Data.fromBase64(base64);
      const decoded = Skia.Image.MakeImageFromEncoded(data);
      setImage(decoded);
    } catch {
      setImage(null);
    }
  }, [base64]);
  return image;
}

export function EditorScreen({
  uri,
  width,
  height,
  initialFilter,
  initialIntensity = 1,
  initialAdjustments,
  onBack,
  onNext,
}: Props) {
  // Resolve the saved filter by id or by display name.
  const firstPreset = useMemo(() => {
    const wanted = String(initialFilter ?? '').trim().toLowerCase();
    return (
      FILTER_PRESETS.find(
        (item) => item.id.toLowerCase() === wanted || item.name.toLowerCase() === wanted
      ) ?? FILTER_PRESETS[0]
    );
  }, [initialFilter]);

  const [tab, setTab] = useState<'filters' | 'adjust'>('filters');
  const [category, setCategory] = useState<FilterCategoryId>(
    firstPreset.categories[0] ?? 'Classic'
  );
  const [selectedFilterId, setSelectedFilterId] = useState(firstPreset.id);
  const [intensityState, setIntensityState] = useState(
    Math.max(0, Math.min(100, Math.round(initialIntensity * 100)))
  );
  const [adjustments, setAdjustments] = useState<EditorAdjustments>(() =>
    completeAdjustments(initialAdjustments)
  );
  const [activeAdjustment, setActiveAdjustment] = useState<AdjustmentKey>('brightness');

  const selectedFilter = useMemo(
    () => FILTER_PRESETS.find((item) => item.id === selectedFilterId) ?? FILTER_PRESETS[0],
    [selectedFilterId]
  );

  /* --------------------------- Shared values --------------------------- */
  const filterMatrixSV = useSharedValue(selectedFilter.matrix);
  const filterIntensitySV = useSharedValue(intensityState);
  const adjustModeSV = useSharedValue(false);
  const adjustmentsSV = useSharedValue(adjustments);
  const activeAdjustKeySV = useSharedValue<AdjustmentKey>('brightness');
  const adjustValueSV = useSharedValue(adjustments.brightness);

  useEffect(() => {
    filterMatrixSV.value = selectedFilter.matrix;
  }, [filterMatrixSV, selectedFilter]);

  useEffect(() => {
    adjustModeSV.value = tab === 'adjust';
    if (tab === 'adjust') adjustValueSV.value = adjustments[activeAdjustment];
    // Only react to the tab and the selected slider; the drag itself stays on the UI thread.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, adjustModeSV]);

  useEffect(() => {
    activeAdjustKeySV.value = activeAdjustment;
    adjustValueSV.value = adjustments[activeAdjustment];
  }, [activeAdjustKeySV, activeAdjustment, adjustValueSV, adjustments]);

  useEffect(() => {
    adjustmentsSV.value = adjustments;
  }, [adjustments, adjustmentsSV]);

  const previewMatrix = useDerivedValue(() => {
    const base = interpolateMatrix(filterMatrixSV.value, filterIntensitySV.value / 100);
    const params: EditorAdjustments = { ...adjustmentsSV.value };
    if (adjustModeSV.value) params[activeAdjustKeySV.value] = adjustValueSV.value;
    return multiplyColorMatrices(base, buildAdjustmentsMatrix(params));
  });

  /* ---------------------- Downscaled Skia sources ---------------------- */
  const [mainBase64, setMainBase64] = useState<string | null>(null);
  const [thumbBase64, setThumbBase64] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(true);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    setPreparing(true);
    setMainBase64(null);
    setThumbBase64(null);

    void (async () => {
      try {
        // Small 150x150 copy once: every filter thumbnail uses this one image.
        const thumb = await manipulateAsync(
          uri,
          [{ resize: { width: 150, height: 150 } }],
          { compress: 0.6, format: SaveFormat.JPEG, base64: true }
        );
        if (alive.current && thumb.base64) setThumbBase64(thumb.base64);

        // Keep the main preview under 1440 px wide so Skia memory stays small.
        const needsResize = typeof width === 'number' && width > 1440;
        const main = await manipulateAsync(
          uri,
          needsResize ? [{ resize: { width: 1440 } }] : [],
          { compress: 0.85, format: SaveFormat.JPEG, base64: true }
        );
        if (alive.current && main.base64) setMainBase64(main.base64);
      } catch {
        // A photo that cannot be re-encoded still loads through the RN image.
      } finally {
        if (alive.current) setPreparing(false);
      }
    })();

    return () => {
      alive.current = false;
    };
  }, [uri, width]);

  const skiaImage = useSkiaImageFromBase64(mainBase64);
  const skiaThumb = useSkiaImageFromBase64(thumbBase64);

  /* ----------------------------- Preview ----------------------------- */
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const ratio =
    typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0
      ? width / height
      : 4 / 5;
  const canvasWidth = stage.width > 0 && stage.height > 0
    ? Math.max(1, Math.min(stage.width, stage.height * ratio))
    : 0;
  const canvasHeight = canvasWidth > 0 ? canvasWidth / ratio : 0;

  const categoryFilters = useMemo(
    () => FILTER_PRESETS.filter((item) => item.categories.includes(category)),
    [category]
  );

  /* ------------------------------ Actions ------------------------------ */
  const selectFilter = useCallback((preset: FilterPreset) => {
    setSelectedFilterId(preset.id);
    if (preset.id === 'original') {
      filterIntensitySV.value = 100;
      setIntensityState(100);
    }
  }, [filterIntensitySV]);

  const changeAdjustment = useCallback((key: AdjustmentKey, value: number) => {
    setAdjustments((current) => ({ ...current, [key]: value }));
  }, []);

  const handleNext = () => {
    onNext({
      filterId: selectedFilter.id,
      filterName: selectedFilter.name,
      intensity: intensityState / 100,
      adjustments,
    });
  };

  const showFilterSlider = tab === 'filters' && selectedFilter.id !== 'original';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar barStyle="light-content" backgroundColor="#000000" />

      {/* Zone 1: header */}
      <View style={styles.header}>
        <Pressable
          onPress={onBack}
          hitSlop={12}
          style={styles.headerSide}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.headerTitle}>Edit</Text>
        <Pressable
          onPress={handleNext}
          hitSlop={12}
          style={[styles.headerSide, styles.headerRight]}
          accessibilityRole="button"
          accessibilityLabel="Next">
          <Text style={styles.headerNext}>Next</Text>
        </Pressable>
      </View>

      {/* Zone 2: dark media stage */}
      <View style={styles.stage}>
        <View
          style={styles.stageInner}
          onLayout={(event) => {
            const { width: w, height: h } = event.nativeEvent.layout;
            setStage({ width: w, height: h });
          }}>
          {canvasWidth > 0 && canvasHeight > 0 ? (
            <View style={[styles.canvasBox, { width: canvasWidth, height: canvasHeight }]}>
              {Platform.OS !== 'web' && skiaImage ? (
                <Canvas style={{ width: canvasWidth, height: canvasHeight }}>
                  <SkiaImage
                    image={skiaImage}
                    x={0}
                    y={0}
                    width={canvasWidth}
                    height={canvasHeight}
                    fit="contain">
                    <ColorMatrix matrix={previewMatrix} />
                  </SkiaImage>
                </Canvas>
              ) : (
                <RNImage
                  source={{ uri }}
                  style={{ width: canvasWidth, height: canvasHeight }}
                  resizeMode="contain"
                />
              )}
              {adjustments.vignette !== 0 ? (
                <View
                  pointerEvents="none"
                  style={[
                    StyleSheet.absoluteFill,
                    styles.vignette,
                    { opacity: Math.min(0.75, Math.abs(adjustments.vignette) / 100) },
                  ]}
                />
              ) : null}
              {preparing && Platform.OS !== 'web' ? (
                <View style={styles.preparing} pointerEvents="none">
                  <ActivityIndicator color="#FFFFFF" />
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>

      {/* Zone 3: mode pill and slider */}
      <View style={styles.modeZone}>
        <View style={styles.pill}>
          {(['filters', 'adjust'] as const).map((item) => {
            const active = tab === item;
            return (
              <Pressable
                key={item}
                onPress={() => setTab(item)}
                style={[styles.pillTab, active ? styles.pillTabActive : null]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}>
                <Text style={[styles.pillText, active ? styles.pillTextActive : null]}>
                  {item === 'filters' ? 'Filters' : 'Adjust'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {tab === 'filters' && showFilterSlider ? (
          <View style={styles.sliderWrap}>
            <CustomSlider
              value={intensityState}
              min={0}
              max={100}
              sharedValue={filterIntensitySV}
              onChangeEnd={(value) => setIntensityState(Math.round(value))}
            />
          </View>
        ) : null}

        {tab === 'adjust' ? (
          <View style={styles.sliderWrap}>
            <CustomSlider
              key={activeAdjustment}
              value={adjustments[activeAdjustment]}
              min={-100}
              max={100}
              bipolar
              sharedValue={adjustValueSV}
              onChangeEnd={(value) => changeAdjustment(activeAdjustment, value)}
            />
          </View>
        ) : null}
      </View>

      {/* Zone 4: white control sheet */}
      <View style={styles.sheet}>
        {tab === 'filters' ? (
          <>
            <FlatList
              horizontal
              data={FILTER_CATEGORIES}
              keyExtractor={(item) => item}
              showsHorizontalScrollIndicator={false}
              style={styles.categoryList}
              contentContainerStyle={styles.categoryContent}
              renderItem={({ item }) => {
                const active = item === category;
                return (
                  <Pressable
                    onPress={() => setCategory(item)}
                    style={[styles.chip, active ? styles.chipActive : styles.chipInactive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}>
                    <Text style={[styles.chipText, active ? styles.chipTextActive : styles.chipTextInactive]}>
                      {item}
                    </Text>
                  </Pressable>
                );
              }}
            />

            <FlatList
              horizontal
              data={categoryFilters}
              keyExtractor={(item) => item.id}
              showsHorizontalScrollIndicator={false}
              style={styles.filterList}
              contentContainerStyle={styles.filterContent}
              renderItem={({ item }) => {
                const selected = item.id === selectedFilterId;
                return (
                  <Pressable
                    onPress={() => selectFilter(item)}
                    style={styles.filterItem}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${item.name} filter`}>
                    <View style={[styles.ring, selected ? styles.ringActive : null]}>
                      <View style={styles.thumbCircle}>
                        {Platform.OS !== 'web' && skiaThumb ? (
                          <Canvas style={styles.thumbCanvas}>
                            <SkiaImage
                              image={skiaThumb}
                              x={0}
                              y={0}
                              width={62}
                              height={62}
                              fit="cover">
                              <ColorMatrix matrix={item.matrix} />
                            </SkiaImage>
                          </Canvas>
                        ) : (
                          <RNImage source={{ uri }} style={styles.thumbImage} resizeMode="cover" />
                        )}
                      </View>
                      {selected ? (
                        <View style={styles.checkBadge}>
                          <Ionicons name="checkmark" size={11} color="#000000" />
                        </View>
                      ) : null}
                    </View>
                    <Text style={[styles.filterLabel, selected ? styles.filterLabelActive : null]}>
                      {item.name}
                    </Text>
                  </Pressable>
                );
              }}
            />
          </>
        ) : (
          <FlatList
            horizontal
            data={ADJUSTMENT_ITEMS}
            keyExtractor={(item) => item.key}
            showsHorizontalScrollIndicator={false}
            style={styles.adjustList}
            contentContainerStyle={styles.adjustContent}
            renderItem={({ item }) => {
              const active = item.key === activeAdjustment;
              return (
                <Pressable
                  onPress={() => setActiveAdjustment(item.key)}
                  style={styles.adjustItem}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`${item.label} adjustment`}>
                  <View style={[styles.adjustCircle, active ? styles.adjustCircleActive : null]}>
                    <Ionicons
                      name={item.icon as keyof typeof Ionicons.glyphMap}
                      size={24}
                      color="#262626"
                    />
                  </View>
                  <Text style={[styles.adjustLabel, active ? styles.adjustLabelActive : null]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            }}
          />
        )}

        <Text style={styles.disclaimer}>
          Filters, adjustments, text and stickers are preview
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#000000' },

  // Zone 1
  header: {
    height: 52,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#000000',
  },
  headerSide: { width: 56, height: 52, justifyContent: 'center' },
  headerRight: { alignItems: 'flex-end' },
  headerTitle: { flex: 1, textAlign: 'center', color: '#FFFFFF', fontSize: 17, fontWeight: '600' },
  headerNext: { color: '#0095F6', fontSize: 17, fontWeight: '600' },

  // Zone 2
  stage: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 24,
  },
  stageInner: { flex: 1, width: '100%', justifyContent: 'center', alignItems: 'center' },
  canvasBox: { overflow: 'hidden', backgroundColor: '#000000' },
  vignette: { borderWidth: 26, borderColor: 'rgba(0,0,0,0.55)', borderRadius: 30 },
  preparing: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },

  // Zone 3
  modeZone: {
    backgroundColor: '#000000',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 14,
  },
  pill: {
    height: 40,
    borderRadius: 20,
    backgroundColor: '#1C1C1E',
    flexDirection: 'row',
    padding: 2,
  },
  pillTab: {
    flex: 1,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  pillTabActive: { backgroundColor: '#0095F6' },
  pillText: { color: '#A8A8A8', fontSize: 15, fontWeight: '500' },
  pillTextActive: { color: '#FFFFFF', fontWeight: '600' },
  sliderWrap: { marginTop: 14 },

  // Zone 4
  sheet: {
    backgroundColor: '#FFFFFF',
    paddingTop: 14,
    paddingBottom: 10,
  },
  categoryList: { flexGrow: 0 },
  categoryContent: { paddingHorizontal: 14, gap: 8 },
  chip: {
    height: 32,
    paddingHorizontal: 16,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipActive: { backgroundColor: '#000000' },
  chipInactive: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DBDBDB',
  },
  chipText: { fontSize: 13 },
  chipTextActive: { color: '#FFFFFF', fontWeight: '600' },
  chipTextInactive: { color: '#262626', fontWeight: '500' },

  filterList: { flexGrow: 0, marginTop: 16 },
  filterContent: { paddingHorizontal: 14, gap: 14 },
  filterItem: { alignItems: 'center' },
  ring: {
    width: 72,
    height: 72,
    borderRadius: 36,
    padding: 3,
    borderWidth: 2,
    borderColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'center',
  },
  ringActive: { borderColor: '#000000' },
  thumbCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    overflow: 'hidden',
    backgroundColor: '#EFEFEF',
  },
  thumbCanvas: { width: 62, height: 62 },
  thumbImage: { width: 62, height: 62 },
  checkBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DBDBDB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterLabel: { marginTop: 6, fontSize: 12, color: '#262626', fontWeight: '400' },
  filterLabelActive: { fontWeight: '600' },

  adjustList: { flexGrow: 0 },
  adjustContent: { paddingHorizontal: 14, gap: 14 },
  adjustItem: { alignItems: 'center' },
  adjustCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: '#DBDBDB',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  adjustCircleActive: { borderWidth: 2, borderColor: '#000000' },
  adjustLabel: { marginTop: 6, fontSize: 12, color: '#262626', fontWeight: '400' },
  adjustLabelActive: { fontWeight: '600' },

  disclaimer: {
    marginTop: 14,
    textAlign: 'center',
    fontSize: 12,
    color: '#8E8E8E',
  },
});
