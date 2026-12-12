/**
 * Edit step — /create/edit (esogram://create/edit)
 *
 * Back  -> /create/select (selection is still in the store)
 * Next  -> /create/caption
 * Draft -> store.createStore.saveDraft() (AsyncStorage) then /profile
 *
 * Filters are drawn as a translucent overlay and the sliders are overlays too,
 * so the preview updates on every change without re-encoding the file.
 */
import { Ionicons } from '@expo/vector-icons';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useCreateStore } from '@/store/createStore';
import { FilterOverlay } from '@/components/filters/FilteredLayer';
import { FilterTray } from '@/components/filters/FilterTray';
import { IntensitySlider } from '@/components/filters/IntensitySlider';
import { FILTER_SAMPLE_MEDIA } from '@/config/filters';
import { filterStyle, scaleParams } from '@/lib/filters';
import { useFilterStore } from '@/store/filterStore';
import { CreateMediaView } from '@/components/create/CreateMediaView';
import { CreateHeader, Slider } from '@/components/create/ui';
import { PhotoOverlay, type PhotoOverlayItem } from '@/components/create/PhotoOverlay';
import { Notice, PrimaryButton, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack, goReplace } from '@/utils/navigation';
import { useProfileStore } from '@/store/profileStore';

// Sticker groups. Each sticker is one emoji, laid on the photo like text.
const STICKER_GROUPS: { label: string; items: string[] }[] = [
  {
    label: 'Faces',
    items: ['😀', '😎', '🥳', '😍', '🤩', '😂', '😭', '😴', '🤔', '😇', '🥺', '😤', '🤯', '🫶'],
  },
  {
    label: 'Hands',
    items: ['👍', '👏', '🙌', '🤝', '✌️', '🤞', '👊', '🙏', '💪', '👋', '🤟', '☝️'],
  },
  {
    label: 'Hearts',
    items: ['❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💖', '💘', '💯', '💫'],
  },
  {
    label: 'Nature',
    items: ['🌍', '🌴', '🌵', '🌸', '🌻', '🌙', '⭐', '☀️', '🌈', '🔥', '❄️', '🍃', '🌊', '🦋'],
  },
  {
    label: 'Food',
    items: ['☕', '🍕', '🍔', '🍟', '🍩', '🍰', '🍦', '🍹', '🍿', '🍎', '🥑', '🍫'],
  },
  {
    label: 'Things',
    items: ['🎧', '🎤', '🎸', '🎉', '🎁', '📸', '📍', '✈️', '🚀', '⚽', '🏆', '💎', '🕶️', '📱'],
  },
  {
    label: 'Symbols',
    items: ['✨', '✅', '❗', '💥', '🔔', '♻️', '🔱', '🆒', '🈶', '💤', '⚡', '🎯'],
  },
];

let overlayCount = 0;

/** One id per overlay, so two fast taps never share an id. */
function nextOverlayId(kind: 'text' | 'sticker'): string {
  overlayCount += 1;
  return `${kind}-${Date.now()}-${overlayCount}`;
}

const CROPS: { label: string; ratio: number }[] = [
  // Zero keeps the original aspect ratio.
  { label: 'Portrait 4:5', ratio: 4 / 5 },
  { label: 'Square 1:1', ratio: 1 },
  { label: 'Landscape 16:9', ratio: 16 / 9 },
  { label: 'Original', ratio: 0 },
];

/**
 * An edit of a post that already exists starts at the caption page: the photo
 * is on the server, so there is nothing to pick. Old /create/edit?postId links
 * come here too, so they never land on the empty picker.
 */
export default function CreateEditScreen() {
  const params = useLocalSearchParams<{ postId?: string }>();
  if (params.postId) {
    return (
      <Redirect
        href={`/create/caption?postId=${encodeURIComponent(String(params.postId))}` as never}
      />
    );
  }
  return <CreateEditBody />;
}

function CreateEditBody() {
  const theme = useTheme();
  const { height, mediaWidth, gutter } = useLayout();
  const router = useRouter();
  const params = useLocalSearchParams<{ filter?: string; intensity?: string; uri?: string }>();
  const me = useProfileStore((state) => state.me);

  // The filter tray shares one store with stories and reels.
  const postFilters = useFilterStore((state) => state.postFilters);
  const selectedFilterId = useFilterStore((state) => state.selectedFilter);
  const filterIntensity = useFilterStore((state) => state.intensity);
  const applyFilter = useFilterStore((state) => state.applyFilter);
  const setFilterIntensity = useFilterStore((state) => state.setIntensity);
  const activeFilter = postFilters.find((item) => item.id === selectedFilterId) ?? postFilters[0];
  const postParams = scaleParams(
    activeFilter?.params ?? {
      brightness: 1,
      contrast: 1,
      saturation: 1,
      warmth: 0,
      vignette: 0,
      grain: 0,
      fade: 0,
      sepia: 0,
      grayscale: 0,
      tintColor: '#FFFFFF',
      tintIntensity: 0,
    },
    filterIntensity
  );

  useEffect(() => {
    if (typeof params.filter !== 'string' || !params.filter) return;
    const value = Number(params.intensity);
    applyFilter(params.filter, Number.isFinite(value) ? value : 1);
  }, [applyFilter, params.filter, params.intensity]);
  const media = useCreateStore((state) => state.media);
  const activeIndex = useCreateStore((state) => state.activeIndex);
  const adjustments = useCreateStore((state) => state.adjustments);
  const setActiveIndex = useCreateStore((state) => state.setActiveIndex);
  const setFilter = useCreateStore((state) => state.setFilter);
  const setAdjustment = useCreateStore((state) => state.setAdjustment);
  const resetAdjustments = useCreateStore((state) => state.resetAdjustments);
  const applyEditsToAll = useCreateStore((state) => state.applyEditsToAll);
  const saveDraft = useCreateStore((state) => state.saveDraft);
  const { notice, show } = useNotice();

  const [toolsTab, setToolsTab] = useState<'filter' | 'edit'>('filter');
  const setPhotoGeometry = useCreateStore((state) => state.setPhotoGeometry);
  const [texts, setTexts] = useState<PhotoOverlayItem[]>([]);
  const [stickers, setStickers] = useState<PhotoOverlayItem[]>([]);
  const [textSheet, setTextSheet] = useState(false);
  const [stickerSheet, setStickerSheet] = useState(false);
  const [cropSheet, setCropSheet] = useState(false);
  const [draftText, setDraftText] = useState('');
  // The text being written again after a tap, and the box the finger picked.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const current = media[activeIndex];
  const cropRatio = current?.cropRatio ?? 0;
  const rotation = current?.rotation ?? 0;
  const turned = rotation % 180 !== 0;
  const fileRatio = current?.width && current.height ? current.width / current.height : 4 / 5;
  const frameRatio = cropRatio || (turned ? 1 / fileRatio : fileRatio);
  const previewHeight = Math.min(height * 0.48, mediaWidth / frameRatio);
  const previewWidth = Math.min(mediaWidth, previewHeight * frameRatio);

  const brightnessOverlay = useMemo(() => {
    const value = adjustments.brightness;
    if (!value) return null;
    return value > 0 ? `rgba(255,255,255,${(value / 100) * 0.45})` : `rgba(0,0,0,${(-value / 100) * 0.55})`;
  }, [adjustments.brightness]);

  const warmthOverlay = adjustments.warmth
    ? adjustments.warmth > 0
      ? `rgba(255,150,60,${(adjustments.warmth / 100) * 0.3})`
      : `rgba(80,160,255,${(-adjustments.warmth / 100) * 0.3})`
    : null;

  const vignette = adjustments.vignette > 0 ? `rgba(0,0,0,${(adjustments.vignette / 100) * 0.55})` : null;

  if (!current) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <CreateHeader title="Edit" onBack={() => goBack('/create/select')} />
        <View style={styles.empty}>
          <Text style={{ color: theme.textMuted }}>Pick a photo first.</Text>
          <PrimaryButton label="Choose photo" onPress={() => go('/create/post/picker')} />
        </View>
      </SafeAreaView>
    );
  }

  const patchText = (id: string, patch: Partial<Pick<PhotoOverlayItem, 'x' | 'y' | 'scale'>>) =>
    setTexts((list) => list.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  const patchSticker = (id: string, patch: Partial<Pick<PhotoOverlayItem, 'x' | 'y' | 'scale'>>) =>
    setStickers((list) => list.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  /** A tap on a word opens it again, with its own words in the field. */
  const editText = (id: string) => {
    const found = texts.find((item) => item.id === id);
    if (!found) return;
    setSelectedId(id);
    setEditingId(id);
    setDraftText(found.text);
    setTextSheet(true);
  };

  const closeTextSheet = () => {
    setTextSheet(false);
    setEditingId(null);
    setDraftText('');
  };

  /** The selected word or sticker, or null when nothing is picked. */
  const selectedText = texts.find((item) => item.id === selectedId) ?? null;
  const selectedSticker = stickers.find((item) => item.id === selectedId) ?? null;

  /** Remove the picked word or sticker from the photo. */
  const deleteSelected = () => {
    if (!selectedId) return;
    setTexts((list) => list.filter((item) => item.id !== selectedId));
    setStickers((list) => list.filter((item) => item.id !== selectedId));
    if (editingId === selectedId) closeTextSheet();
    setSelectedId(null);
  };

  const addText = () => {
    const value = draftText.trim();
    if (!value) return;
    if (editingId) {
      setTexts((list) => list.map((item) => (item.id === editingId ? { ...item, text: value } : item)));
    } else {
      const id = nextOverlayId('text');
      setTexts((list) => [
        ...list,
        { id, text: value, x: 0.12, y: 0.18 + Math.min(list.length, 5) * 0.1, scale: 1 },
      ]);
      setSelectedId(id);
    }
    setDraftText('');
    setEditingId(null);
    setTextSheet(false);
  };

  const saveDraftAndLeave = () => {
    saveDraft();
    show('Saved to Drafts');
    setTimeout(() => goReplace(`/profile/${me}`), 700);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
      <View style={{ width: mediaWidth, alignSelf: 'center', flex: 1 }}>
      <CreateHeader
        title="Edit"
        onBack={() => goBack('/create/select')}
        right={
          <Pressable
            onPress={() => router.push('/create/caption')}
            style={styles.headerAction}
            accessibilityRole="button"
            accessibilityLabel="Next">
            <Text style={[styles.headerActionText, { color: theme.accent }]}>Next</Text>
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        {/* Preview with filter tint, slider overlays, text and stickers */}
        <View style={[styles.previewWrap, { width: previewWidth, height: previewHeight, backgroundColor: theme.mediaBackground }]}>
          {current.type === 'video' ? <CreateMediaView asset={current} playVideo /> : (
            <View style={[styles.imageLayer, filterStyle(postParams), {
              width: turned ? previewHeight : previewWidth,
              height: turned ? previewWidth : previewHeight,
              transform: [{ rotate: `${rotation}deg` }],
            }]}>
              <CreateMediaView asset={current} />
            </View>
          )}
          {current.type === 'image' ? <FilterOverlay params={postParams} /> : null}
          {brightnessOverlay ? (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: brightnessOverlay }]} />
          ) : null}
          {warmthOverlay ? (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: warmthOverlay }]} />
          ) : null}
          {vignette ? (
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { borderWidth: 26, borderColor: vignette, borderRadius: 4 }]}
            />
          ) : null}

          {/* A tap on the photo clears the selection. */}
          {current.type === 'image' ? <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setSelectedId(null)}
            accessibilityLabel="Photo"
          /> : null}
          {texts.map((item) => (
            <PhotoOverlay
              key={item.id}
              item={item}
              width={previewWidth}
              height={previewHeight}
              fontSize={22}
              selected={selectedId === item.id}
              onSelect={setSelectedId}
              onTap={editText}
              onChange={patchText}
            />
          ))}
          {stickers.map((item) => (
            <PhotoOverlay
              key={item.id}
              item={item}
              width={previewWidth}
              height={previewHeight}
              fontSize={34}
              selected={selectedId === item.id}
              onSelect={setSelectedId}
              onTap={setSelectedId}
              onChange={patchSticker}
            />
          ))}

          {selectedText || selectedSticker ? (
            <Pressable
              onPress={deleteSelected}
              style={[styles.deleteBadge, { backgroundColor: theme.background, borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={selectedText ? 'Delete text' : 'Delete sticker'}>
              <Ionicons name="trash-outline" size={18} color="#E5484D" />
            </Pressable>
          ) : null}

          {media.length > 1 ? (
            <View style={styles.counter}>
              <Text style={styles.counterText}>
                {activeIndex + 1}/{media.length}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Swipe between carousel photos: the edit belongs to the open one */}
        {media.length > 1 ? (
          <FlatList
            horizontal
            data={media}
            keyExtractor={(item) => item.uri}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: gutter, gap: 8, paddingVertical: 10 }}
            renderItem={({ item, index }) => (
              <Pressable
                onPress={() => setActiveIndex(index)}
                style={[styles.thumb, { borderColor: index === activeIndex ? theme.accent : theme.border }]}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${item.type === 'video' ? 'video' : 'photo'} ${index + 1}`}>
                <CreateMediaView asset={item} />
              </Pressable>
            )}
          />
        ) : null}

        {/* Video playback uses the native controls above. Photo tools are per slide. */}
        {current.type === 'image' ? <>
        <View style={styles.toolTabs}>
          {(['filter', 'edit'] as const).map((item) => (
            <Pressable
              key={item}
              onPress={() => setToolsTab(item)}
              style={styles.toolTab}
              accessibilityRole="tab"
              accessibilityState={{ selected: toolsTab === item }}>
              <Text
                style={[
                  styles.toolTabText,
                  { color: toolsTab === item ? theme.text : theme.textMuted },
                ]}>
                {item === 'filter' ? 'Filter' : 'Edit'}
              </Text>
              <View
                style={[
                  styles.toolTabLine,
                  { backgroundColor: toolsTab === item ? theme.text : 'transparent' },
                ]}
              />
            </Pressable>
          ))}
        </View>

        {toolsTab === 'filter' ? (
          <View style={{ paddingBottom: 6 }}>
            {activeFilter && activeFilter.id !== 'original' ? (
              <View style={{ paddingHorizontal: gutter }}>
                <IntensitySlider
                  value={filterIntensity}
                  onChange={setFilterIntensity}
                  surface="post"
                />
              </View>
            ) : null}
            <FilterTray
              filters={postFilters}
              selectedId={activeFilter?.id ?? 'original'}
              intensity={filterIntensity}
              thumbUri={current.uri || FILTER_SAMPLE_MEDIA}
              surface="post"
              onSelect={(item) => {
                applyFilter(item.id);
                setFilter(item.name);
              }}
              onLongPress={(item) => void useFilterStore.getState().toggleFavorite(item.id)}
              onCreate={() => go(`/filters/create?uri=${encodeURIComponent(current.uri || FILTER_SAMPLE_MEDIA)}`)}
            />
          </View>
        ) : (
          <View style={{ paddingHorizontal: gutter }}>
            <Slider label="Brightness" value={adjustments.brightness} onChange={(v) => setAdjustment('brightness', v)} />
            <Slider label="Contrast" value={adjustments.contrast} onChange={(v) => setAdjustment('contrast', v)} />
            <Slider label="Saturation" value={adjustments.saturation} onChange={(v) => setAdjustment('saturation', v)} />
            <Slider label="Warmth" value={adjustments.warmth} onChange={(v) => setAdjustment('warmth', v)} />
            <Slider label="Highlights" value={adjustments.highlights} onChange={(v) => setAdjustment('highlights', v)} />
            <Slider label="Shadows" value={adjustments.shadows} onChange={(v) => setAdjustment('shadows', v)} />
            <Slider label="Vignette" value={adjustments.vignette} onChange={(v) => setAdjustment('vignette', v)} />
            <PrimaryButton label="Reset adjustments" variant="ghost" onPress={resetAdjustments} />
          </View>
        )}

        {(activeFilter?.id !== 'original' || Object.values(adjustments).some(Boolean) || texts.length > 0 || stickers.length > 0) ? (
          <Text style={{ color: theme.textMuted, paddingHorizontal: gutter, marginTop: 8 }}>
            Filters, adjustments, text and stickers are preview only.
          </Text>
        ) : null}

        {/* Bottom tools */}
        <View style={styles.toolsRow}>
          <Tool icon="crop-outline" label="Crop" onPress={() => setCropSheet(true)} />
          <Tool icon="refresh-outline" label="Rotate" onPress={() => setPhotoGeometry({ rotation: (rotation + 90) % 360 })} />
          <Tool icon="options-outline" label="Adjust" onPress={() => setToolsTab('edit')} />
          <Tool
            icon="text-outline"
            label="Text"
            onPress={() => {
              setEditingId(null);
              setDraftText('');
              setTextSheet(true);
            }}
          />
          <Tool icon="happy-outline" label="Sticker" onPress={() => setStickerSheet(true)} />
        </View>

        </> : null}
        <View style={{ paddingHorizontal: gutter }}>
          {current.type === 'image' && (selectedText || selectedSticker) ? (
            <PrimaryButton
              label={selectedText ? 'Delete text' : 'Delete sticker'}
              variant="secondary"
              onPress={deleteSelected}
            />
          ) : null}

          {current.type === 'image' && media.filter((item) => item.type === 'image').length > 1 ? (
            <>
              <PrimaryButton
                label="Apply to all photos"
                variant="secondary"
                onPress={() => {
                  applyEditsToAll();
                  show('Edits applied to all photos');
                }}
              />
              <View style={{ height: 8 }} />
            </>
          ) : null}
          <PrimaryButton label="Save as draft" variant="secondary" onPress={saveDraftAndLeave} />
        </View>
      </ScrollView>

      {/* Text overlay. Sheet lifts the field above the keyboard. */}
      <Sheet
        visible={textSheet}
        onClose={closeTextSheet}
        title={editingId ? 'Edit text' : 'Add text'}>
        <TextInput
          value={draftText}
          onChangeText={setDraftText}
          placeholder="Type something…"
          placeholderTextColor={theme.textMuted}
          style={[styles.textInput, { color: theme.text, borderColor: theme.border }]}
          autoFocus
          onSubmitEditing={addText}
          returnKeyType="done"
        />
        <PrimaryButton label={editingId ? 'Save text' : 'Add text'} onPress={addText} />
        {editingId ? (
          <>
            <View style={{ height: 8 }} />
            <PrimaryButton
              label="Delete text"
              variant="ghost"
              onPress={() => {
                const id = editingId;
                setTexts((list) => list.filter((item) => item.id !== id));
                setSelectedId(null);
                closeTextSheet();
              }}
            />
          </>
        ) : null}
      </Sheet>

      <Sheet visible={stickerSheet} onClose={() => setStickerSheet(false)} title="Stickers">
        {STICKER_GROUPS.map((group) => (
          <View key={group.label} style={{ paddingBottom: 6 }}>
            <Text style={[styles.stickerGroupLabel, { color: theme.textMuted }]}>{group.label}</Text>
            <View style={styles.stickerGrid}>
              {group.items.map((sticker) => (
                <Pressable
                  key={sticker}
                  onPress={() => {
                    const id = nextOverlayId('sticker');
                    setStickers((list) => [
                      ...list,
                      { id, text: sticker, x: 0.15, y: 0.55 + Math.min(list.length, 4) * 0.08, scale: 1 },
                    ]);
                    setSelectedId(id);
                    setStickerSheet(false);
                  }}
                  style={styles.stickerButton}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${sticker}`}>
                  <Text style={styles.sticker}>{sticker}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))}
      </Sheet>

      <Sheet visible={cropSheet} onClose={() => setCropSheet(false)} title="Crop">
        {CROPS.map((item) => (
          <Pressable
            key={item.label}
            onPress={() => {
              setPhotoGeometry({ cropRatio: item.ratio });
              setCropSheet(false);
            }}
            style={[styles.cropRow, { borderBottomColor: theme.border }]}
            accessibilityRole="button">
            <Text style={{ color: theme.text, fontSize: 15 }}>{item.label}</Text>
            {cropRatio === item.ratio ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : null}
          </Pressable>
        ))}
      </Sheet>

      <Notice message={notice} />
      </View>
    </SafeAreaView>
  );
}

function Tool({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} style={styles.tool} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={24} color={theme.text} />
      <Text style={[styles.toolLabel, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerAction: { paddingHorizontal: 14, paddingVertical: 10 },
  headerActionText: { fontSize: 15, fontWeight: '700' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  previewWrap: { overflow: 'hidden', alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  imageLayer: { position: 'absolute' },
  counter: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  counterText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  thumb: { width: 56, height: 56, borderRadius: 6, borderWidth: 2, overflow: 'hidden' },
  toolTabs: { flexDirection: 'row', marginTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#DDDDDD' },
  toolTab: { flex: 1, alignItems: 'center', paddingTop: 12 },
  toolTabText: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  toolTabLine: { height: 2, width: '100%', marginTop: 8 },
  filterItem: { alignItems: 'center', width: 72 },
  filterThumbWrap: { width: 62, height: 62, borderRadius: 8, borderWidth: 2, overflow: 'hidden' },
  filterThumb: { width: '100%', height: '100%' },
  filterLabel: { fontSize: 11, marginTop: 5 },
  toolsRow: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 14 },
  tool: { alignItems: 'center', gap: 4, paddingHorizontal: 6 },
  toolLabel: { fontSize: 11 },
  textInput: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  stickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 12 },
  stickerButton: { width: 60, height: 60, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  sticker: { fontSize: 32 },
  stickerGroupLabel: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  deleteBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cropRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
});
