/**
 * Esogram POST — FILTERS / EDIT Page.
 *
 *   ┌──────────────────────────────────┐
 *   │ <       New post          Next   │  black top bar
 *   ├──────────────────────────────────┤
 *   │   ┌──────────────────────────┐   │
 *   │   │  GRAY placeholder box    │   │  selected photo only,
 *   │   └──────────────────────────┘   │  colour changes live
 *   │      FILTER        EDIT          │  active tab has white underline
 *   │  ( ) ( ) ( ) ( ) ( ) ( )         │  6 gray circles, Normal selected
 *   │  Strength  ──────●────  100      │  0-100 filter strength
 *   │  [        Done (blue)        ]   │
 *   └──────────────────────────────────┘
 *
 * FILTER tab: Normal, Clarendon, Juno, Lark, Moon, Valencia (src/utils/filters).
 * EDIT tab: Adjust, Brightness, Contrast, Structure, Warmth, Saturation,
 * Color, Fade with a -100..+100 slider (Adjust is 0..100).
 *
 * The preview shows the picked photo with the live filter tints over it. The
 * numbers from the selected preset and edits change the look immediately.
 *
 * Back returns to Crop and keeps the filter. Next / Done saves the filter and
 * edits and opens the Caption page with selectedPhoto + cropData + filterId +
 * edits.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FilterThumbnail } from '@/components/filters/FilterThumbnail';
import { backToPostCrop, goToPostCaption, peekPostDraft, setPostDraft } from '../navigation/PostFlow';
import { useCreateStore } from '../../store/createStore';
import { colors } from '../theme';
import { fonts2026 } from '../theme/fonts2026';
import {
  DEFAULT_EDITS,
  EDIT_RANGE,
  EDIT_TOOLS,
  FILTER_PRESETS,
  computeLook,
  getFilterPreset,
  lookFilterStyle,
  lookOverlays,
  type EditToolId,
  type EditValues,
  type FilterPresetId,
} from '../utils/filters';

const PREVIEW_FILL = '#1A1A1A';
const POST_FILTER_THUMBS = new Map(FILTER_PRESETS.map((item) => {
  const look = computeLook(item.id, 100, DEFAULT_EDITS);
  return [item.id, { look, overlays: lookOverlays(look) }] as const;
}));
const SHAPE_ASPECT: Record<string, number> = {
  original: 4 / 3,
  '1:1': 1,
  '4:5': 4 / 5,
  '9:16': 9 / 16,
};

/* -------------------------------------------------------------------------- */
/* Slider                                                                     */
/* -------------------------------------------------------------------------- */

function RangeSlider({
  value,
  min,
  max,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
}) {
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const rangeRef = useRef({ min, max });
  rangeRef.current = { min, max };

  const updateFromX = useCallback((x: number) => {
    const w = widthRef.current;
    if (w <= 0) return;
    const ratio = Math.min(1, Math.max(0, x / w));
    const { min: lo, max: hi } = rangeRef.current;
    onChangeRef.current(Math.round(lo + ratio * (hi - lo)));
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => updateFromX(event.nativeEvent.locationX),
      onPanResponderMove: (event) => updateFromX(event.nativeEvent.locationX),
    })
  ).current;

  const ratio = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;

  return (
    <View
      style={styles.sliderTouch}
      onLayout={(event) => {
        const nextWidth = event.nativeEvent.layout.width;
        widthRef.current = nextWidth;
        setWidth(nextWidth);
      }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value }}
      {...panResponder.panHandlers}>
      <View pointerEvents="none" style={styles.sliderTrack}>
        <View style={[styles.sliderFill, { width: `${ratio * 100}%` }]} />
      </View>
      {width > 0 ? (
        <View
          pointerEvents="none"
          style={[styles.sliderThumb, { left: ratio * width - 10 }]}
        />
      ) : null}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen                                                                     */
/* -------------------------------------------------------------------------- */

export default function PostFilter() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const initialDraft = peekPostDraft();

  const [tab, setTab] = useState<'filter' | 'edit'>('filter');
  const [filterId, setFilterId] = useState<FilterPresetId>(initialDraft.filterId ?? 'normal');
  const [strength, setStrength] = useState<number>(initialDraft.strength ?? 100);
  const [edits, setEdits] = useState<EditValues>({ ...DEFAULT_EDITS, ...initialDraft.edits });
  const [tool, setTool] = useState<EditToolId>('brightness');

  const photo = peekPostDraft().selectedPhoto;
  const cropData = peekPostDraft().cropData;
  const preset = getFilterPreset(filterId);
  const look = useMemo(() => computeLook(filterId, strength, edits), [filterId, strength, edits]);
  const overlays = useMemo(() => lookOverlays(look), [look]);
  const previewSize = Math.max(140, Math.min(width - 32, height * 0.44));

  const onSelectFilter = (nextId: FilterPresetId) => {
    setFilterId(nextId);
    setPostDraft({ filterId: nextId });
  };

  const onChangeStrength = (value: number) => {
    setStrength(value);
    setPostDraft({ strength: value });
  };

  const currentTool = EDIT_TOOLS.find((item) => item.id === tool) ?? EDIT_TOOLS[0];
  const currentRange = EDIT_RANGE[currentTool.id];
  const currentValue = edits[currentTool.id];

  const onChangeEdit = (value: number) => {
    const next: EditValues = { ...edits, [currentTool.id]: value };
    setEdits(next);
    setPostDraft({ edits: next });
  };

  const onBack = () => {
    setPostDraft({ filterId, strength, edits });
    backToPostCrop();
  };

  const onDone = () => {
    if (!photo) return;
    setPostDraft({ filterId, strength, edits });

    const aspect = cropData ? SHAPE_ASPECT[cropData.shape] ?? 1 : 1;
    const cropRatio = cropData && cropData.shape !== 'original' ? aspect : undefined;
    const draftPhotos = peekPostDraft().selectedPhotos;
    const photos = draftPhotos.length > 0 ? draftPhotos : [photo];

    // Save the selected photo(s) + filter + edits for the Caption step.
    const create = useCreateStore.getState();
    create.setKind('post');
    create.setMedia(
      photos.map((item) => ({
        uri: item.uri,
        type: 'image',
        width: item.width || 1080,
        height: item.height || Math.round(1080 / aspect),
        fileName: item.filename,
        mimeType: item.mimeType,
        fileSize: item.fileSize,
        cropRatio,
      }))
    );
    useCreateStore.setState((state) => {
      const adjustments = {
        ...state.adjustments,
        brightness: edits.brightness,
        contrast: edits.contrast,
        structure: edits.structure,
        saturation: edits.saturation,
        warmth: edits.warmth,
      };
      const mediaEdits = Object.fromEntries(
        photos.map((item) => [item.uri, { filter: preset.name, adjustments }])
      );
      return {
        filter: preset.name,
        adjustments,
        mediaEdits,
      };
    });

    goToPostCaption({ filterId, strength, edits });
  };

  const doneDisabled = !photo;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: Back, New post, Next */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back to crop">
          <Ionicons name="chevron-back" size={30} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.titleWrap}>
          <Text style={styles.title}>New post</Text>
        </View>
        <TouchableOpacity
          style={[styles.nextBtn, doneDisabled ? styles.disabled : null]}
          onPress={onDone}
          disabled={doneDisabled}
          accessibilityRole="button"
          accessibilityLabel="Next to caption">
          <Text style={styles.nextText}>Next</Text>
        </TouchableOpacity>
      </View>

      {/* Middle: gray preview placeholder (the selected photo area) */}
      <View style={styles.previewWrap}>
        <View
          style={[
            styles.preview,
            { width: previewSize, height: previewSize, backgroundColor: PREVIEW_FILL },
            lookFilterStyle(look),
          ]}>
          {photo?.uri ? (
            <Image
              source={{ uri: photo.uri }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              cachePolicy="memory-disk"
              accessibilityLabel="Filtered photo preview"
            />
          ) : null}
          {overlays.map((layer, index) => (
            <View
              key={`${layer.color}-${index}`}
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: layer.color, opacity: layer.opacity },
              ]}
            />
          ))}
        </View>
      </View>

      {/* Tabs: FILTER | EDIT */}
      <View style={styles.tabRow}>
        {(['filter', 'edit'] as const).map((item) => {
          const active = tab === item;
          return (
            <Pressable
              key={item}
              style={[styles.tabItem, active ? styles.tabItemActive : null]}
              onPress={() => setTab(item)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item === 'filter' ? 'Filter' : 'Edit'}>
              <Text style={[styles.tabText, active ? styles.tabTextActive : null]}>
                {item.toUpperCase()}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Tab content panel */}
      <View style={styles.panel}>
        {tab === 'filter' ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}>
              {FILTER_PRESETS.map((item) => {
                const active = item.id === filterId;
                const thumb = POST_FILTER_THUMBS.get(item.id);
                return (
                  <Pressable
                    key={item.id}
                    style={styles.filterCell}
                    onPress={() => onSelectFilter(item.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${item.name} filter`}>
                    <View style={[styles.filterRing, active ? styles.filterRingActive : null]}>
                      <FilterThumbnail
                        size={56}
                        borderRadius={28}
                        look={thumb?.look}
                        overlays={thumb?.overlays}
                        noFilter={item.id === 'normal'}
                        selectedBorderWidth={0}
                      />
                    </View>
                    <Text
                      style={[styles.filterName, active ? styles.filterNameActive : null]}
                      numberOfLines={1}>
                      {item.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={styles.sliderBlock}>
              <View style={styles.sliderHead}>
                <Text style={styles.sliderLabel}>Strength</Text>
                <Text style={styles.sliderValue}>{strength}</Text>
              </View>
              <RangeSlider
                value={strength}
                min={0}
                max={100}
                onChange={onChangeStrength}
                label={`${preset.name} strength`}
              />
            </View>
          </>
        ) : (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.toolRow}>
              {EDIT_TOOLS.map((item) => {
                const active = item.id === tool;
                return (
                  <Pressable
                    key={item.id}
                    style={[styles.toolChip, active ? styles.toolChipActive : null]}
                    onPress={() => setTool(item.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${item.label} tool`}>
                    <Text
                      style={[styles.toolText, active ? styles.toolTextActive : null]}
                      numberOfLines={1}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={styles.sliderBlock}>
              <View style={styles.sliderHead}>
                <Text style={styles.sliderLabel}>{currentTool.label}</Text>
                <Text style={styles.sliderValue}>
                  {currentTool.id === 'adjust'
                    ? currentValue
                    : `${currentValue > 0 ? '+' : ''}${currentValue}`}
                </Text>
              </View>
              <RangeSlider
                value={currentValue}
                min={currentRange.min}
                max={currentRange.max}
                onChange={onChangeEdit}
                label={`${currentTool.label} value`}
              />
            </View>
          </>
        )}
      </View>

      {/* Bottom: Done blue button */}
      <TouchableOpacity
        style={[styles.doneBtn, { marginBottom: insets.bottom + 12 }, doneDisabled ? styles.disabled : null]}
        onPress={onDone}
        disabled={doneDisabled}
        accessibilityRole="button"
        accessibilityLabel="Done">
        <Text style={styles.doneText}>Done</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  backBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: colors.text,
    fontSize: 18,
    fontFamily: fonts2026.sansBold,
  },
  nextBtn: {
    minWidth: 64,
    height: 48,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  nextText: {
    color: colors.primary,
    fontSize: 17,
    fontFamily: fonts2026.sansBold,
  },
  disabled: {
    opacity: 0.4,
  },
  previewWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  preview: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  tabRow: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  tabItem: {
    flex: 1,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabItemActive: {
    borderBottomColor: colors.text,
  },
  tabText: {
    color: colors.secondary,
    fontSize: 14,
    fontFamily: fonts2026.sansBold,
    letterSpacing: 1,
  },
  tabTextActive: {
    color: colors.text,
  },
  panel: {
    minHeight: 176,
  },
  filterRow: {
    paddingHorizontal: 10,
    paddingTop: 14,
    paddingBottom: 6,
    gap: 4,
  },
  filterCell: {
    width: 72,
    alignItems: 'center',
    gap: 6,
  },
  filterRing: {
    width: 66,
    height: 66,
    borderRadius: 33,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRingActive: {
    borderColor: colors.text,
  },
  filterName: {
    color: '#9A9A9A',
    fontSize: 13,
    fontFamily: fonts2026.sansMedium,
  },
  filterNameActive: {
    color: colors.text,
    fontFamily: fonts2026.sansSemiBold,
  },
  toolRow: {
    paddingHorizontal: 12,
    paddingTop: 14,
    paddingBottom: 4,
    gap: 8,
  },
  toolChip: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#3A3A3A',
    backgroundColor: PREVIEW_FILL,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolChipActive: {
    borderColor: colors.text,
  },
  toolText: {
    color: '#9A9A9A',
    fontSize: 13,
    fontFamily: fonts2026.sansMedium,
  },
  toolTextActive: {
    color: colors.text,
    fontFamily: fonts2026.sansSemiBold,
  },
  sliderBlock: {
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  sliderHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  sliderLabel: {
    color: colors.text,
    fontSize: 13,
    fontFamily: fonts2026.sansSemiBold,
  },
  sliderValue: {
    color: colors.secondary,
    fontSize: 13,
    fontFamily: fonts2026.sansMedium,
  },
  sliderTouch: {
    height: 40,
    justifyContent: 'center',
  },
  sliderTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: '#3A3A3A',
    overflow: 'hidden',
  },
  sliderFill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
  sliderThumb: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.text,
  },
  doneBtn: {
    height: 52,
    marginHorizontal: 16,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: {
    color: colors.text,
    fontSize: 17,
    fontFamily: fonts2026.sansSemiBold,
  },
});
