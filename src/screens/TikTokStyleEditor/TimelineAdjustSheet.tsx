import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import type { ComponentProps } from 'react';
import { useMemo, useRef, useState } from 'react';
import {
  Alert, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FILTER_PRESETS, filterLook } from '@/src/data/editorPresets';
import type { FilterName } from '@/src/types/create';
import {
  DEFAULT_VIDEO_ADJUSTMENTS, ENHANCE_PRESET, VIDEO_ADJUSTMENT_KEYS, VIDEO_ADJUSTMENT_PRESETS,
  changedAdjustmentCount, normalizeVideoAdjustments, videoAdjustmentFilterArray,
  videoAdjustmentFilterString, type AdjustmentKey, type VideoAdjustments,
} from '@/lib/media/videoAdjustments';
import { lookFilterStyle } from '@/src/utils/filters';
import { photoAdjustSheetHeight } from './photoSheetLayout';

type Props = {
  value: VideoAdjustments;
  thumbnailUri?: string;
  variant?: 'video' | 'photo';
  filter?: FilterName;
  filterIntensity?: number;
  enhance?: boolean;
  onPreview: (value: VideoAdjustments | null) => void;
  onCommit: (value: VideoAdjustments, enhance?: boolean) => void;
  onApplyAll?: (value: VideoAdjustments) => void;
  onSelectFilter?: (name: FilterName) => void;
  onChangeFilterIntensity?: (intensity: number) => void;
  onFilterInteractionChange?: (active: boolean) => void;
  close: () => void;
};

type Tab = 'presets' | 'filters' | 'adjust' | 'quality';
type IconName = ComponentProps<typeof Ionicons>['name'];

const TABS: { id: Tab; label: string }[] = [
  { id: 'presets', label: 'Presets' },
  { id: 'filters', label: 'Filters' },
  { id: 'adjust', label: 'Adjust' },
  { id: 'quality', label: 'Video quality' },
];

const TOOLS: { key: AdjustmentKey; label: string; icon: IconName }[] = [
  { key: 'brightness', label: 'Brightness', icon: 'sunny-outline' },
  { key: 'contrast', label: 'Contrast', icon: 'contrast-outline' },
  { key: 'saturation', label: 'Saturation', icon: 'water-outline' },
  { key: 'brilliance', label: 'Brilliance', icon: 'sparkles-outline' },
  { key: 'sharpen', label: 'Sharpen', icon: 'diamond-outline' },
  { key: 'highlights', label: 'Highlights', icon: 'flash-outline' },
  { key: 'shadows', label: 'Shadows', icon: 'moon-outline' },
  { key: 'temperature', label: 'Temperature', icon: 'thermometer-outline' },
  { key: 'tint', label: 'Tint', icon: 'color-palette-outline' },
  { key: 'vignette', label: 'Vignette', icon: 'ellipse-outline' },
  { key: 'fade', label: 'Fade', icon: 'cloudy-outline' },
  { key: 'grain', label: 'Grain', icon: 'apps-outline' },
];

const signed = (value: number) => (value > 0 ? `+${value}` : `${value}`);

function FilterPreviewImage({ uri, filter, width }: { uri?: string; filter: FilterName; width: number }) {
  if (!uri) return <View style={[styles.thumbFallback, { width, height: width }]}><Ionicons name="image-outline" size={22} color="#8A8A8A" /></View>;
  return <Image source={{ uri }} style={[{ width, height: width, borderRadius: 9 }, lookFilterStyle(filterLook(filter, 100)) as object]} contentFit="cover" />;
}

function AdjustPresetImage({ uri, values, width }: { uri?: string; values: Partial<VideoAdjustments>; width: number }) {
  if (!uri) return <View style={[styles.thumbFallback, { width, height: width }]}><Ionicons name="image-outline" size={22} color="#8A8A8A" /></View>;
  const filter = Platform.OS === 'web'
    ? { filter: videoAdjustmentFilterString(values) }
    : { filter: videoAdjustmentFilterArray(values) };
  return <Image source={{ uri }} style={[{ width, height: width, borderRadius: 9 }, filter as object]} contentFit="cover" />;
}

function ValueSlider({ value, min, max, disabled, onChange, onCommit, onInteractionChange }: {
  value: number; min: number; max: number; disabled?: boolean;
  onChange: (value: number) => void;
  onCommit: (value: number) => void;
  onInteractionChange?: (active: boolean) => void;
}) {
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);
  const latest = useRef(value);
  const changeRef = useRef(onChange);
  const commitRef = useRef(onCommit);
  const interactionRef = useRef(onInteractionChange);
  const disabledRef = useRef(disabled);
  const bounds = useRef({ min, max });
  latest.current = value;
  changeRef.current = onChange;
  commitRef.current = onCommit;
  interactionRef.current = onInteractionChange;
  disabledRef.current = disabled;
  bounds.current = { min, max };

  const setFromX = (x: number) => {
    const track = widthRef.current;
    if (track <= 0) return;
    const { min: low, max: high } = bounds.current;
    const ratio = Math.max(0, Math.min(1, x / track));
    const next = Math.round(low + ratio * (high - low));
    latest.current = next;
    changeRef.current(next);
  };

  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !disabledRef.current,
    onMoveShouldSetPanResponder: () => !disabledRef.current,
    onPanResponderGrant: (event) => {
      interactionRef.current?.(true);
      setFromX(event.nativeEvent.locationX);
    },
    onPanResponderMove: (event) => setFromX(event.nativeEvent.locationX),
    onPanResponderRelease: () => {
      commitRef.current(latest.current);
      interactionRef.current?.(false);
    },
    onPanResponderTerminate: () => {
      commitRef.current(latest.current);
      interactionRef.current?.(false);
    },
  }), []);

  const ratio = Math.max(0, Math.min(1, (value - min) / (max - min || 1)));
  return <View
    accessibilityRole="adjustable"
    accessibilityLabel="Value slider"
    accessibilityValue={{ min, max, now: value }}
    {...responder.panHandlers}
    onLayout={(event) => { widthRef.current = event.nativeEvent.layout.width; setWidth(event.nativeEvent.layout.width); }}
    style={[styles.sliderTouch, disabled && styles.sliderDisabled]}>
    <View pointerEvents="none" style={styles.sliderTrack}>
      <View style={[styles.sliderFill, { width: `${ratio * 100}%` }]} />
      <View style={styles.sliderCenter} />
      {width > 0 ? <View style={[styles.sliderThumb, { left: ratio * width - 11 }]} /> : null}
    </View>
  </View>;
}

export function TimelineAdjustSheet({
  value, thumbnailUri, variant = 'video', filter = 'Normal', filterIntensity = 100, enhance = false,
  onPreview, onCommit, onApplyAll, onSelectFilter, onChangeFilterIntensity, onFilterInteractionChange, close,
}: Props) {
  const photoMode = variant === 'photo';
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('adjust');
  const [draft, setDraft] = useState<VideoAdjustments>(() => normalizeVideoAdjustments(value));
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [activeKey, setActiveKey] = useState<AdjustmentKey>('brightness');
  const [appliedAll, setAppliedAll] = useState(false);
  const lastTap = useRef<{ key: AdjustmentKey | null; time: number }>({ key: null, time: 0 });
  const sheetHeight = photoAdjustSheetHeight(height, insets.top, photoMode);

  const live = (next: VideoAdjustments) => {
    const normalized = normalizeVideoAdjustments(next);
    draftRef.current = normalized;
    setDraft(normalized);
    setAppliedAll(false);
    onPreview(normalized);
  };
  const commit = (next: VideoAdjustments, nextEnhance?: boolean) => {
    const normalized = normalizeVideoAdjustments(next);
    draftRef.current = normalized;
    setDraft(normalized);
    setAppliedAll(false);
    onCommit(normalized, nextEnhance);
  };
  const resetTool = (key: AdjustmentKey) => {
    const next = { ...draftRef.current, [key]: 0 };
    live(next);
    commit(next);
  };
  const resetAll = () => {
    const apply = () => {
      live(DEFAULT_VIDEO_ADJUSTMENTS);
      commit(DEFAULT_VIDEO_ADJUSTMENTS);
    };
    if (changedAdjustmentCount(draftRef.current) >= 3 && Platform.OS !== 'web') {
      Alert.alert('Reset adjustments?', 'This clears all adjust tools for the selected clip.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Reset', style: 'destructive', onPress: apply },
      ]);
    } else apply();
  };
  const done = () => {
    onCommit(draftRef.current);
    close();
  };
  const applyToAll = () => {
    onApplyAll?.(draftRef.current);
    setAppliedAll(true);
  };
  const toggleEnhance = () => {
    if (enhance) {
      const next = normalizeVideoAdjustments({
        ...draftRef.current,
        brightness: draftRef.current.brightness - (ENHANCE_PRESET.brightness ?? 0),
        contrast: draftRef.current.contrast - (ENHANCE_PRESET.contrast ?? 0),
        saturation: draftRef.current.saturation - (ENHANCE_PRESET.saturation ?? 0),
        brilliance: draftRef.current.brilliance - (ENHANCE_PRESET.brilliance ?? 0),
        sharpen: draftRef.current.sharpen - (ENHANCE_PRESET.sharpen ?? 0),
      });
      live(next);
      commit(next, false);
    } else {
      const next = normalizeVideoAdjustments({ ...draftRef.current, ...ENHANCE_PRESET });
      live(next);
      commit(next, true);
    }
  };

  const activeTool = TOOLS.find((tool) => tool.key === activeKey) ?? TOOLS[0];
  const activeValue = draft[activeKey];
  const noiseOn = draft.noiseReduction > 0;
  const changed = changedAdjustmentCount(draft) > 0;
  const pressTool = (tool: typeof TOOLS[number]) => {
    const now = Date.now();
    const previous = lastTap.current;
    if (previous.key === tool.key && now - previous.time < 320) {
      lastTap.current = { key: null, time: 0 };
      resetTool(tool.key);
    } else {
      lastTap.current = { key: tool.key, time: now };
      setActiveKey(tool.key);
    }
  };

  return <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
    <View style={[styles.sheet, photoMode && styles.photoSheet, { height: sheetHeight, paddingBottom: Math.max(insets.bottom, 6) + 2 }]}>
      {appliedAll ? <View pointerEvents="none" style={styles.toast}><Text style={styles.toastText}>Applied to all clips</Text></View> : null}
      {photoMode ? (
        <>
          <View style={styles.photoHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close Adjust" onPress={close} style={styles.photoIconButton}>
              <Ionicons name="chevron-down" size={22} color="#FFFFFF" />
            </Pressable>
            <Text accessibilityRole="header" style={styles.photoTitle}>Adjust</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Reset adjustments" disabled={!changed}
              accessibilityState={{ disabled: !changed }} onPress={resetAll} style={[styles.photoIconButton, !changed && styles.photoDisabled]}>
              <Ionicons name="refresh" size={18} color="#FFFFFF" />
            </Pressable>
          </View>
          <View style={styles.photoValueRow}>
            <Text style={styles.photoValueName}>{activeTool.label}</Text>
            <Text style={styles.photoValueNumber}>{signed(activeValue)}</Text>
          </View>
          <ValueSlider key={`photo-${activeTool.key}`} value={activeValue} min={-100} max={100}
            onChange={(next) => live({ ...draftRef.current, [activeKey]: next })}
            onCommit={(next) => commit({ ...draftRef.current, [activeKey]: next })} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoToolsRow}>
            {TOOLS.map((tool) => {
              const selected = activeKey === tool.key;
              const nonzero = draft[tool.key] !== 0;
              return <Pressable key={tool.key} accessibilityRole="button" accessibilityLabel={tool.label}
                accessibilityState={{ selected }} onPress={() => pressTool(tool)} style={styles.photoTool}>
                <View style={[styles.photoToolCircle, selected && styles.photoToolCircleSelected]}>
                  <Ionicons name={tool.icon} size={24} color="#FFFFFF" />
                </View>
                <Text numberOfLines={1} style={[styles.photoToolLabel, selected && styles.photoToolLabelSelected]}>{tool.label}</Text>
                <View style={[styles.photoValueDot, nonzero && styles.photoValueDotOn]} />
              </Pressable>;
            })}
          </ScrollView>
        </>
      ) : (
        <>
          <View style={styles.topRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Apply adjustments to all clips" onPress={applyToAll} style={styles.applyAll}>
              <Ionicons name="copy-outline" size={14} color="#FFFFFF" />
              <Text style={styles.applyAllText}>Apply to all</Text>
            </Pressable>
          </View>
          <View style={styles.tabsRow}>
            {TABS.map((item) => {
              const selected = tab === item.id;
              return <Pressable key={item.id} accessibilityRole="tab" accessibilityState={{ selected }}
                accessibilityLabel={item.label} onPress={() => setTab(item.id)} style={styles.tab}>
                <Text style={[styles.tabText, selected && styles.tabTextActive]}>{item.label}</Text>
                {selected ? <View style={styles.tabUnderline} /> : null}
              </Pressable>;
            })}
          </View>

      <View style={styles.content}>
        {tab === 'adjust' ? <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.toolsRow}>
            {TOOLS.map((tool) => {
              const selected = activeKey === tool.key;
              const nonzero = draft[tool.key] !== 0;
              return <Pressable key={tool.key} accessibilityRole="button" accessibilityLabel={tool.label}
                accessibilityState={{ selected }} onPress={() => {
                  const now = Date.now();
                  const previous = lastTap.current;
                  if (previous.key === tool.key && now - previous.time < 320) {
                    lastTap.current = { key: null, time: 0 };
                    resetTool(tool.key);
                  } else {
                    lastTap.current = { key: tool.key, time: now };
                    setActiveKey(tool.key);
                  }
                }} style={styles.tool}>
                <View style={[styles.toolCircle, selected && styles.toolCircleSelected]}>
                  <Ionicons name={tool.icon} size={23} color={selected ? '#161616' : '#FFFFFF'} />
                </View>
                <Text numberOfLines={1} style={[styles.toolLabel, selected && styles.toolLabelSelected]}>{tool.label}</Text>
                <View style={[styles.valueDot, nonzero && styles.valueDotOn]} />
              </Pressable>;
            })}
          </ScrollView>
          <View style={styles.valueHeader}>
            <Text style={styles.valueName}>{activeTool.label}</Text>
            <Text style={styles.valueNumber}>{signed(activeValue)}</Text>
          </View>
          <ValueSlider key={activeTool.key} value={activeValue} min={-100} max={100}
            onChange={(next) => live({ ...draftRef.current, [activeKey]: next })}
            onCommit={(next) => commit({ ...draftRef.current, [activeKey]: next })} />
        </> : null}

        {tab === 'presets' ? <>
          <Text style={styles.sectionHint}>Tap a preset to apply its whole adjustment package.</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tilesRow}>
            {VIDEO_ADJUSTMENT_PRESETS.map((preset) => {
              const next = normalizeVideoAdjustments(preset.values);
              const selected = VIDEO_ADJUSTMENT_KEYS.every((key) => draft[key] === next[key]);
              return <Pressable key={preset.id} accessibilityRole="button" accessibilityLabel={`Preset ${preset.name}`}
                accessibilityState={{ selected }} onPress={() => { live(next); commit(next); }} style={styles.presetCell}>
                <View style={selected && styles.thumbSelected}>
                  <AdjustPresetImage uri={thumbnailUri} values={preset.values} width={72} />
                </View>
                <Text numberOfLines={1} style={[styles.tileLabel, selected && styles.tileLabelSelected]}>{preset.name}</Text>
              </Pressable>;
            })}
          </ScrollView>
        </> : null}

        {tab === 'filters' ? <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tilesRow}>
            {FILTER_PRESETS.map((preset) => {
              const selected = filter === preset.name;
              return               <Pressable key={preset.name} accessibilityRole="button" accessibilityLabel={`Filter ${preset.label}`}
                accessibilityState={{ selected }} onPress={() => onSelectFilter?.(preset.name)} style={styles.filterCell}>
                <View style={selected && styles.thumbSelected}>
                  <FilterPreviewImage uri={thumbnailUri} filter={preset.name} width={64} />
                </View>
                <Text numberOfLines={1} style={[styles.tileLabel, selected && styles.tileLabelSelected]}>{preset.label}</Text>
              </Pressable>;
            })}
          </ScrollView>
          <View style={styles.valueHeader}>
            <Text style={styles.valueName}>Strength</Text>
            <Text style={styles.valueNumber}>{filterIntensity}%</Text>
          </View>
          <ValueSlider value={filterIntensity} min={0} max={100} disabled={filter === 'Normal'}
            onChange={(next) => onChangeFilterIntensity?.(next)} onCommit={(next) => onChangeFilterIntensity?.(next)}
            onInteractionChange={onFilterInteractionChange} />
        </> : null}

        {tab === 'quality' ? <>
          <Pressable accessibilityRole="switch" accessibilityLabel="Enhance" accessibilityState={{ checked: enhance }}
            onPress={toggleEnhance} style={styles.qualityRow}>
            <View style={styles.qualityTextWrap}>
              <Text style={styles.qualityTitle}>Enhance</Text>
              <Text style={styles.qualityHint}>Boost brightness, contrast, colour and sharpness.</Text>
            </View>
            <View style={[styles.switchTrack, enhance && styles.switchTrackOn]}>
              <View style={[styles.switchThumb, enhance && styles.switchThumbOn]} />
            </View>
          </Pressable>
          <View style={styles.valueHeader}>
            <Text style={styles.valueName}>Sharpen</Text>
            <Text style={styles.valueNumber}>{signed(draft.sharpen)}</Text>
          </View>
          <ValueSlider value={draft.sharpen} min={-100} max={100}
            onChange={(next) => live({ ...draftRef.current, sharpen: next })}
            onCommit={(next) => commit({ ...draftRef.current, sharpen: next })} />
          <Pressable accessibilityRole="switch" accessibilityLabel="Noise reduction"
            accessibilityState={{ checked: noiseOn }} onPress={() => {
              const next = normalizeVideoAdjustments({ ...draftRef.current, noiseReduction: noiseOn ? 0 : 100 });
              live(next);
              commit(next);
            }} style={styles.qualityRow}>
            <View style={styles.qualityTextWrap}>
              <Text style={styles.qualityTitle}>Noise reduction</Text>
              <Text style={styles.qualityHint}>Reduce background noise in the exported clip audio.</Text>
            </View>
            <View style={[styles.switchTrack, noiseOn && styles.switchTrackOn]}>
              <View style={[styles.switchThumb, noiseOn && styles.switchThumbOn]} />
            </View>
          </Pressable>
          {noiseOn ? <>
            <View style={styles.valueHeader}>
              <Text style={styles.valueName}>Noise reduction strength</Text>
              <Text style={styles.valueNumber}>{draft.noiseReduction}%</Text>
            </View>
            <ValueSlider value={draft.noiseReduction} min={0} max={100}
              onChange={(next) => live({ ...draftRef.current, noiseReduction: next })}
              onCommit={(next) => commit({ ...draftRef.current, noiseReduction: next })} />
          </> : null}
        </> : null}
      </View>

      <View style={styles.footer}>
        <Pressable accessibilityRole="button" accessibilityLabel="Reset adjustments" onPress={resetAll} style={styles.resetButton} hitSlop={8}>
          <Ionicons name="arrow-undo-outline" size={19} color="#FFFFFF" />
          <Text style={styles.resetText}>Reset</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Done" onPress={done} style={styles.doneButton} hitSlop={8}>
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>
        </>
      )}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#161616',
    borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 8, paddingHorizontal: 14,
    overflow: 'hidden', zIndex: 40, elevation: 40,
  },
  photoSheet: {
    backgroundColor: 'rgba(14,14,14,0.82)', borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 12, paddingTop: 8,
  },
  topRow: { height: 24, alignItems: 'flex-end', justifyContent: 'center' },
  photoHeader: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  photoIconButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  photoDisabled: { opacity: 0.35 },
  photoTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  photoValueRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8, paddingTop: 4 },
  photoValueName: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  photoValueNumber: { color: 'rgba(255,255,255,0.8)', fontSize: 14, fontVariant: ['tabular-nums'] },
  photoToolsRow: { gap: 6, paddingHorizontal: 4, paddingTop: 8, paddingBottom: 2 },
  photoTool: { width: 68, alignItems: 'center', gap: 5 },
  photoToolCircle: {
    width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center',
  },
  photoToolCircleSelected: { borderColor: '#FFFFFF', backgroundColor: 'rgba(255,255,255,0.26)' },
  photoToolLabel: { color: 'rgba(255,255,255,0.78)', fontSize: 12 },
  photoToolLabelSelected: { color: '#FFFFFF', fontWeight: '700' },
  photoValueDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'transparent', marginTop: 1 },
  photoValueDotOn: { backgroundColor: '#FFFFFF' },
  applyAll: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 2, paddingVertical: 2 },
  applyAllText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  tabsRow: { flexDirection: 'row', alignItems: 'center', height: 40, gap: 14 },
  tab: { height: 40, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 2 },
  tabText: { color: '#8A8A8A', fontSize: 17, fontWeight: '500' },
  tabTextActive: { color: '#FFFFFF', fontWeight: '700' },
  tabUnderline: { position: 'absolute', bottom: 2, height: 3, width: '100%', backgroundColor: '#FFFFFF', borderRadius: 2 },
  content: { flex: 1, paddingTop: 4 },
  toolsRow: { gap: 2, paddingRight: 12, paddingBottom: 2 },
  tool: { width: 82, alignItems: 'center', gap: 4, paddingTop: 2 },
  toolCircle: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#242424', alignItems: 'center', justifyContent: 'center' },
  toolCircleSelected: { backgroundColor: '#FFFFFF' },
  toolLabel: { color: '#FFFFFF', fontSize: 13, lineHeight: 16 },
  toolLabelSelected: { fontWeight: '700' },
  valueDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'transparent', marginTop: 1 },
  valueDotOn: { backgroundColor: '#FFFFFF' },
  valueHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, marginBottom: 2 },
  valueName: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  valueNumber: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  sliderTouch: { height: 34, justifyContent: 'center' },
  sliderDisabled: { opacity: 0.35 },
  sliderTrack: { height: 2, backgroundColor: '#3A3A3A', borderRadius: 1 },
  sliderFill: { position: 'absolute', left: 0, top: 0, height: 2, backgroundColor: '#FFFFFF' },
  sliderCenter: { position: 'absolute', left: '50%', top: -3, width: 1, height: 8, backgroundColor: '#666666' },
  sliderThumb: { position: 'absolute', top: -10, width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' },
  sectionHint: { color: '#8A8A8A', fontSize: 12, marginBottom: 8 },
  tilesRow: { gap: 10, paddingRight: 12, paddingBottom: 2 },
  presetCell: { width: 72, alignItems: 'center', gap: 5 },
  filterCell: { width: 64, alignItems: 'center', gap: 5 },
  thumbSelected: { borderWidth: 2, borderColor: '#FFFFFF', borderRadius: 11, padding: 2 },
  thumbFallback: { backgroundColor: '#242424', borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { color: '#8A8A8A', fontSize: 12, maxWidth: 72 },
  tileLabelSelected: { color: '#FFFFFF', fontWeight: '700' },
  qualityRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, gap: 12 },
  qualityTextWrap: { flex: 1, gap: 2 },
  qualityTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  qualityHint: { color: '#8A8A8A', fontSize: 12 },
  switchTrack: { width: 44, height: 26, borderRadius: 13, backgroundColor: '#3A3A3A', justifyContent: 'center', padding: 2 },
  switchTrackOn: { backgroundColor: '#FFFFFF' },
  switchThumb: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' },
  switchThumbOn: { backgroundColor: '#161616', alignSelf: 'flex-end' },
  soonPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: '#242424' },
  soonText: { color: '#8A8A8A', fontSize: 11, fontWeight: '600' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4, paddingBottom: 2 },
  resetButton: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44, paddingRight: 8 },
  resetText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  doneButton: { minHeight: 40, paddingHorizontal: 22, borderRadius: 20, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  doneText: { color: '#161616', fontSize: 15, fontWeight: '800' },
  toast: { position: 'absolute', top: 8, left: 0, right: 0, alignItems: 'center', zIndex: 3 },
  toastText: { color: '#FFFFFF', backgroundColor: 'rgba(60,60,60,0.95)', overflow: 'hidden', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, fontSize: 12, fontWeight: '600' },
});
