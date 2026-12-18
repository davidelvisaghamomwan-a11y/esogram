/**
 * Layered timeline, Edits style. Six tracks under one ruler:
 *   1 Main video clips   2 Overlay media   3 Text   4 Stickers
 *   5 Audio / music      6 Captions
 *
 * The blue playhead drags across every track. Pinch the timeline to zoom.
 * Main clips can be trimmed with the blue side handles; a long press opens the
 * clip menu (Discard / Duplicate / Replace).
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import {
  Alert,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  MIN_CLIP_SECONDS,
  clipOutputDuration,
  timelineDuration,
  timelineStartOf,
  useEditorStore,
} from '../store/editorStore';
import { colors, radius } from '../theme';
import type { EditorClip } from '../types/create';
import { clamp, formatDuration } from '../utils/format';

const RULER_H = 18;
const MAIN_H = 48;
const OVERLAY_H = 22;
const TEXT_H = 22;
const STICKER_H = 22;
const AUDIO_H = 28;
const CAPTION_H = 20;
const TRACK_GAP = 4;
const SIDE = 18;
const HANDLE_W = 16;
const MIN_PPS = 16;
const MAX_PPS = 140;
const DEFAULT_PPS = 40;

const frameCache = new Map<string, string[]>();
const pendingFrames = new Map<string, Promise<string[]>>();

function loadFrames(uri: string, duration: number): Promise<string[]> {
  const cached = frameCache.get(uri);
  if (cached) return Promise.resolve(cached);
  const pending = pendingFrames.get(uri);
  if (pending) return pending;
  const request = (async () => {
    const frames: string[] = [];
    const count = 8;
    const maxMs = Math.max(0, Math.round(duration * 1000) - 100);
    for (let i = 0; i < count; i += 1) {
      try {
        const time = Math.min(maxMs, Math.round((duration * 1000 * i) / count));
        const result = await VideoThumbnails.getThumbnailAsync(uri, { time, quality: 0.4 });
        frames.push(result.uri);
      } catch {
        break;
      }
    }
    frameCache.set(uri, frames);
    return frames;
  })().finally(() => {
    pendingFrames.delete(uri);
  });
  pendingFrames.set(uri, request);
  return request;
}

type Props = {
  onSelectClip: (index: number) => void;
  onAddClips: () => void;
  onLongPressClip: (clipId: string) => void;
  onSelectText: (id: string) => void;
  onSelectSticker: (id: string) => void;
  onSelectOverlay: () => void;
  onSeek: (time: number) => void;
  onTrim: (start: number, end: number) => void;
  selectedTextId?: string | null;
  selectedStickerId?: string | null;
};

function ClipStrip({ clip, frames, width }: { clip: EditorClip; frames: string[]; width: number }) {
  if (clip.type === 'photo') {
    return (
      <Image
        source={{ uri: clip.uri }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        cachePolicy="memory-disk"
      />
    );
  }
  if (frames.length === 0) {
    return (
      <View style={styles.stripFallback}>
        <Ionicons name="film-outline" size={16} color={colors.secondary} />
      </View>
    );
  }
  const count = clamp(Math.ceil(width / 34), 1, 12);
  const each = width / count;
  return (
    <View style={styles.stripRow}>
      {Array.from({ length: count }).map((_, index) => (
        <Image
          key={index}
          source={{ uri: frames[Math.min(frames.length - 1, Math.floor((index / count) * frames.length))] }}
          style={{ width: each, height: MAIN_H - 4 }}
          contentFit="cover"
          cachePolicy="memory-disk"
        />
      ))}
    </View>
  );
}

export function VideoTimeline({
  onSelectClip,
  onAddClips,
  onLongPressClip,
  onSelectText,
  onSelectSticker,
  onSelectOverlay,
  onSeek,
  onTrim,
  selectedTextId = null,
  selectedStickerId = null,
}: Props) {
  const { width: windowWidth } = useWindowDimensions();
  const clips = useEditorStore((state) => state.clips);
  const currentClip = useEditorStore((state) => state.currentClip);
  const speed = useEditorStore((state) => state.speed);
  const playhead = useEditorStore((state) => state.playhead);
  const texts = useEditorStore((state) => state.texts);
  const stickers = useEditorStore((state) => state.stickers);
  const audio = useEditorStore((state) => state.audio);
  const voiceoverUri = useEditorStore((state) => state.voiceoverUri);
  const soundEffect = useEditorStore((state) => state.soundEffect);
  const captions = useEditorStore((state) => state.captions);
  const captionsEnabled = useEditorStore((state) => state.captionsEnabled);
  const overlay = useEditorStore((state) => state.overlay);
  const splitAtPlayhead = useEditorStore((state) => state.splitAtPlayhead);
  const discardClip = useEditorStore((state) => state.discardClip);

  const [pps, setPps] = useState(DEFAULT_PPS);
  const [dragging, setDragging] = useState(false);
  const [framesByUri, setFramesByUri] = useState<Record<string, string[]>>({});

  const scrollRef = useRef<ScrollView>(null);
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;
  const onTrimRef = useRef(onTrim);
  onTrimRef.current = onTrim;

  const total = timelineDuration(clips, speed);
  const minWidth = Math.max(200, windowWidth - 24);
  const contentWidth = SIDE * 2 + Math.max(minWidth - SIDE * 2, total * pps);
  const active = clips[currentClip];
  // The audio track grows when a voiceover exists: music lane on top, voiceover lane below.
  const hasMusicLane = Boolean(audio || soundEffect);
  const audioTrackHeight = voiceoverUri ? 46 : AUDIO_H;
  const topOverlay = RULER_H + MAIN_H + TRACK_GAP;
  const topText = topOverlay + OVERLAY_H + TRACK_GAP;
  const topStickers = topText + TEXT_H + TRACK_GAP;
  const topAudio = topStickers + STICKER_H + TRACK_GAP;
  const topCaptions = topAudio + audioTrackHeight + TRACK_GAP;
  const timelineHeight = topCaptions + CAPTION_H + 8;
  const musicLaneHeight = voiceoverUri && hasMusicLane ? 20 : audioTrackHeight;

  /* --------------------------- Filmstrip frames --------------------------- */
  const urisKey = useMemo(
    () =>
      Array.from(
        new Set(
          clips
            .filter((clip) => clip.type === 'video' && !frameCache.has(clip.uri))
            .map((clip) => `${clip.uri}\u0001${clip.sourceDuration}`)
        )
      ).join('\u0002'),
    [clips]
  );

  useEffect(() => {
    let alive = true;
    const entries = urisKey ? urisKey.split('\u0002').map((entry) => entry.split('\u0001')) : [];
    entries.forEach(([uri, duration]) => {
      void loadFrames(uri, Number(duration)).then((frames) => {
        if (alive) setFramesByUri((previous) => ({ ...previous, [uri]: frames }));
      });
    });
    return () => {
      alive = false;
    };
  }, [urisKey]);

  /* ------------------------------ Pinch zoom ------------------------------ */
  const ppsRef = useRef(pps);
  ppsRef.current = pps;
  const pinchBase = useRef(pps);
  const pinch = useMemo(
    () =>
      Gesture.Pinch()
        .runOnJS(true)
        .onBegin(() => {
          pinchBase.current = ppsRef.current;
        })
        .onUpdate((event) => {
          setPps(clamp(pinchBase.current * event.scale, MIN_PPS, MAX_PPS));
        }),
    []
  );

  /* ------------------------------- Playhead ------------------------------- */
  const playheadRef = useRef({ playhead, pps, total });
  playheadRef.current = { playhead, pps, total };
  const playheadStart = useRef(0);
  const playheadPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          setDragging(true);
          playheadStart.current = playheadRef.current.playhead;
        },
        onPanResponderMove: (_event, gesture) => {
          const current = playheadRef.current;
          onSeekRef.current(
            clamp(playheadStart.current + gesture.dx / current.pps, 0, current.total)
          );
        },
        onPanResponderRelease: () => setDragging(false),
        onPanResponderTerminate: () => setDragging(false),
      }),
    []
  );

  /* ----------------------------- Trim handles ----------------------------- */
  const trimRef = useRef({
    start: active ? active.start : 0,
    end: active ? active.end : 0,
    sourceDuration: active ? active.sourceDuration : 0,
    speed,
    pps,
  });
  trimRef.current = {
    start: active ? active.start : 0,
    end: active ? active.end : 0,
    sourceDuration: active ? active.sourceDuration : 0,
    speed,
    pps,
  };
  const trimStart = useRef({ a: 0, b: 0 });

  const leftPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          setDragging(true);
          const current = trimRef.current;
          trimStart.current = { a: current.start, b: current.end };
        },
        onPanResponderMove: (_event, gesture) => {
          const current = trimRef.current;
          const deltaSource = (gesture.dx / current.pps) * current.speed;
          const nextStart = clamp(
            trimStart.current.a + deltaSource,
            0,
            trimStart.current.b - MIN_CLIP_SECONDS
          );
          onTrimRef.current(nextStart, trimStart.current.b);
        },
        onPanResponderRelease: () => setDragging(false),
        onPanResponderTerminate: () => setDragging(false),
      }),
    []
  );

  const rightPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          setDragging(true);
          const current = trimRef.current;
          trimStart.current = { a: current.start, b: current.end };
        },
        onPanResponderMove: (_event, gesture) => {
          const current = trimRef.current;
          const deltaSource = (gesture.dx / current.pps) * current.speed;
          const nextEnd = clamp(
            trimStart.current.b + deltaSource,
            trimStart.current.a + MIN_CLIP_SECONDS,
            current.sourceDuration
          );
          onTrimRef.current(trimStart.current.a, nextEnd);
        },
        onPanResponderRelease: () => setDragging(false),
        onPanResponderTerminate: () => setDragging(false),
      }),
    []
  );

  const handleSplit = () => {
    if (!splitAtPlayhead()) {
      Alert.alert('Split', 'Move the playhead inside a clip, away from its edges, then tap Split.');
    }
  };

  const handleDelete = () => {
    if (!discardClip(currentClip)) {
      Alert.alert('Keep one clip', 'A reel needs at least one clip. Trim it instead.');
    }
  };

  const seekFromRuler = (locationX: number) => {
    onSeek(clamp((locationX - SIDE) / pps, 0, total));
  };

  const xOf = (time: number) => SIDE + time * pps;
  const playheadX = xOf(playhead);

  // Ruler marks: step in seconds based on zoom.
  const rulerStep = pps >= 70 ? 0.5 : pps >= 34 ? 1 : pps >= 20 ? 2 : 5;
  const marks: number[] = [];
  if (total > 0) {
    for (let t = 0; t <= total + 0.0001; t += rulerStep) marks.push(Number(t.toFixed(3)));
  }

  const waveformBars = useMemo(() => {
    const count = clamp(Math.round((total || 1) * 10), 12, 260);
    return Array.from({ length: count }).map((_, index) => {
      const value = Math.abs(Math.sin(index * 0.9 + 0.6) * Math.cos(index * 0.31));
      return 3 + value * 13;
    });
  }, [total]);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Ionicons name="layers-outline" size={13} color={colors.secondary} />
          <Text style={styles.headerTitle}>Layered timeline</Text>
          <Text style={styles.zoomHint}>Pinch to zoom</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity style={styles.headerBtn} onPress={onAddClips}
            accessibilityRole="button" accessibilityLabel="Add video clips">
            <Ionicons name="add" size={18} color={colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={handleSplit}
            accessibilityRole="button"
            accessibilityLabel="Split clip at playhead">
            <Ionicons name="cut" size={15} color={colors.text} />
            <Text style={styles.headerBtnText}>Split</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={handleDelete}
            accessibilityRole="button"
            accessibilityLabel="Discard active clip">
            <Ionicons name="trash-outline" size={16} color={colors.text} />
          </TouchableOpacity>
        </View>
      </View>

      <GestureDetector gesture={pinch}>
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          scrollEnabled={!dragging}
          bounces={false}
          contentContainerStyle={{ width: contentWidth }}>
          <View style={{ width: contentWidth, height: timelineHeight }}>
            {/* Ruler */}
            <Pressable
              style={styles.ruler}
              onPress={(event) => seekFromRuler(event.nativeEvent.locationX)}>
              {marks.map((time) => (
                <View key={time} style={[styles.tick, { left: xOf(time) }]}>
                  <View style={styles.tickLine} />
                  <Text style={styles.tickLabel}>
                    {formatDuration(time)}
                  </Text>
                </View>
              ))}
            </Pressable>

            {/* Track 1: main video clips */}
            <View style={styles.mainTrack}>
              {clips.map((clip, index) => {
                const startOut = timelineStartOf(clips, index, speed);
                const width = Math.max(18, clipOutputDuration(clip, speed) * pps - 2);
                const isActive = index === currentClip;
                const frames =
                  clip.type === 'video' ? framesByUri[clip.uri] ?? frameCache.get(clip.uri) ?? [] : [];
                return (
                  <Pressable
                    key={clip.id}
                    onPress={() => onSelectClip(index)}
                    onLongPress={() => onLongPressClip(clip.id)}
                    delayLongPress={300}
                    style={[
                      styles.clip,
                      { left: xOf(startOut), width },
                      isActive ? styles.clipActive : null,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Clip ${index + 1}, ${formatDuration(clipOutputDuration(clip, speed))}`}>
                    <ClipStrip clip={clip} frames={frames} width={width} />
                    <View style={styles.clipNumber}>
                      <Text style={styles.clipNumberText}>{index + 1}</Text>
                    </View>
                  </Pressable>
                );
              })}
              {active && active.type === 'video' ? (
                <>
                  <View
                    style={[
                      styles.trimHandle,
                      { left: xOf(timelineStartOf(clips, currentClip, speed)) - HANDLE_W / 2 },
                    ]}
                    {...leftPan.panHandlers}
                    accessibilityRole="adjustable"
                    accessibilityLabel="Trim clip start">
                    <View style={styles.trimGrip} />
                  </View>
                  <View
                    style={[
                      styles.trimHandle,
                      {
                        left:
                          xOf(
                            timelineStartOf(clips, currentClip, speed) +
                              clipOutputDuration(active, speed)
                          ) -
                          HANDLE_W / 2,
                      },
                    ]}
                    {...rightPan.panHandlers}
                    accessibilityRole="adjustable"
                    accessibilityLabel="Trim clip end">
                    <View style={styles.trimGrip} />
                  </View>
                </>
              ) : null}
            </View>

            {/* Track 2: overlay media */}
            <Pressable
              style={[styles.track, { top: topOverlay, height: OVERLAY_H }]}
              onPress={(event) => seekFromRuler(event.nativeEvent.locationX)}>
              {overlay ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={onSelectOverlay}
                  style={[styles.block, styles.overlayBlock, { left: SIDE, width: Math.max(60, total * pps) }]}
                  accessibilityRole="button"
                  accessibilityLabel="Overlay clip">
                  <Ionicons name="images-outline" size={12} color={colors.text} />
                  <Text style={styles.blockText} numberOfLines={1}>
                    Overlay {overlay.type}
                  </Text>
                </TouchableOpacity>
              ) : (
                <Text style={[styles.emptyTrackHint, { left: SIDE }]}>Overlay</Text>
              )}
            </Pressable>

            {/* Track 3: text */}
            <Pressable
              style={[styles.track, { top: topText, height: TEXT_H }]}
              onPress={(event) => seekFromRuler(event.nativeEvent.locationX)}>
              {texts.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.8}
                  onPress={() => onSelectText(item.id)}
                  style={[
                    styles.block,
                    styles.textBlock,
                    selectedTextId === item.id ? styles.blockSelected : null,
                    { left: xOf(item.start), width: Math.max(24, (item.end - item.start) * pps) },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Text block: ${item.text}`}>
                  <Text style={styles.blockText} numberOfLines={1}>
                    {item.text}
                  </Text>
                </TouchableOpacity>
              ))}
              {texts.length === 0 ? (
                <Text style={[styles.emptyTrackHint, { left: SIDE }]}>Text</Text>
              ) : null}
            </Pressable>

            {/* Track 4: stickers */}
            <Pressable
              style={[
                styles.track,
                { top: topStickers, height: STICKER_H },
              ]}
              onPress={(event) => seekFromRuler(event.nativeEvent.locationX)}>
              {stickers.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.8}
                  onPress={() => onSelectSticker(item.id)}
                  style={[
                    styles.block,
                    styles.stickerBlock,
                    selectedStickerId === item.id ? styles.blockSelected : null,
                    { left: xOf(item.start), width: Math.max(24, (item.end - item.start) * pps) },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Sticker block: ${item.label}`}>
                  <Text style={styles.blockText} numberOfLines={1}>
                    {item.emoji} {item.label}
                  </Text>
                </TouchableOpacity>
              ))}
              {stickers.length === 0 ? (
                <Text style={[styles.emptyTrackHint, { left: SIDE }]}>Stickers</Text>
              ) : null}
            </Pressable>

            {/* Track 5: audio / music + voiceover */}
            <Pressable
              style={[styles.track, { top: topAudio, height: audioTrackHeight }]}
              onPress={(event) => seekFromRuler(event.nativeEvent.locationX)}>
              {hasMusicLane ? (
                <View
                  style={[
                    styles.audioLane,
                    styles.audioBlock,
                    {
                      left: SIDE,
                      top: 0,
                      height: musicLaneHeight,
                      width: Math.max(60, total * pps),
                    },
                  ]}>
                  <View style={styles.waveform}>
                    {waveformBars.map((height, index) => (
                      <View key={index} style={[styles.waveBar, { height }]} />
                    ))}
                  </View>
                  <Text style={styles.audioLabel} numberOfLines={1}>
                    {audio ? audio.title : soundEffect ?? 'Audio'}
                    {audio && soundEffect ? ` + ${soundEffect}` : ''}
                  </Text>
                </View>
              ) : null}
              {voiceoverUri ? (
                <View
                  style={[
                    styles.audioLane,
                    styles.voiceoverBlock,
                    {
                      left: SIDE,
                      top: hasMusicLane ? musicLaneHeight + 4 : 0,
                      height: hasMusicLane ? 20 : audioTrackHeight,
                      width: Math.max(60, total * pps),
                    },
                  ]}>
                  <Ionicons name="mic" size={11} color={colors.text} />
                  <Text style={styles.voiceoverBlockText} numberOfLines={1}>
                    Voiceover
                  </Text>
                </View>
              ) : null}
              {!hasMusicLane && !voiceoverUri ? (
                <Text style={[styles.emptyTrackHint, { left: SIDE }]}>Audio</Text>
              ) : null}
            </Pressable>

            {/* Track 6: captions */}
            <Pressable
              style={[
                styles.track,
                {
                  top: topCaptions,
                  height: CAPTION_H,
                },
              ]}
              onPress={(event) => seekFromRuler(event.nativeEvent.locationX)}>
              {captionsEnabled
                ? captions.map((word) => (
                    <View
                      key={word.id}
                      style={[
                        styles.block,
                        styles.captionBlock,
                        { left: xOf(word.start), width: Math.max(12, (word.end - word.start) * pps - 1) },
                      ]}>
                      <Text style={styles.captionBlockText} numberOfLines={1}>
                        {word.text}
                      </Text>
                    </View>
                  ))
                : null}
              {captions.length === 0 ? (
                <Text style={[styles.emptyTrackHint, { left: SIDE }]}>Captions</Text>
              ) : null}
            </Pressable>

            {/* Playhead across all tracks */}
            <View
              style={[styles.playheadHit, { left: playheadX - 14, height: timelineHeight }]}
              {...playheadPan.panHandlers}
              accessibilityRole="adjustable"
              accessibilityLabel="Playhead">
              <View pointerEvents="none" style={styles.playheadLine} />
              <View pointerEvents="none" style={styles.playheadKnob} />
            </View>
          </View>
        </ScrollView>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 4,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerTitle: {
    color: colors.secondary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  zoomHint: {
    color: colors.secondary,
    fontSize: 10,
    opacity: 0.7,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 30,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
  },
  headerBtnText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: '700',
  },
  ruler: {
    height: RULER_H,
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
  },
  tick: {
    position: 'absolute',
    top: 0,
    alignItems: 'center',
    width: 36,
    marginLeft: -18,
  },
  tickLine: {
    width: 1,
    height: 5,
    backgroundColor: colors.secondary,
  },
  tickLabel: {
    color: colors.secondary,
    fontSize: 9,
    fontWeight: '600',
  },
  mainTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: RULER_H,
    height: MAIN_H,
  },
  clip: {
    position: 'absolute',
    top: 0,
    height: MAIN_H,
    borderRadius: radius.sm,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: '#242424',
  },
  clipActive: {
    borderColor: colors.primary,
  },
  stripRow: {
    flexDirection: 'row',
    height: MAIN_H - 4,
  },
  stripFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#242424',
  },
  clipNumber: {
    position: 'absolute',
    left: 3,
    bottom: 2,
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 0,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  clipNumberText: {
    color: colors.text,
    fontSize: 9,
    fontWeight: '800',
  },
  trimHandle: {
    position: 'absolute',
    top: -2,
    height: MAIN_H + 4,
    width: HANDLE_W,
    borderRadius: 5,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 12,
  },
  trimGrip: {
    width: 2,
    height: 16,
    borderRadius: 1,
    backgroundColor: colors.text,
  },
  track: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  block: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 5,
    gap: 4,
    overflow: 'hidden',
  },
  blockSelected: {
    borderWidth: 1.5,
    borderColor: colors.text,
  },
  overlayBlock: {
    backgroundColor: '#3A2A5C',
  },
  textBlock: {
    backgroundColor: '#0E4A78',
  },
  stickerBlock: {
    backgroundColor: '#5A3A12',
  },
  audioBlock: {
    backgroundColor: '#0E5A3A',
    paddingHorizontal: 0,
  },
  audioLane: {
    position: 'absolute',
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 5,
    gap: 4,
    overflow: 'hidden',
  },
  voiceoverBlock: {
    backgroundColor: '#4B2A6B',
  },
  voiceoverBlockText: {
    color: colors.text,
    fontSize: 9,
    fontWeight: '800',
  },
  captionBlock: {
    backgroundColor: '#4A3A0E',
    paddingHorizontal: 2,
  },
  blockText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: '700',
  },
  captionBlockText: {
    color: colors.text,
    fontSize: 9,
    fontWeight: '600',
  },
  emptyTrackHint: {
    position: 'absolute',
    top: 3,
    color: colors.secondary,
    fontSize: 10,
    opacity: 0.6,
  },
  waveform: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1.5,
    paddingLeft: 4,
  },
  waveBar: {
    width: 2.5,
    borderRadius: 1,
    backgroundColor: 'rgba(255,255,255,0.75)',
  },
  audioLabel: {
    position: 'absolute',
    left: 6,
    top: 1,
    color: colors.text,
    fontSize: 9,
    fontWeight: '800',
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowRadius: 3,
  },
  playheadHit: {
    position: 'absolute',
    top: 0,
    width: 28,
    zIndex: 30,
  },
  playheadLine: {
    position: 'absolute',
    left: 13,
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: colors.primary,
  },
  playheadKnob: {
    position: 'absolute',
    left: 6,
    top: 0,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
});
