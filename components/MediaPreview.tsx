/**
 * MediaPreview — the large 9:16 (Story/Reel) or 1:1 / 4:5 (Post) preview.
 *
 * What it shows:
 *   Photo -> the image, fit inside the box, with the crop ratio applied.
 *   Video -> muted auto-play loop, a mute button, the duration and a trim
 *            button, plus a scrub bar for the trimmed window.
 *   Nothing yet -> a hint that points at the grid.
 *
 * Gestures (all handled by the parent through props):
 *   Tap a thumb    -> fade + scale in with the new media.
 *   Swipe left/right -> next / previous media in the grid.
 *   Double tap     -> zoom in, double tap again -> back to fit.
 *
 * Controls drawn over the media: crop, filter, mute, trim, duration, and the
 * "1/3" carousel counter for a multi-pick.
 */
import { Ionicons } from '@expo/vector-icons';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  PICKER_FILTERS,
  formatDuration,
  previewAspect,
  type PickerKind,
  type PickerSelection,
} from '@/lib/mediaPickerData';
import type { PickerTokens } from '@/lib/mediaPickerTheme';

type Props = {
  kind: PickerKind;
  selection: PickerSelection | null;
  /** Box height, computed by the screen from the window height. */
  height: number;
  width: number;
  tokens: PickerTokens;
  /** 1-based position in the carousel, and the total. */
  position: number;
  total: number;
  onCrop: () => void;
  onFilter: () => void;
  onTrim: () => void;
  onMute: () => void;
  onBrowse: (direction: -1 | 1) => void;
  onOpenPreview: () => void;
  hint: string;
  onEmptyPress?: () => void;
};

export function MediaPreview({
  kind,
  selection,
  height,
  width,
  tokens,
  position,
  total,
  onCrop,
  onFilter,
  onTrim,
  onMute,
  onBrowse,
  onOpenPreview,
  hint,
  onEmptyPress,
}: Props) {
  // Fade + scale when the previewed media changes (tap, swipe, camera shot).
  const progress = useRef(new Animated.Value(0)).current;
  const zoom = useRef(new Animated.Value(1)).current;
  const [zoomed, setZoomed] = useState(false);
  const dragX = useRef(0);
  const lastTap = useRef(0);

  useEffect(() => {
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    zoom.setValue(1);
    setZoomed(false);
  }, [selection?.id, progress, zoom]);

  const swipe = (direction: -1 | 1) => {
    Animated.sequence([
      Animated.timing(progress, { toValue: 0.4, duration: 90, useNativeDriver: true }),
      Animated.timing(progress, { toValue: 1, duration: 120, useNativeDriver: true }),
    ]).start();
    onBrowse(direction);
  };

  const onTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 260) {
      // Double tap: zoom to 1.6 and back.
      const next = zoomed ? 1 : 1.6;
      setZoomed(!zoomed);
      Animated.spring(zoom, { toValue: next, useNativeDriver: true, friction: 7 }).start();
      lastTap.current = 0;
      return;
    }
    lastTap.current = now;
  };

  const ratio = previewAspect(kind, selection?.edit);
  // The box keeps the mode's ratio but never grows past the space the screen
  // gives it; a landscape photo is letterboxed, not stretched.
  const boxWidth = Math.min(width, height * ratio);
  const boxHeight = boxWidth / ratio;

  const filter = PICKER_FILTERS.find((item) => item.name === selection?.edit.filter) ?? PICKER_FILTERS[0];

  return (
    <View style={[styles.root, { height, backgroundColor: tokens.previewBackground }]}>
      {selection ? (
        <Animated.View
          style={[
            styles.box,
            {
              width: boxWidth,
              height: boxHeight,
              opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
              transform: [
                { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
              ],
            },
          ]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onTap}
            onLongPress={onOpenPreview}
            // Drag horizontally on the preview: left -> next, right -> previous.
            onTouchStart={(event) => {
              dragX.current = event.nativeEvent.pageX;
            }}
            onTouchEnd={(event) => {
              const dx = event.nativeEvent.pageX - dragX.current;
              if (Math.abs(dx) > 40) swipe(dx < 0 ? 1 : -1);
            }}
            accessibilityRole="button"
            accessibilityLabel="Preview. Swipe for the next media, double tap to zoom">
            <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale: zoom }] }]}>
              {selection.type === 'video' ? (
                <PreviewVideo selection={selection} tokens={tokens} />
              ) : (
                <Image source={{ uri: selection.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
              )}
              {/* The filter is a tint over the media; the editor keeps the name. */}
              {filter.opacity > 0 ? (
                <View
                  pointerEvents="none"
                  style={[StyleSheet.absoluteFill, { backgroundColor: filter.tint, opacity: filter.opacity }]}
                />
              ) : null}
            </Animated.View>

            {/* Cover / duration for a video, ratio label for a photo. */}
            <View style={styles.bottomLeft} pointerEvents="none">
              <View style={styles.pill}>
                <Ionicons
                  name={selection.type === 'video' ? 'videocam' : 'crop-outline'}
                  size={12}
                  color="#FFFFFF"
                />
                <Text style={styles.pillText}>
                  {selection.type === 'video'
                    ? formatDuration(selection.edit.trimEnd - selection.edit.trimStart || selection.duration)
                    : selection.edit.cropRatio === 'original'
                      ? `${selection.width}×${selection.height}`
                      : selection.edit.cropRatio}
                </Text>
              </View>
              {selection.type === 'video' && selection.edit.muted ? (
                <View style={styles.pill}>
                  <Ionicons name="volume-mute" size={12} color="#FFFFFF" />
                  <Text style={styles.pillText}>Muted</Text>
                </View>
              ) : null}
            </View>

            {/* Carousel counter "2/3". */}
            {total > 1 ? (
              <View style={styles.counter} pointerEvents="none">
                <Text style={styles.counterText}>
                  {position}/{total}
                </Text>
              </View>
            ) : null}
          </Pressable>

          {/* Tool row: crop, filter, mute, trim / cover. */}
          <View style={styles.toolRow}>
            {kind !== 'post' || selection.type === 'image'
              ? <Tool icon="crop-outline" label="Crop" onPress={onCrop} /> : null}
            {kind !== 'post' ? <Tool icon="color-filter-outline" label="Filter" onPress={onFilter} /> : null}
            {kind !== 'post' && selection.type === 'video' ? (
              <>
                <Tool
                  icon={selection.edit.muted ? 'volume-mute' : 'volume-high'}
                  label={selection.edit.muted ? 'Unmute' : 'Mute'}
                  onPress={onMute}
                />
                <Tool icon="cut-outline" label="Trim" onPress={onTrim} />
              </>
            ) : null}
          </View>
        </Animated.View>
      ) : (
        <Pressable style={styles.empty} onPress={onEmptyPress} disabled={!onEmptyPress} accessibilityRole={onEmptyPress ? "button" : undefined} accessibilityLabel={hint}>
          <Ionicons name="images-outline" size={42} color={tokens.muted} />
          <Text style={[styles.emptyText, { color: tokens.muted }]}>{hint}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Muted loop for the previewed clip. */
function PreviewVideo({ selection, tokens }: { selection: PickerSelection; tokens: PickerTokens }) {
  const player = useVideoPlayer((selection.uri || null) as VideoSource, (instance) => {
    instance.loop = true;
    instance.muted = selection.edit.muted;
    instance.playbackRate = selection.edit.speed;
    try {
      instance.currentTime = selection.edit.trimStart;
      instance.play();
    } catch {
      // A source that is still loading starts on the next play() tick.
    }
  });
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay') setState('ready');
      if (status === 'error') setState('error');
    });
    return () => sub.remove();
  }, [player]);

  useEffect(() => {
    player.muted = selection.edit.muted;
    player.playbackRate = selection.edit.speed;
    player.play();
  }, [player, selection.edit.muted, selection.edit.speed]);

  // Stop at the trim end and loop back to the trim start.
  useEffect(() => {
    const timer = setInterval(() => {
      const end = selection.edit.trimEnd || selection.duration;
      if (player.currentTime >= end) {
        player.currentTime = selection.edit.trimStart;
        player.play();
      }
    }, 250);
    return () => clearInterval(timer);
  }, [player, selection.duration, selection.edit.trimEnd, selection.edit.trimStart]);

  return (
    <View style={styles.fill}>
      <Image source={{ uri: selection.thumbnail ?? selection.uri }} style={styles.fill} resizeMode="cover" />
      {state !== 'error' ? (
        <VideoView player={player} style={styles.fill} nativeControls={false} contentFit="cover" pointerEvents="none" />
      ) : null}
      {state === 'loading' ? (
        <View style={[styles.fill, styles.center]}>
          <ActivityIndicator color={tokens.text} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * One preview tool. The row is icon-only so four tools fit inside a narrow
 * 9:16 box; the name stays as the screen-reader label and a hint line.
 */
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
    <Pressable
      onPress={onPress}
      style={styles.tool}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={`Opens the ${label.toLowerCase()} step`}>
      <Ionicons name={icon} size={17} color="#FFFFFF" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  box: { overflow: 'hidden', backgroundColor: '#000000' },
  fill: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  center: { alignItems: 'center', justifyContent: 'center' },
  bottomLeft: {
    position: 'absolute',
    left: 8,
    bottom: 44,
    flexDirection: 'row',
    gap: 6,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pillText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  counter: {
    position: 'absolute',
    right: 8,
    top: 8,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  counterText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  toolRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 6,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  tool: {
    width: 34,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  emptyText: { fontSize: 13, textAlign: 'center', paddingHorizontal: 24 },
});
