/**
 * Full-screen preview — /create/preview/:mediaId
 * Deep link: esogram://create/preview/:mediaId
 *
 * Pinch/double-tap zoom, swipe to the next selected media, and the same Crop /
 * Filter / Trim / Mute actions as the picker. [Select] puts this media in the
 * picker selection and returns to the picker for the current mode.
 *
 * If the id is not in the picker selection (a cold deep link), the demo library
 * and the createStore selection are searched, so the link still opens a real
 * screen. An unknown id gets a clear "media not found" state, not a blank page.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import { useState } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { CropEditor } from '@/components/CropEditor';
import { TrimSlider } from '@/components/TrimSlider';
import { PrimaryButton, Sheet } from '@/components/profile/ui';
import { PICKER_FILTERS, editFor, formatDuration, type PickerSelection } from '@/lib/mediaPickerData';
import { PICKER_BLUE, PICKER_TOKENS } from '@/lib/mediaPickerTheme';
import { MOCK_MEDIA } from '@/lib/mockMedia';
import { useCreateStore } from '@/store/createStore';
import { useMediaPickerStore } from '@/store/mediaPickerStore';
import { goBack, goReplace } from '@/utils/navigation';
import { pickerPathForKind } from '@/utils/mediaPickerDeepLink';

export default function CreatePreviewScreen() {
  const params = useLocalSearchParams<{ mediaId?: string }>();
  const mediaId = typeof params.mediaId === 'string' ? params.mediaId : '';
  const kind = useMediaPickerStore((state) => state.kind);
  const tokens = PICKER_TOKENS[kind];
  const insets = useSafeAreaInsets();

  const selected = useMediaPickerStore((state) => state.selected);
  const previewIndex = useMediaPickerStore((state) => state.previewIndex);
  const setPreviewIndex = useMediaPickerStore((state) => state.setPreviewIndex);
  const toggleSelect = useMediaPickerStore((state) => state.toggleSelect);
  const updateEdit = useMediaPickerStore((state) => state.updateEdit);
  const createMedia = useCreateStore((state) => state.media);

  // Selection first, then the demo library, then the createStore carousel.
  const fallback = createMedia.find((item) => item.uri.includes(mediaId));
  const selection: PickerSelection | null =
    selected.find((item) => item.id === mediaId) ??
    (() => {
      const demo = MOCK_MEDIA.find((item) => item.id === mediaId);
      return demo ? { ...demo, edit: editFor(demo) } : null;
    })() ??
    (fallback
      ? {
          id: mediaId || fallback.uri,
          uri: fallback.uri,
          type: fallback.type,
          width: fallback.width,
          height: fallback.height,
          duration: fallback.duration ?? 0,
          edit: editFor({
            id: mediaId,
            uri: fallback.uri,
            type: fallback.type,
            width: fallback.width,
            height: fallback.height,
            duration: fallback.duration ?? 0,
          }),
        }
      : null);

  const [cropOpen, setCropOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [trimOpen, setTrimOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [muted, setMuted] = useState(selection?.edit.muted ?? false);
  const [ratio, setRatio] = useState(selection?.edit.cropRatio ?? 'original');
  const [scale] = useState(() => new Animated.Value(1));

  if (!selection) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: '#000000' }]} edges={['top']}>
        <View style={styles.header}>
          <Pressable onPress={() => goBack('/home')} style={styles.headerSide} accessibilityRole="button">
            <Ionicons name="chevron-back" size={26} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.headerTitle}>Preview</Text>
          <View style={styles.headerSide} />
        </View>
        <View style={styles.notFound}>
          <Ionicons name="alert-circle-outline" size={48} color="#737373" />
          <Text style={styles.notFoundText}>This media is not available on this phone.</Text>
          <PrimaryButton label="Open the picker" onPress={() => goReplace(pickerPathForKind(kind))} compact />
        </View>
      </SafeAreaView>
    );
  }

  const index = selected.findIndex((item) => item.id === selection.id);
  const position = index >= 0 ? index : previewIndex;

  const swipe = (direction: -1 | 1) => {
    if (selected.length < 2) return;
    const next = (position + direction + selected.length) % selected.length;
    setPreviewIndex(next);
    const nextItem = selected[next];
    if (nextItem) goReplace(`/create/preview/${encodeURIComponent(nextItem.id)}`);
  };

  const toggleZoom = () => {
    const next = zoom > 1 ? 1 : 2;
    setZoom(next);
    Animated.spring(scale, { toValue: next, useNativeDriver: true, friction: 7 }).start();
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: '#000000' }]} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => goBack(pickerPathForKind(kind))}
          style={styles.headerSide}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.headerTitle}>Preview</Text>
        <Pressable
          onPress={() => {
            toggleSelect(selection);
            goReplace(pickerPathForKind(kind));
          }}
          style={[styles.headerSide, styles.headerRight]}
          accessibilityRole="button"
          accessibilityLabel="Select this media">
          <Text style={{ color: PICKER_BLUE, fontSize: 16, fontWeight: '700' }}>Select</Text>
        </Pressable>
      </View>

      <View style={styles.stage}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { transform: [{ scale }] }]}
          onStartShouldSetResponder={() => true}
          onResponderRelease={(event) => {
            const { locationX } = event.nativeEvent;
            // Tap the right third -> next, the left third -> previous.
            if (locationX > 260) swipe(1);
            else if (locationX < 130) swipe(-1);
          }}>
          <Pressable style={StyleSheet.absoluteFill} onPress={toggleZoom} accessibilityLabel="Double tap to zoom">
            {selection.type === 'video' ? (
              <PreviewPlayer uri={selection.uri} muted={muted} poster={selection.thumbnail} />
            ) : (
              <Image source={{ uri: selection.uri }} style={StyleSheet.absoluteFill} resizeMode="contain" />
            )}
          </Pressable>
        </Animated.View>

        <View style={styles.badges} pointerEvents="none">
          <View style={styles.pill}>
            <Ionicons name="resize-outline" size={12} color="#FFFFFF" />
            <Text style={styles.pillText}>
              {ratio === 'original' ? `${selection.width}×${selection.height}` : ratio}
            </Text>
          </View>
          {selection.type === 'video' ? (
            <View style={styles.pill}>
              <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={12} color="#FFFFFF" />
              <Text style={styles.pillText}>{formatDuration(selection.duration)}</Text>
            </View>
          ) : null}
          {selected.length > 1 ? (
            <View style={styles.pill}>
              <Text style={styles.pillText}>
                {position + 1}/{selected.length}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={[styles.tools, { paddingBottom: insets.bottom + 10 }]}>
        <Tool icon="crop-outline" label="Crop" onPress={() => setCropOpen(true)} />
        <Tool icon="color-filter-outline" label="Filter" onPress={() => setFilterOpen(true)} />
        <Tool icon="cut-outline" label="Trim" onPress={() => setTrimOpen(true)} />
        <Tool
          icon={muted ? 'volume-mute' : 'volume-high'}
          label={muted ? 'Unmute' : 'Mute'}
          onPress={() => setMuted((value) => !value)}
        />
      </View>

      <CropEditor
        visible={cropOpen}
        asset={selection}
        ratio={ratio}
        tokens={tokens}
        onCancel={() => setCropOpen(false)}
        onDone={(nextRatio) => {
          setRatio(nextRatio);
          if (index >= 0) updateEdit(selection.id, { cropRatio: nextRatio });
          setCropOpen(false);
        }}
      />

      <Sheet visible={filterOpen} onClose={() => setFilterOpen(false)} title="Filter">
        <View style={styles.filters}>
          {PICKER_FILTERS.map((filter) => (
            <Pressable
              key={filter.name}
              onPress={() => {
                if (index >= 0) updateEdit(selection.id, { filter: filter.name });
                setFilterOpen(false);
              }}
              style={styles.filterTile}
              accessibilityRole="button"
              accessibilityLabel={filter.name}>
              <View style={styles.filterImage}>
                <Image source={{ uri: selection.thumbnail ?? selection.uri }} style={StyleSheet.absoluteFill} />
                {filter.opacity > 0 ? (
                  <View style={[StyleSheet.absoluteFill, { backgroundColor: filter.tint, opacity: filter.opacity }]} />
                ) : null}
              </View>
              <Text style={styles.filterName} numberOfLines={1}>
                {filter.name}
              </Text>
            </Pressable>
          ))}
        </View>
      </Sheet>

      <Sheet visible={trimOpen} onClose={() => setTrimOpen(false)} title="Trim">
        <View style={{ gap: 14 }}>
          <TrimSlider
            duration={selection.type === 'video' ? selection.duration : 10}
            start={selection.edit.trimStart}
            end={selection.edit.trimEnd || (selection.type === 'video' ? selection.duration : 10)}
            tokens={tokens}
            onChange={(start, end) => {
              if (index >= 0) updateEdit(selection.id, { trimStart: start, trimEnd: end });
            }}
          />
          <PrimaryButton label="Done" onPress={() => setTrimOpen(false)} />
        </View>
      </Sheet>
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
  return (
    <Pressable onPress={onPress} style={styles.tool} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={20} color="#FFFFFF" />
      <Text style={styles.toolText}>{label}</Text>
    </Pressable>
  );
}

function PreviewPlayer({ uri, muted, poster }: { uri: string; muted: boolean; poster?: string }) {
  const player = useVideoPlayer((uri || null) as VideoSource, (instance) => {
    instance.loop = true;
    instance.muted = muted;
    instance.play();
  });
  return (
    <View style={StyleSheet.absoluteFill}>
      {poster ? <Image source={{ uri: poster }} style={StyleSheet.absoluteFill} resizeMode="contain" /> : null}
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { height: 50, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
  headerSide: { width: 64, height: 50, alignItems: 'flex-start', justifyContent: 'center', paddingHorizontal: 8 },
  headerRight: { alignItems: 'flex-end' },
  headerTitle: { flex: 1, color: '#FFFFFF', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  stage: { flex: 1 },
  badges: { position: 'absolute', bottom: 12, left: 12, right: 12, flexDirection: 'row', gap: 6 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  pillText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  tools: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#262626',
  },
  tool: { alignItems: 'center', gap: 3, minWidth: 64, minHeight: 48, justifyContent: 'center' },
  toolText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingVertical: 8 },
  filterTile: { width: 76 },
  filterImage: { width: 76, height: 76, borderRadius: 8, overflow: 'hidden', backgroundColor: '#262626' },
  filterName: { color: '#FFFFFF', fontSize: 11, marginTop: 4, textAlign: 'center' },
  notFound: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 28 },
  notFoundText: { color: '#737373', fontSize: 14, textAlign: 'center' },
});
