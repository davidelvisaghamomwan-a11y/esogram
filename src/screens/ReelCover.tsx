/**
 * Esogram REEL — ADD COVER Page (inside the Reel Flow).
 * Opened from the Add cover row on ReelShare.
 *
 *   ┌──────────────────────────────────┐
 *   │ <        Add Cover          Done │  white top bar, blue Done
 *   ├──────────────────────────────────┤
 *   │   ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐   │
 *   │   │      [ Cover ]           │   │  EMPTY user video placeholder:
 *   │   │       (camera)           │   │  light gray, dashed outer border.
 *   │   │ USER VIDEO WILL GO HERE  │   │  User's video/frame/photo when
 *   │   │        - EMPTY           │   │  picked. Drag + pinch to move/zoom
 *   │   │ Select a thumbnail...    │   │  the cover in the big box.
 *   │   └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘   │
 *   │ [0:00][0:03][0:06][0:09][0:12]   │  EMPTY gray frames when no video.
 *   │                                  │  Real user's video frames when present.
 *   │ [🖼 Add from Gallery] [▶ Use Current Frame]  gray / light blue
 *   │ [             Done             ]│  blue full width
 *   └──────────────────────────────────┘
 *
 * No demo cover: cover is EMPTY until the user picks a frame or a photo.
 * Picked covers save to draft.cover at once, so Back and Done both keep it.
 * Cover only changes the thumbnail; it never changes the video.
 */
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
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
import { useLayout } from '@/lib/layout';
import { useNotificationStore } from '@/store/notificationStore';
import { peekReelDraft, updateReelDraft } from '../navigation/reelDraft';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const GRAY = '#9CA3AF';
const LINE = '#E5E5E5';
const BLUE = '#0095F6';
const ICON_BLUE = '#2196F3';
const BOX_BG = '#F3F4F6';
const BOX_BORDER = '#D1D5DB';
const BADGE_BG = '#A8A8A8';
const GALLERY_BG = '#F2F2F2';
const CURRENT_BG = '#E3F2FD';
const FRAME_TIMES = [0, 3, 6, 9, 12];

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

function frameLabel(seconds: number): string {
  return `0:${String(seconds).padStart(2, '0')}`;
}

export default function ReelCover() {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH, gutter, tablet, touchTarget } = useLayout();
  const boxHeight = tablet ? Math.min(460, Math.max(300, winH * 0.45)) : Math.min(340, Math.max(220, winH * 0.4));
  const pageMax = tablet ? Math.min(winW, 760) : winW;
  const draft = peekReelDraft();
  const video = draft.video;
  const duration = draft.duration || 15;

  // Cover is EMPTY until the user picks a frame or a photo.
  const [cover, setCover] = useState<string | null>(draft.cover);
  // Frame index shown with the blue border. Starts at 0:00, cover stays empty.
  const [selectedFrame, setSelectedFrame] = useState<number>(0);
  const [frames, setFrames] = useState<(string | null)[]>(() => FRAME_TIMES.map(() => null));

  // Cover position inside the big box (drag + pinch).
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [scale, setScale] = useState(1);
  const gesture = useRef({
    x: 0,
    y: 0,
    scale: 1,
    startX: 0,
    startY: 0,
    startScale: 1,
    pinchDistance: 0,
  });

  // Real frames from the user's own video only. No stock images.
  useEffect(() => {
    let active = true;
    if (!video) {
      setFrames(FRAME_TIMES.map(() => null));
      return;
    }
    void (async () => {
      const out: (string | null)[] = [];
      for (const seconds of FRAME_TIMES) {
        if (seconds >= Math.max(1, duration) && seconds > 0) {
          out.push(null);
          continue;
        }
        try {
          const result = await VideoThumbnails.getThumbnailAsync(video, {
            time: Math.min(seconds * 1000, Math.max(0, duration * 1000 - 100)),
          });
          out.push(result.uri);
        } catch {
          out.push(null);
        }
      }
      if (active) setFrames(out);
    })();
    return () => {
      active = false;
    };
  }, [video, duration]);

  const currentFrameUri = useMemo(
    () => (selectedFrame >= 0 ? frames[selectedFrame] ?? null : null),
    [frames, selectedFrame],
  );

  const resetTransform = () => {
    setOffset({ x: 0, y: 0 });
    setScale(1);
    gesture.current = { ...gesture.current, x: 0, y: 0, scale: 1 };
  };

  const saveCover = (uri: string | null) => {
    setCover(uri);
    updateReelDraft({ cover: uri });
  };

  const selectFrame = (index: number) => {
    setSelectedFrame(index);
    resetTransform();
    const uri = frames[index];
    if (!uri) return; // Empty gray frame (no user video yet). Nothing to save.
    saveCover(uri);
    flash(`Cover set to ${frameLabel(FRAME_TIMES[index])}`);
  };

  const pickFromGallery = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        flash('Allow photo access to pick a cover.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.9,
      });
      if (result.canceled || !result.assets[0]) return;
      setSelectedFrame(-1);
      resetTransform();
      saveCover(result.assets[0].uri);
      flash('Cover set from gallery');
    } catch {
      flash('Could not open the gallery.');
    }
  };

  const useCurrentFrame = () => {
    // The frame showing in the big box right now becomes the saved cover.
    if (currentFrameUri) {
      saveCover(currentFrameUri);
      flash('Current frame saved as cover');
      return;
    }
    if (cover) {
      updateReelDraft({ cover });
      flash('Current cover saved');
      return;
    }
    flash('Pick a frame or a photo first.');
  };

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/reel/share' as never);
  };

  const onDone = () => {
    updateReelDraft({ cover });
    flash(cover ? 'Cover saved' : 'Cover cleared');
    onBack();
  };

  /* ---------------- Drag + pinch in the big cover box ---------------- */
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          const g = gesture.current;
          g.startX = g.x;
          g.startY = g.y;
          g.startScale = g.scale;
          const touches = event.nativeEvent.touches;
          if (touches.length >= 2) {
            const dx = touches[0].pageX - touches[1].pageX;
            const dy = touches[0].pageY - touches[1].pageY;
            g.pinchDistance = Math.max(1, Math.hypot(dx, dy));
          } else {
            g.pinchDistance = 0;
          }
        },
        onPanResponderMove: (event, state) => {
          const touches = event.nativeEvent.touches;
          const g = gesture.current;
          if (touches.length >= 2) {
            const dx = touches[0].pageX - touches[1].pageX;
            const dy = touches[0].pageY - touches[1].pageY;
            const distance = Math.max(1, Math.hypot(dx, dy));
            if (!g.pinchDistance) {
              g.pinchDistance = distance;
              g.startScale = g.scale;
              return;
            }
            const nextScale = Math.min(3, Math.max(1, g.startScale * (distance / g.pinchDistance)));
            g.scale = nextScale;
            setScale(nextScale);
            return;
          }
          const nx = Math.max(-140, Math.min(140, g.startX + state.dx));
          const ny = Math.max(-140, Math.min(140, g.startY + state.dy));
          g.x = nx;
          g.y = ny;
          setOffset({ x: nx, y: ny });
        },
        onPanResponderRelease: () => {
          gesture.current.pinchDistance = 0;
        },
      }),
    [],
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: Back, Add Cover, Done */}
      <View style={styles.topBar}>
        <Pressable style={[styles.topIcon, { minHeight: touchTarget }]} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to Share Reel">
          <Ionicons name="chevron-back" size={30} color={BLACK} />
        </Pressable>
        <Text style={styles.topTitle}>Add Cover</Text>
        <Pressable style={[styles.topDone, { minHeight: touchTarget }]} onPress={onDone} accessibilityRole="button" accessibilityLabel="Done, save cover">
          <Text style={styles.topDoneText}>Done</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingHorizontal: gutter, paddingBottom: insets.bottom + 28, maxWidth: pageMax, width: '100%', alignSelf: 'center' }]}
        showsVerticalScrollIndicator={false}>
        {/* Big cover box: empty placeholder, or the picked cover with drag + pinch */}
        <View style={styles.outerBox}>
          <View style={[styles.innerBox, { height: boxHeight }]} {...panResponder.panHandlers}>
            {cover ? (
              <Image
                source={{ uri: cover }}
                style={[
                  styles.coverImage,
                  { transform: [{ translateX: offset.x }, { translateY: offset.y }, { scale }] },
                ]}
                resizeMode="contain"
              />
            ) : (
              <View style={styles.emptyBox} pointerEvents="none">
                <View style={styles.cornerTL} />
                <View style={styles.cornerTR} />
                <View style={styles.cornerBL} />
                <View style={styles.cornerBR} />
                <View style={styles.coverBadge}>
                  <Ionicons name="crop-outline" size={16} color={WHITE} />
                  <Text style={styles.coverBadgeText}>Cover</Text>
                </View>
                <Ionicons name="camera-outline" size={62} color={BOX_BORDER} />
                <Text style={styles.emptyText}>{'USER VIDEO WILL\nGO HERE - EMPTY'}</Text>
                <Text style={styles.emptyHint}>Select a thumbnail for your reel</Text>
              </View>
            )}

            {cover ? (
              <View style={styles.coverBadgeOverlay} pointerEvents="none">
                <Ionicons name="crop-outline" size={16} color={WHITE} />
                <Text style={styles.coverBadgeText}>Cover</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Small frames: 0:00, 0:03, 0:06, 0:09, 0:12 (empty gray until user's video) */}
        <View style={styles.framesRow}>
          {FRAME_TIMES.map((seconds, index) => {
            const active = selectedFrame === index;
            const uri = frames[index];
            return (
              <Pressable
                key={seconds}
                style={styles.frameItem}
                onPress={() => selectFrame(index)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Frame ${frameLabel(seconds)}`}>
                <View style={[styles.frameBox, active ? styles.frameBoxActive : null]}>
                  {uri ? (
                    <Image source={{ uri }} style={styles.frameImage} resizeMode="cover" />
                  ) : (
                    <Ionicons name="image-outline" size={28} color="#B8B8B8" />
                  )}
                </View>
                <Text style={styles.frameTime}>{frameLabel(seconds)}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Actions: Add from Gallery (gray), Use Current Frame (light blue) */}
        <View style={styles.actionsRow}>
          <Pressable
            style={[styles.actionBtn, styles.galleryBtn]}
            onPress={() => void pickFromGallery()}
            accessibilityRole="button"
            accessibilityLabel="Add from Gallery">
            <Ionicons name="image-outline" size={22} color={BLACK} />
            <Text style={styles.galleryText}>Add from Gallery</Text>
          </Pressable>
          <Pressable
            style={[styles.actionBtn, styles.currentBtn]}
            onPress={useCurrentFrame}
            accessibilityRole="button"
            accessibilityLabel="Use Current Frame">
            <Ionicons name="play-circle-outline" size={22} color={ICON_BLUE} />
            <Text style={styles.currentText}>Use Current Frame</Text>
          </Pressable>
        </View>

        {/* Bottom Done */}
        <Pressable style={styles.doneBtn} onPress={onDone} accessibilityRole="button" accessibilityLabel="Done, save cover">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: WHITE },
  topBar: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  topIcon: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  topTitle: { flex: 1, textAlign: 'center', color: BLACK, fontSize: 22, fontFamily: fonts2026.sansBold },
  topDone: { minWidth: 60, height: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  topDoneText: { color: BLUE, fontSize: 19, fontFamily: fonts2026.sansSemiBold },
  content: { paddingHorizontal: 16, paddingBottom: 28 },
  outerBox: {
    marginTop: 8,
    borderRadius: 22,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: BOX_BORDER,
    padding: 14,
  },
  innerBox: {
    borderRadius: 18,
    backgroundColor: BOX_BG,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverImage: { width: '100%', height: '100%' },
  emptyBox: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 16 },
  cornerTL: { position: 'absolute', top: 14, left: 14, width: 18, height: 18, borderTopWidth: 2, borderLeftWidth: 2, borderColor: WHITE, borderTopLeftRadius: 4 },
  cornerTR: { position: 'absolute', top: 14, right: 14, width: 18, height: 18, borderTopWidth: 2, borderRightWidth: 2, borderColor: WHITE, borderTopRightRadius: 4 },
  cornerBL: { position: 'absolute', bottom: 14, left: 14, width: 18, height: 18, borderBottomWidth: 2, borderLeftWidth: 2, borderColor: WHITE, borderBottomLeftRadius: 4 },
  cornerBR: { position: 'absolute', bottom: 14, right: 14, width: 18, height: 18, borderBottomWidth: 2, borderRightWidth: 2, borderColor: WHITE, borderBottomRightRadius: 4 },
  coverBadge: {
    position: 'absolute',
    top: 22,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: BADGE_BG,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  coverBadgeOverlay: {
    position: 'absolute',
    top: 22,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  coverBadgeText: { color: WHITE, fontSize: 15, fontFamily: fonts2026.sansSemiBold },
  emptyText: {
    color: GRAY,
    fontSize: 19,
    lineHeight: 25,
    letterSpacing: 0.4,
    textAlign: 'center',
    fontFamily: fonts2026.sansMedium,
  },
  emptyHint: { color: '#C4C4C4', fontSize: 13, textAlign: 'center', fontFamily: fonts2026.sans },
  framesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 18,
  },
  frameItem: { alignItems: 'center', gap: 6, width: '19%' },
  frameBox: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 12,
    backgroundColor: BOX_BG,
    borderWidth: 2,
    borderColor: '#DADADA',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  frameBoxActive: { borderColor: BLUE },
  frameImage: { width: '100%', height: '100%' },
  frameTime: { color: '#8A8A8A', fontSize: 12, fontFamily: fonts2026.sansMedium },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 22 },
  actionBtn: {
    flex: 1,
    minHeight: 50,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 8,
  },
  galleryBtn: { backgroundColor: GALLERY_BG },
  galleryText: { color: BLACK, fontSize: 14, fontFamily: fonts2026.sansSemiBold },
  currentBtn: { backgroundColor: CURRENT_BG },
  currentText: { color: ICON_BLUE, fontSize: 13, fontFamily: fonts2026.sansSemiBold },
  doneBtn: {
    marginTop: 18,
    height: 54,
    borderRadius: 14,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: { color: WHITE, fontSize: 19, fontFamily: fonts2026.sansSemiBold },
});
