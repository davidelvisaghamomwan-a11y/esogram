import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Canvas, ColorMatrix, Image as SkiaImage, useImage } from '@shopify/react-native-skia';
import { exportPhoto } from './photo-export';
import { createPhotoColorMatrix } from './photo-renderer';
import { esogramMediaTheme as theme } from './theme';
import {
  createDefaultRecipe,
  type EsogramMediaAsset,
  type EsogramMediaMode,
  type MediaEditRecipe,
  type MediaFilter,
  type MediaTool,
  type CropPreset,
} from './types';

type Props = {
  asset: EsogramMediaAsset;
  mode: EsogramMediaMode;
  onClose?: () => void;
  onRecipeChange?: (recipe: MediaEditRecipe) => void;
  onRequestExport?: (asset: EsogramMediaAsset, recipe: MediaEditRecipe, exportedUri?: string) => void | Promise<void>;
};

const filters: { id: MediaFilter; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: 'vivid', label: 'Vivid' },
  { id: 'warm', label: 'Warm' },
  { id: 'cool', label: 'Cool' },
  { id: 'cinema', label: 'Cinema' },
  { id: 'mono', label: 'B&W' },
];

const photoTools: { id: MediaTool; label: string; glyph: string }[] = [
  { id: 'filters', label: 'Filters', glyph: '◉' },
  { id: 'adjust', label: 'Adjust', glyph: '☷' },
  { id: 'crop', label: 'Crop', glyph: '⌗' },
  { id: 'text', label: 'Text', glyph: 'T' },
  { id: 'stickers', label: 'Stickers', glyph: '☺' },
];
const videoTools: { id: MediaTool; label: string; glyph: string }[] = [
  { id: 'trim', label: 'Trim', glyph: '✂' },
  { id: 'split', label: 'Split', glyph: 'Ⅱ' },
  { id: 'speed', label: 'Speed', glyph: '◷' },
  { id: 'music', label: 'Music', glyph: '♫' },
  { id: 'effects', label: 'Effects', glyph: '✧' },
];

export function EsogramMediaEditor({
  asset, mode, onClose, onRecipeChange, onRequestExport,
}: Props) {
  const [recipe, setRecipe] = useState(() => createDefaultRecipe(asset, mode));
  const previewImage = useImage(asset.kind === 'photo' ? asset.uri : null);
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 });
  const previewMatrix = useMemo(() => createPhotoColorMatrix(recipe), [recipe]);
  const videoPlayer = useVideoPlayer(asset.kind === 'video' ? asset.uri : null, player => {
    player.loop = true;
    player.muted = true;
    player.play();
  });
  const [activeTool, setActiveTool] = useState<MediaTool>(
    asset.kind === 'photo' ? 'filters' : 'trim',
  );
  const [selectedFilter, setSelectedFilter] = useState<MediaFilter>('original');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const tools = asset.kind === 'photo' ? photoTools : videoTools;
  const durationLabel = useMemo(() => {
    const seconds = Math.max(0, Math.round((asset.durationMs ?? 0) / 1000));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }, [asset.durationMs]);

  const update = (patch: Partial<MediaEditRecipe>) => {
    setRecipe(current => {
      const next = { ...current, ...patch };
      onRecipeChange?.(next);
      return next;
    });
  };

  const runExport = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      if (asset.kind === 'photo') {
        const output = await exportPhoto(asset, recipe);
        await onRequestExport?.(asset, recipe, output.uri);
      } else {
        await onRequestExport?.(asset, recipe);
      }
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Export failed. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  const chooseCrop = (cropPreset: CropPreset) => update({ cropPreset });

  const chooseFilter = (filter: MediaFilter) => {
    setSelectedFilter(filter);
    update({ filter });
  };

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" onPress={onClose} hitSlop={12}>
          <Text style={styles.headerAction}>Close</Text>
        </Pressable>
        <View style={styles.brand}>
          <Text style={styles.brandName}>esogram</Text>
          <Text style={styles.brandSub}>MEDIA STUDIO</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          style={styles.exportButton}
          onPress={runExport}
          disabled={exporting}
        >
          {exporting ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={styles.exportText}>Export</Text>}
        </Pressable>
      </View>

      <View style={styles.previewWrap} onLayout={({ nativeEvent }) => setPreviewSize({ width: nativeEvent.layout.width, height: nativeEvent.layout.height })}>
        {asset.kind === 'photo' ? (
          <Canvas style={styles.preview}>
            {previewImage && previewSize.width > 0 && previewSize.height > 0 ? (
              <SkiaImage x={0} y={0} width={previewSize.width} height={previewSize.height} image={previewImage} fit="contain">
                <ColorMatrix matrix={previewMatrix} />
              </SkiaImage>
            ) : null}
          </Canvas>
        ) : (
          <VideoView player={videoPlayer} style={styles.preview} contentFit="contain" nativeControls={false} />
        )}
      </View>

      {asset.kind === 'video' && (
        <View style={styles.timeline}>
          <View style={styles.timelineTop}>
            <Text style={styles.sectionLabel}>TIMELINE</Text>
            <Text style={styles.duration}>{durationLabel}</Text>
          </View>
          <View style={styles.filmstrip}>
            {Array.from({ length: 8 }, (_, index) => (
              <View key={index} style={[styles.frame, index === 3 && styles.frameActive]} />
            ))}
          </View>
          <View style={styles.audioTrack}>
            <Text style={styles.audioTrackText}>♫  Add music</Text>
          </View>
        </View>
      )}

      <View style={styles.toolPanel}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.toolRow}>
          {tools.map(tool => (
            <Pressable
              key={tool.id}
              accessibilityRole="button"
              accessibilityState={{ selected: activeTool === tool.id }}
              onPress={() => setActiveTool(tool.id)}
              style={[styles.tool, activeTool === tool.id && styles.toolActive]}
            >
              <Text style={[styles.toolGlyph, activeTool === tool.id && styles.toolTextActive]}>{tool.glyph}</Text>
              <Text style={[styles.toolLabel, activeTool === tool.id && styles.toolTextActive]}>{tool.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {activeTool === 'filters' && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            {filters.map(filter => (
              <Pressable key={filter.id} onPress={() => chooseFilter(filter.id)} style={styles.filterChoice}>
                <View style={[styles.filterSwatch, selectedFilter === filter.id && styles.filterSelected]}>
                  <View style={styles.filterInner} />
                </View>
                <Text style={[styles.filterLabel, selectedFilter === filter.id && styles.toolTextActive]}>{filter.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
        {activeTool === 'filters' && (
          <View style={styles.filterIntensity}>
            <Text style={styles.infoText}>Filter intensity</Text>
            <Pressable onPress={() => update({ filterIntensity: Math.max(0, recipe.filterIntensity - 5) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>−</Text></Pressable>
            <Text style={styles.adjustValue}>{recipe.filterIntensity}%</Text>
            <Pressable onPress={() => update({ filterIntensity: Math.min(100, recipe.filterIntensity + 5) })} style={styles.adjustButton}><Text style={styles.adjustButtonText}>+</Text></Pressable>
          </View>
        )}
        {activeTool === 'crop' && (
          <View style={styles.infoPanel}>
            <Text style={styles.infoText}>Crop ratio</Text>
            <View style={styles.cropRow}>
              {([['original', 'Original'], ['square', '1:1'], ['portrait', '4:5'], ['story', '9:16']] as [CropPreset, string][]).map(([id, label]) => (
                <Pressable key={id} onPress={() => chooseCrop(id)} style={[styles.cropButton, recipe.cropPreset === id && styles.cropButtonActive]}>
                  <Text style={[styles.cropButtonText, recipe.cropPreset === id && styles.toolTextActive]}>{label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.cropRow}>
              <Pressable onPress={() => update({ rotation: ((recipe.rotation + 270) % 360) as 0 | 90 | 180 | 270 })} style={styles.cropButton}><Text style={styles.cropButtonText}>↶ Rotate left</Text></Pressable>
              <Pressable onPress={() => update({ rotation: ((recipe.rotation + 90) % 360) as 0 | 90 | 180 | 270 })} style={styles.cropButton}><Text style={styles.cropButtonText}>↻ Rotate right</Text></Pressable>
            </View>
          </View>
        )}
        {activeTool === 'adjust' && (
          <View style={styles.infoPanel}>
            <Text style={styles.infoText}>Adjustments are rendered into the exported JPEG by Skia.</Text>
            {([
              ['Brightness', 'brightness'],
              ['Contrast', 'contrast'],
              ['Saturation', 'saturation'],
            ] as const).map(([label, key]) => (
              <View key={key} style={styles.adjustControl}>
                <Text style={styles.adjustLabel}>{label}</Text>
                <Pressable accessibilityRole="button" onPress={() => update(key === 'brightness' ? { brightness: Math.max(-100, recipe.brightness - 5) } : key === 'contrast' ? { contrast: Math.max(-100, recipe.contrast - 5) } : { saturation: Math.max(-100, recipe.saturation - 5) })} style={styles.adjustButton}>
                  <Text style={styles.adjustButtonText}>−</Text>
                </Pressable>
                <Text style={styles.adjustValue}>{recipe[key]}</Text>
                <Pressable accessibilityRole="button" onPress={() => update(key === 'brightness' ? { brightness: Math.min(100, recipe.brightness + 5) } : key === 'contrast' ? { contrast: Math.min(100, recipe.contrast + 5) } : { saturation: Math.min(100, recipe.saturation + 5) })} style={styles.adjustButton}>
                  <Text style={styles.adjustButtonText}>+</Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}
        {activeTool !== 'filters' && activeTool !== 'adjust' && activeTool !== 'crop' && (
          <View style={styles.infoPanel}>
            <Text style={styles.infoText}>{toolDescription(activeTool)}</Text>
          </View>
        )}
      </View>
      {exportError ? <Text style={styles.exportError}>{exportError}</Text> : null}
      <View style={styles.footer}>
        <Text style={styles.footerHint}>{mode.toUpperCase()} · {asset.kind.toUpperCase()}</Text>
        <Text style={styles.footerHint}>Edits stay in your draft until exported</Text>
      </View>
    </View>
  );
}

function toolDescription(tool: MediaTool) {
  const descriptions: Record<MediaTool, string> = {
    filters: 'Choose a look for your media.',
    adjust: 'Fine-tune brightness, contrast and saturation.',
    crop: 'Crop and rotate your photo.',
    text: 'Add text overlays to your creation.',
    stickers: 'Add stickers and expressive graphics.',
    trim: 'Set the in and out points of your clip.',
    split: 'Split a clip into separate timeline segments.',
    speed: 'Adjust playback speed.',
    music: 'Add a soundtrack and align it to your edit.',
    effects: 'Add visual effects and transitions.',
  };
  return descriptions[tool];
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.colors.background, paddingTop: 8 },
  header: { height: 58, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerAction: { color: theme.colors.text, fontSize: 14 },
  brand: { alignItems: 'center' },
  brandName: { color: theme.colors.text, fontSize: 18, fontWeight: '800', letterSpacing: -0.5 },
  brandSub: { color: theme.colors.muted, fontSize: 8, letterSpacing: 2, marginTop: 1 },
  exportButton: { backgroundColor: theme.colors.violet, borderRadius: 18, paddingHorizontal: 17, paddingVertical: 9 },
  exportText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  previewWrap: { flex: 1, minHeight: 220, marginHorizontal: 12, marginTop: 6, marginBottom: 10, borderRadius: 18, overflow: 'hidden', backgroundColor: '#100D17', alignItems: 'center', justifyContent: 'center' },
  preview: { width: '100%', height: '100%' },
  videoPlaceholder: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center' },
  playGlyph: { color: '#FFFFFF', fontSize: 38 },
  videoHint: { color: theme.colors.muted, marginTop: 12, fontSize: 12 },
  duration: { color: theme.colors.muted, fontSize: 11, fontVariant: ['tabular-nums'] },
  timeline: { paddingHorizontal: 16, paddingBottom: 10 },
  timelineTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  sectionLabel: { color: theme.colors.muted, fontSize: 10, fontWeight: '700', letterSpacing: 1.4 },
  filmstrip: { flexDirection: 'row', height: 42, borderRadius: 8, overflow: 'hidden', backgroundColor: theme.colors.surfaceRaised },
  frame: { flex: 1, margin: 2, borderRadius: 4, backgroundColor: '#55445F' },
  frameActive: { borderWidth: 2, borderColor: theme.colors.violet, backgroundColor: '#8D5E9F' },
  audioTrack: { marginTop: 6, height: 25, borderRadius: 6, backgroundColor: '#39205B', justifyContent: 'center', paddingHorizontal: 10 },
  audioTrackText: { color: '#D9B9FF', fontSize: 10, fontWeight: '600' },
  toolPanel: { backgroundColor: theme.colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 10, paddingBottom: 8 },
  toolRow: { paddingHorizontal: 10, gap: 8 },
  tool: { width: 65, height: 60, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 5 },
  toolActive: { backgroundColor: theme.colors.surfaceRaised },
  toolGlyph: { color: theme.colors.text, fontSize: 20, fontWeight: '600' },
  toolLabel: { color: theme.colors.muted, fontSize: 10 },
  toolTextActive: { color: '#C69AFF' },
  filterRow: { paddingHorizontal: 14, paddingTop: 12, gap: 14 },
  filterChoice: { alignItems: 'center', width: 58, gap: 6 },
  filterSwatch: { width: 48, height: 48, borderRadius: 12, padding: 3, borderWidth: 1, borderColor: theme.colors.border },
  filterSelected: { borderWidth: 2, borderColor: theme.colors.violet },
  filterInner: { flex: 1, borderRadius: 8, backgroundColor: '#725B82' },
  filterLabel: { color: theme.colors.muted, fontSize: 10 },
  filterIntensity: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 12, paddingHorizontal: 18, paddingTop: 10 },
  infoPanel: { minHeight: 88, paddingHorizontal: 18, paddingTop: 12, gap: 8 },
  cropRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  cropButton: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  cropButtonActive: { borderColor: theme.colors.violet, backgroundColor: theme.colors.surfaceRaised },
  cropButtonText: { color: theme.colors.muted, fontSize: 11, fontWeight: '600' },
  exportError: { color: '#FF8A8A', paddingHorizontal: 18, fontSize: 11 },
  infoText: { color: theme.colors.muted, fontSize: 11 },
  adjustControl: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 34 },
  adjustLabel: { color: theme.colors.text, fontSize: 11, flex: 1 },
  adjustButton: { width: 30, height: 28, borderRadius: 8, backgroundColor: theme.colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  adjustButtonText: { color: theme.colors.text, fontSize: 18, fontWeight: '700' },
  adjustValue: { color: '#C69AFF', fontSize: 11, width: 34, textAlign: 'center', fontVariant: ['tabular-nums'] },
  footer: { paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', justifyContent: 'space-between' },
  footerHint: { color: theme.colors.muted, fontSize: 9, letterSpacing: 0.3 },
});
