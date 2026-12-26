import { Ionicons } from '@expo/vector-icons';
import { useRef } from 'react';
import { FlatList, Platform, StyleSheet, Text, View, type ImageStyle } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { editorTemplateTileWidth, TOUCH_TARGET } from '@/lib/layout';
import { editorChromeColors as chrome, editorEffectColors } from '@/lib/theme';
import type { EditorClip, FilterName } from '@/src/types/create';
import { EditorSlidePreview } from './editorSheets';
import type { EditorTemplateChoice } from './templateApi';

export type EditorSheetMode = 'closed' | 'templates' | 'text' | 'stickers';
export type TemplatePreset = EditorTemplateChoice & { photoLook?: boolean; effectId?: string };
export type MediaAssetItem = Pick<EditorClip, 'type' | 'uri'> & { thumbnail?: string };

type TemplateTile = { preset: TemplatePreset | null; key: string };
const accents = [editorEffectColors.sunset, editorEffectColors.glow, editorEffectColors.neon, editorEffectColors.sparkle, editorEffectColors.blur];

export function TemplateSelector({ presets, selectedId, asset, clipIndex, width, height, failed, busy, photoBeat, beatApplied, onApplyBeat, onClearBeat, onSelect, onClose, renderLook }: {
  presets: TemplatePreset[];
  selectedId: string | null;
  asset: MediaAssetItem;
  clipIndex: number;
  width: number;
  height: number;
  failed: boolean;
  busy: boolean;
  photoBeat?: { active: boolean; loading: boolean; error: string | null; onPreview: () => void; onStop: () => void };
  beatApplied?: boolean;
  onApplyBeat?: () => void;
  onClearBeat?: () => void;
  onSelect: (preset: TemplatePreset | null) => void;
  onClose: () => void;
  renderLook: (name: FilterName, intensity: number) => { style: ImageStyle; tint?: string };
}) {
  const data: TemplateTile[] = [{ preset: null, key: 'none' }, ...presets.map((preset) => ({
    preset, key: `preset-${preset.id}`,
  }))];
  const tileWidth = editorTemplateTileWidth(width, height);
  const gap = 10;
  // Reopen at the selection, but do not scroll the rail when the user taps a tile.
  const selectedIndex = data.findIndex(({ preset }) => (preset?.id ?? null) === selectedId);
  const initialIndex = useRef(Math.max(0, selectedIndex));
  return (
    <>
      <View pointerEvents="none" style={styles.handle} />
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Reset template" disabled={busy}
          onPress={() => onSelect(null)} style={styles.headerButton}>
          <Ionicons name="ban-outline" size={25} color={chrome.text} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>Select template</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close templates"
          onPress={onClose} style={styles.headerButton}>
          <View style={styles.close}>
            <Ionicons name="close" size={21} color={chrome.text} />
          </View>
        </Pressable>
      </View>
      {failed ? <Text style={styles.status}>Some audio templates could not load.</Text> : null}
      {photoBeat ? (
        <View style={styles.photoBeatRow}>
          <Pressable accessibilityRole="button" disabled={busy || photoBeat.loading}
            accessibilityLabel={photoBeat.active ? 'Stop beat preview' : 'Preview photos to music beats'}
            onPress={photoBeat.active ? photoBeat.onStop : photoBeat.onPreview} style={styles.photoBeatButton}>
            <Text style={styles.photoBeatText}>{photoBeat.loading ? 'Analyzing sound…' : photoBeat.active ? 'Stop preview' : 'Preview to beat'}</Text>
          </Pressable>
          <Text style={styles.photoBeatHint}>{beatApplied ? 'Beat timing applied. Viewers can still swipe.' : 'Preview before applying to this post.'}</Text>
        </View>
      ) : null}
      {photoBeat && (onApplyBeat || onClearBeat) ? (
        <View style={styles.photoBeatRow}>
          {onApplyBeat ? <Pressable accessibilityRole="button" disabled={busy || photoBeat.loading} onPress={onApplyBeat} style={styles.photoBeatButton}>
            <Text style={styles.photoBeatText}>Apply beat timing</Text>
          </Pressable> : null}
          {onClearBeat ? <Pressable accessibilityRole="button" disabled={busy} onPress={onClearBeat} style={styles.photoBeatButton}>
            <Text style={styles.photoBeatText}>Remove beat timing</Text>
          </Pressable> : null}
        </View>
      ) : null}
      {photoBeat?.error ? <Text accessibilityRole="alert" style={styles.status}>{photoBeat.error}</Text> : null}
      <FlatList
        horizontal
        style={styles.carousel}
        data={data}
        extraData={selectedId}
        initialScrollIndex={Math.min(initialIndex.current, data.length - 1) || undefined}
        getItemLayout={(_data, index) => ({ length: tileWidth, offset: index * (tileWidth + gap), index })}
        keyExtractor={({ key }) => key}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 14, gap }}
        renderItem={({ item: { preset }, index }) => {
          const active = (preset?.id ?? null) === selectedId;
          const name = preset?.name ?? 'None';
          const artwork = preset?.artwork_url;
          const slot = preset?.structure.slots[preset.photoLook ? 0 : clipIndex];
          const uri = artwork ?? (asset.type === 'photo' ? asset.uri : asset.thumbnail);
          const look = !artwork && slot?.kind === asset.type ? renderLook(slot.filter, slot.intensity) : undefined;
          return (
            <Pressable accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: active }}
              {...(Platform.OS === 'web' ? { 'aria-pressed': active } : {})}
              disabled={busy} onPress={() => onSelect(preset)} style={[styles.tile, { width: tileWidth }]}>
              <View style={[styles.ring, active && styles.selected]}>
                <View style={styles.card}>
                  {preset ? (
                    <View style={[StyleSheet.absoluteFill, styles.preview, look?.style]}>
                      <EditorSlidePreview uri={uri} video={asset.type === 'video'} />
                      {look?.tint ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: look.tint }]} /> : null}
                    </View>
                  ) : <Ionicons name="ban-outline" size={29} color={chrome.muted} />}
                  {preset ? <View pointerEvents="none" style={styles.badge}>
                    {Platform.OS === 'web'
                      ? <Text style={[styles.badgeGlyph, { color: accents[(index - 1) % accents.length] }]}>✦</Text>
                      : <Ionicons name="sparkles" size={20} color={accents[(index - 1) % accents.length]} />}
                  </View> : null}
                  {active && preset ? <View style={styles.check}>
                    <Ionicons name="checkmark" size={12} color={chrome.onLight} />
                  </View> : null}
                </View>
              </View>
              <Text numberOfLines={2} style={[styles.label, active && styles.activeLabel]}>{name}</Text>
            </Pressable>
          );
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  handle: { alignSelf: 'center', width: 34, height: 4, borderRadius: 2, backgroundColor: chrome.handle },
  header: { marginHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerButton: { width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  close: { width: 30, height: 30, borderRadius: 15, backgroundColor: chrome.control, alignItems: 'center', justifyContent: 'center' },
  title: { color: chrome.text, fontSize: 17, fontWeight: '600', flexShrink: 1, textAlign: 'center' },
  status: { color: chrome.muted, fontSize: 13, paddingHorizontal: 14 },
  photoBeatRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 10 },
  photoBeatButton: { minHeight: TOUCH_TARGET, justifyContent: 'center' },
  photoBeatText: { color: chrome.text, fontSize: 13, fontWeight: '700' },
  photoBeatHint: { color: chrome.muted, fontSize: 12, flexShrink: 1 },
  carousel: { flexGrow: 0 },
  tile: { gap: 5, alignItems: 'center' },
  ring: { alignSelf: 'stretch', aspectRatio: 4 / 5, padding: 2, borderWidth: 2, borderColor: 'transparent', borderRadius: 12 },
  selected: { borderColor: chrome.text },
  card: { flex: 1, borderRadius: 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: chrome.control },
  preview: { alignItems: 'center', justifyContent: 'center' },
  check: { position: 'absolute', right: 5, bottom: 5, width: 17, height: 17, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: chrome.text },
  badge: { position: 'absolute', top: 5, right: 5, width: 30, height: 30, borderRadius: 15, backgroundColor: chrome.canvas, alignItems: 'center', justifyContent: 'center' },
  badgeGlyph: { fontSize: 20, fontWeight: '900' },
  label: { color: chrome.text, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  activeLabel: { color: chrome.text, fontWeight: '800' },
});
