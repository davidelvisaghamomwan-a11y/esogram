import { Ionicons } from '@expo/vector-icons';
import { useRef } from 'react';
import { FlatList, Platform, StyleSheet, Text, View, type ImageStyle } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { editorTemplateTileWidth, TOUCH_TARGET } from '@/lib/layout';
import { editorChromeColors as chrome } from '@/lib/theme';
import type { EditorClip, FilterName } from '@/src/types/create';
import { EditorSlidePreview } from './editorSheets';
import type { EditorTemplateChoice } from './templateApi';

export type EditorSheetMode = 'closed' | 'templates' | 'text' | 'stickers';
export type TemplatePreset = EditorTemplateChoice & { photoLook?: boolean };
export type MediaAssetItem = Pick<EditorClip, 'type' | 'uri'> & { thumbnail?: string };

type TemplateTile = { preset: TemplatePreset | null; key: string };

export function TemplateSelector({ presets, selectedId, asset, clipIndex, width, height, failed, busy, onSelect, onClose, renderLook }: {
  presets: TemplatePreset[];
  selectedId: string | null;
  asset: MediaAssetItem;
  clipIndex: number;
  width: number;
  height: number;
  failed: boolean;
  busy: boolean;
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
      <View style={styles.topArea}>
        <View pointerEvents="none" style={styles.handle} />
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Reset template" disabled={busy}
            onPress={() => onSelect(null)} style={styles.headerButton}>
            <View style={styles.resetCircle}>
              <Ionicons name="ban-outline" size={24} color="#8A8A8A" />
            </View>
          </Pressable>
          <Text accessibilityRole="header" style={styles.title}>Select template</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close templates"
            onPress={onClose} style={styles.headerButton}>
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>
      {failed ? <Text style={styles.status}>Some audio templates could not load.</Text> : null}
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
        renderItem={({ item: { preset } }) => {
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
                {preset ? (
                  <View style={styles.card}>
                    <View style={[StyleSheet.absoluteFill, styles.preview, look?.style]}>
                      <EditorSlidePreview uri={uri} video={asset.type === 'video'} />
                      {look?.tint ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: look.tint }]} /> : null}
                    </View>
                    {active ? <View style={styles.check}>
                      <Ionicons name="checkmark" size={12} color={chrome.onLight} />
                    </View> : null}
                  </View>
                ) : (
                  <View style={styles.noneCircle}>
                    <Ionicons name="ban-outline" size={26} color="#8A8A8A" />
                  </View>
                )}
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
  topArea: { backgroundColor: '#1F1F1F', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 7, paddingBottom: 4 },
  handle: { alignSelf: 'center', width: 34, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.30)' },
  header: { paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerButton: { width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  resetCircle: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#2F2F2F', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#FFFFFF', fontSize: 17, fontWeight: '600', flexShrink: 1, textAlign: 'center' },
  status: { color: '#EDEDED', fontSize: 13, paddingHorizontal: 14 },
  carousel: { flexGrow: 0 },
  tile: { gap: 5, alignItems: 'center' },
  ring: { alignSelf: 'stretch', aspectRatio: 4 / 5, padding: 2, borderWidth: 2, borderColor: 'transparent', borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  selected: { borderColor: '#FFFFFF' },
  card: { flex: 1, alignSelf: 'stretch', borderRadius: 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: chrome.control },
  noneCircle: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2F2F2F' },
  preview: { alignItems: 'center', justifyContent: 'center' },
  check: { position: 'absolute', right: 5, bottom: 5, width: 17, height: 17, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  label: { color: '#EDEDED', fontSize: 12, textAlign: 'center' },
  activeLabel: { color: '#EDEDED', fontWeight: '600' },
});
