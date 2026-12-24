import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlatList, Keyboard, KeyboardAvoidingView, PanResponder, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ViewProps } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useLanguage } from '@/lib/i18n';
import { TOUCH_TARGET } from '@/lib/layout';
import { editorChromeColors as chrome } from '@/lib/theme';
import { MIN_CLIP_SECONDS, clipOutputDuration, effectiveClipSpeed, timelineStartOf } from '@/src/store/editorStore';
import type { EditorClip } from '@/src/types/create';
import { formatDuration } from '@/src/utils/format';
import { TIMELINE_SOUND_EFFECTS, type TimelineSoundCue } from '@/lib/media/timelineSoundEffects';
import type { CaptionItem, MusicChoice } from './editorData';
import {
  clampTimelinePixelsPerSecond,
  previewSize,
  timeAtOffset,
  timelineDefaultPixelsPerSecond,
  timelineMaxPixelsPerSecond,
  timelineMinPixelsPerSecond,
  timelineRulerSteps,
} from './multiTrackLayout';
import { readWebFilmstrip } from './webFilmstrip';

type Tool = 'edit' | 'sound' | 'voiceover' | 'sfx' | 'text' | 'effects' | 'magic' | 'captions' | 'adjust';
type Props = {
  clips: EditorClip[]; currentClip: number; onSelectClip: (index: number) => void; speed: number; total: number; playhead: number; playing: boolean;
  music: MusicChoice | null; soundCues: TimelineSoundCue[]; voiceoverDuration: number; voiceoverStart: number; onVoiceoverEdit: (mode: 'move' | 'start' | 'end', delta: number) => void; muted: boolean; active: boolean;
  onSeek: (seconds: number) => void; onPlay: () => void; onMute: () => void;
  onBack: () => void; onNext: () => void; onAdd: () => void; onAudio: () => void;
  onSfxClip: (id: string) => void;
  selectedSfx: string | null;
  onTool: (tool: Tool) => void; onTrim: (start: number, end: number) => void; onTrimInteraction: (active: boolean) => void; onUndo: () => void; onRedo: () => void;
  canUndo: boolean; canRedo: boolean;
  captions?: CaptionItem[]; selectedCaptionId?: string | null; onSelectCaptionClip?: (id: string) => void;
  captionSheet?: ReactNode;
  adjustSheetOpen?: boolean;
  renderMagic?: (thumbnail?: string) => ReactNode;
  renderPreview: (width: number, height: number) => ReactNode;
};

const labels = {
  en: ['Edit', 'Sound', 'Voiceover', 'SFX', 'Text', 'Effects', 'Magic', 'Captions', 'Adjust'],
  es: ['Editar', 'Sonido', 'Voz en off', 'SFX', 'Texto', 'Efectos', 'Magia', 'Subtítulos', 'Ajustar'],
  fr: ['Modifier', 'Son', 'Voix off', 'SFX', 'Texte', 'Effets', 'Magie', 'Sous-titres', 'Réglages'],
  de: ['Bearbeiten', 'Ton', 'Voiceover', 'SFX', 'Text', 'Effekte', 'Magie', 'Untertitel', 'Anpassen'],
  pt: ['Editar', 'Som', 'Narração', 'SFX', 'Texto', 'Efeitos', 'Mágica', 'Legendas', 'Ajustar'],
} as const;
const tools: { id: Tool; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'edit', icon: 'cut-outline' }, { id: 'sound', icon: 'musical-notes-outline' },
  { id: 'voiceover', icon: 'mic-outline' }, { id: 'sfx', icon: 'volume-high-outline' }, { id: 'text', icon: 'text-outline' }, { id: 'effects', icon: 'color-wand-outline' },
  { id: 'magic', icon: 'sparkles-outline' }, { id: 'captions', icon: 'chatbox-ellipses-outline' }, { id: 'adjust', icon: 'options-outline' },
];
const hitSlop = { top: 8, bottom: 8, left: 6, right: 6 };
const TRIM_HANDLE_W = 22;
/** Width taken by the add-clip button after the last clip. */
const ADD_SLOT_WIDTH = 48;
const frameCache = new Map<string, string[]>();

async function makeFrames(clip: EditorClip, signal: AbortSignal): Promise<string[]> {
  const key = `${clip.uri}|${clip.start}|${clip.end}`;
  const cached = frameCache.get(key);
  if (cached) return cached;
  const times = [0, 1, 2].map((i) => clip.start + (clip.end - clip.start) * i / 3);
  const frames = Platform.OS === 'web' ? await readWebFilmstrip(clip.uri, times, signal) : [];
  if (Platform.OS !== 'web') {
    for (const time of times) {
      if (signal.aborted) return [];
      try {
        const frame = await VideoThumbnails.getThumbnailAsync(clip.uri, { time: Math.round(time * 1000), quality: 0.45 });
        if (signal.aborted) return [];
        const size = Math.max(frame.width, frame.height);
        const resize = size > 180 ? frame.width >= frame.height ? { width: 180 } : { height: 180 } : null;
        const small = resize ? await manipulateAsync(frame.uri, [{ resize }], { compress: 0.7, format: SaveFormat.JPEG }) : frame;
        frames.push(small.uri);
      } catch { break; }
    }
  }
  if (signal.aborted) return [];
  if (frames.length) {
    if (frameCache.size >= 40) frameCache.delete(frameCache.keys().next().value!);
    frameCache.set(key, frames);
  }
  return frames;
}

export function MultiTrackEditor({ clips, currentClip, onSelectClip, speed, total, playhead, playing, music, soundCues, voiceoverDuration, voiceoverStart, onVoiceoverEdit, muted, active,
  onSeek, onPlay, onMute, onBack, onNext, onAdd, onAudio, onSfxClip, selectedSfx, onTool, onTrim, onTrimInteraction, onUndo, onRedo, canUndo, canRedo, captions, selectedCaptionId, onSelectCaptionClip, captionSheet, adjustSheetOpen, renderPreview, renderMagic }: Props) {
  const { width, height } = useWindowDimensions();
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const insets = useSafeAreaInsets();
  const { language } = useLanguage();
  const compact = height < 450;
  const toolWidth = Math.max(TOUCH_TARGET, Math.min(72, Math.floor((width - insets.left - insets.right - 24 - 5 * 6) / 6)));
  const names = labels[language.code as keyof typeof labels] ?? labels.en;
  const [expanded, setExpanded] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [trimDragging, setTrimDragging] = useState(false);
  const [scrollX, setScrollX] = useState(0);
  const [frames, setFrames] = useState<Record<string, string[]>>({});
  const [trackWidth, setTrackWidth] = useState(Math.max(1, width - 52));
  const [zoom, setZoom] = useState<'default' | 'fit' | number>('default');
  const [pinching, setPinching] = useState(false);
  const minPps = timelineMinPixelsPerSecond(total, trackWidth);
  const maxPps = Math.max(minPps, timelineMaxPixelsPerSecond(trackWidth));
  const defaultPps = timelineDefaultPixelsPerSecond(total, trackWidth);
  const pixelsPerSecond = zoom === 'default'
    ? Math.max(minPps, Math.min(maxPps, defaultPps))
    : zoom === 'fit'
      ? minPps
      : clampTimelinePixelsPerSecond(zoom, total, trackWidth);
  const scrollRef = useRef<ScrollView>(null);
  const scrollXRef = useRef(0);
  const editModeRef = useRef(editMode);
  editModeRef.current = editMode;
  const isTrimmingRef = useRef(false);
  const isDragging = useRef(false);
  const ppsRef = useRef(pixelsPerSecond);
  ppsRef.current = pixelsPerSecond;
  const totalRef = useRef(total);
  totalRef.current = total;
  const trackWidthRef = useRef(trackWidth);
  trackWidthRef.current = trackWidth;
  const playheadRef = useRef(playhead);
  playheadRef.current = playhead;
  const pinchStart = useRef({ pps: pixelsPerSecond, screenX: 0, playhead: 0 });
  const followStarted = useRef(false);
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;
  const onTrimRef = useRef(onTrim);
  onTrimRef.current = onTrim;
  const onTrimInteractionRef = useRef(onTrimInteraction);
  onTrimInteractionRef.current = onTrimInteraction;
  const activeClip = clips[currentClip];
  const trimRef = useRef({ start: 0, end: 0, sourceDuration: 1, speed: 1, pps: 40 });
  trimRef.current = {
    start: activeClip?.start ?? 0, end: activeClip?.end ?? 0,
    sourceDuration: Math.max(MIN_CLIP_SECONDS, activeClip?.sourceDuration ?? MIN_CLIP_SECONDS),
    speed: activeClip ? effectiveClipSpeed(activeClip, speed) : 1, pps: pixelsPerSecond,
  };
  const trimOrigin = useRef({ start: 0, end: 0 });
  const leftTrimPan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      const current = trimRef.current;
      trimOrigin.current = { start: current.start, end: current.end };
      isTrimmingRef.current = true;
      setTrimDragging(true);
      onTrimInteractionRef.current(true);
    },
    onPanResponderMove: (_event, gesture) => {
      const current = trimRef.current;
      const deltaSource = (gesture.dx / Math.max(1, current.pps)) * current.speed;
      const nextStart = Math.min(Math.max(trimOrigin.current.start + deltaSource, 0), trimOrigin.current.end - MIN_CLIP_SECONDS);
      onTrimRef.current(nextStart, trimOrigin.current.end);
    },
    onPanResponderRelease: () => { isTrimmingRef.current = false; setTrimDragging(false); onTrimInteractionRef.current(false); },
    onPanResponderTerminate: () => { isTrimmingRef.current = false; setTrimDragging(false); onTrimInteractionRef.current(false); },
  }), []);
  const rightTrimPan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      const current = trimRef.current;
      trimOrigin.current = { start: current.start, end: current.end };
      isTrimmingRef.current = true;
      setTrimDragging(true);
      onTrimInteractionRef.current(true);
    },
    onPanResponderMove: (_event, gesture) => {
      const current = trimRef.current;
      const deltaSource = (gesture.dx / Math.max(1, current.pps)) * current.speed;
      const nextEnd = Math.max(Math.min(trimOrigin.current.end + deltaSource, current.sourceDuration), trimOrigin.current.start + MIN_CLIP_SECONDS);
      onTrimRef.current(trimOrigin.current.start, nextEnd);
    },
    onPanResponderRelease: () => { isTrimmingRef.current = false; setTrimDragging(false); onTrimInteractionRef.current(false); },
    onPanResponderTerminate: () => { isTrimmingRef.current = false; setTrimDragging(false); onTrimInteractionRef.current(false); },
  }), []);
  const clipKey = clips.map((clip) => `${clip.id}|${clip.uri}|${clip.start}|${clip.end}`).join('\n');

  useEffect(() => {
    if (!active) return;
    const request = new AbortController();
    // Wait for the finger to rest before making new thumbnails, so edge dragging stays smooth.
    const timer = setTimeout(() => {
      void (async () => {
        for (const clip of clips) {
          if (request.signal.aborted) break;
          const images = await makeFrames(clip, request.signal);
          if (request.signal.aborted) break;
          setFrames((previous) => ({ ...previous, [clip.id]: images }));
        }
      })();
    }, 140);
    return () => { clearTimeout(timer); request.abort(); };
  // Only regenerate if a source or trim changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clipKey, active]);

  useEffect(() => {
    if (!active) isDragging.current = false;
  }, [active]);

  const scrollTimelineTo = useCallback((x: number) => {
    const next = Math.max(0, x);
    scrollXRef.current = next;
    setScrollX(next);
    scrollRef.current?.scrollTo({ x: next, animated: false });
  }, []);

  /** Zoom around the playhead: the playhead keeps its time and stays at the same screen point when possible. */
  const applyZoom = useCallback((nextRaw: number, anchor?: { screenX: number; playhead: number }) => {
    const nextPps = clampTimelinePixelsPerSecond(nextRaw, totalRef.current, trackWidthRef.current);
    setZoom(nextPps);
    if (!anchor) return;
    const viewport = trackWidthRef.current;
    const screenX = Math.max(0, Math.min(viewport, anchor.screenX));
    const maxScroll = Math.max(0, totalRef.current * nextPps + ADD_SLOT_WIDTH - viewport);
    scrollTimelineTo(Math.max(0, Math.min(maxScroll, anchor.playhead * nextPps - screenX)));
  }, [scrollTimelineTo]);

  const fitWholeVideo = useCallback(() => {
    setZoom('fit');
    scrollTimelineTo(0);
  }, [scrollTimelineTo]);

  const seekAtRulerX = useCallback((x: number) => {
    onSeekRef.current(timeAtOffset(x, ppsRef.current, totalRef.current));
  }, []);

  // Keep the playhead in view while playing or seeking; a fitting timeline does not scroll.
  useEffect(() => {
    // The first view starts at 0:00 (first 30s or 45s on long videos), even if the player paused near the end.
    if (!followStarted.current) { followStarted.current = true; return; }
    if (!active || isDragging.current || isTrimmingRef.current) return;
    const pps = ppsRef.current;
    const viewport = Math.max(1, trackWidthRef.current);
    const timelineWidthNow = totalRef.current * pps;
    if (timelineWidthNow <= viewport + 0.5) {
      if (scrollXRef.current > 0.5) scrollTimelineTo(0);
      return;
    }
    const maxScroll = Math.max(0, timelineWidthNow + ADD_SLOT_WIDTH - viewport);
    const current = Math.min(scrollXRef.current, maxScroll);
    const screenX = playhead * pps - current;
    const rightMargin = Math.min(44, viewport * 0.14);
    if (screenX < 0 || screenX > viewport - rightMargin) {
      scrollTimelineTo(Math.max(0, Math.min(maxScroll, playhead * pps - viewport * 0.5)));
    }
  // The zoom handlers place the scroll themselves; this effect only follows the playhead.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playhead, active]);

  // After a duration or viewport change, keep the scroll inside the new content.
  useEffect(() => {
    const pps = ppsRef.current;
    const viewport = Math.max(1, trackWidth);
    const widthNow = total * pps;
    const maxScroll = Math.max(0, widthNow + ADD_SLOT_WIDTH - viewport);
    const next = widthNow <= viewport + 0.5 ? 0 : Math.min(scrollXRef.current, maxScroll);
    if (Math.abs(next - scrollXRef.current) > 0.5) scrollTimelineTo(next);
  }, [total, trackWidth, scrollTimelineTo]);

  const scrollGesture = useMemo(() => Gesture.Native(), []);
  const pinch = useMemo(() => Gesture.Pinch().runOnJS(true)
    .blocksExternalGesture(scrollGesture)
    .onStart(() => {
      const pps = ppsRef.current;
      const viewport = trackWidthRef.current;
      const rawScreenX = playheadRef.current * pps - scrollXRef.current;
      const screenX = rawScreenX < 0 || rawScreenX > viewport ? viewport / 2 : rawScreenX;
      pinchStart.current = { pps, screenX, playhead: playheadRef.current };
      setPinching(true);
    })
    .onUpdate((event) => {
      if (event.scale > 0) applyZoom(pinchStart.current.pps * event.scale, pinchStart.current);
    })
    .onFinalize(() => setPinching(false)), [applyZoom, scrollGesture]);
  const timelineGesture = useMemo(() => Gesture.Simultaneous(pinch, scrollGesture), [pinch, scrollGesture]);
  const rulerSingleTap = useMemo(() => Gesture.Tap().maxDuration(250).runOnJS(true)
    .onEnd((event, success) => { if (success) seekAtRulerX(event.x); }), [seekAtRulerX]);
  const rulerDoubleTap = useMemo(() => Gesture.Tap().numberOfTaps(2).maxDuration(300).runOnJS(true)
    .onEnd((_event, success) => { if (success) fitWholeVideo(); }), [fitWholeVideo]);
  const rulerGesture = useMemo(() => Gesture.Exclusive(rulerDoubleTap, rulerSingleTap), [rulerDoubleTap, rulerSingleTap]);
  const voicePointerStart = useRef<number | null>(null);
  const voiceWebDrag = (mode: 'move' | 'start' | 'end'): ViewProps => Platform.OS !== 'web' ? {} : {
    onPointerDown: (event) => {
      event.stopPropagation();
      voicePointerStart.current = event.nativeEvent.clientX;
      (event.target as unknown as HTMLElement).setPointerCapture(event.nativeEvent.pointerId);
    },
    onPointerUp: (event) => {
      event.stopPropagation();
      const start = voicePointerStart.current;
      voicePointerStart.current = null;
      if (start !== null) onVoiceoverEdit(mode, (event.nativeEvent.clientX - start) / pixelsPerSecond);
    },
    onPointerCancel: () => { voicePointerStart.current = null; },
  };
  const voiceGesture = (mode: 'move' | 'start' | 'end') => Gesture.Pan().runOnJS(true).activeOffsetX([-5, 5])
    .blocksExternalGesture(scrollGesture)
    .onEnd(({ translationX }) => onVoiceoverEdit(mode, translationX / pixelsPerSecond));
  const rulerSteps = timelineRulerSteps(pixelsPerSecond);
  const rulerLabelCount = Math.min(2000, Math.floor(total / rulerSteps.major) + 1);
  const rulerMinorCount = Math.min(4000, Math.floor(total / rulerSteps.minor) + 1);
  const rulerLabels = Array.from({ length: rulerLabelCount }, (_, index) => index * rulerSteps.major);
  const rulerMinorTicks = Array.from({ length: rulerMinorCount }, (_, index) => index * rulerSteps.minor)
    .filter((time) => Math.abs(time / rulerSteps.major - Math.round(time / rulerSteps.major)) > 1e-6);
  const timelineWidth = Math.max(1, total * pixelsPerSecond);
  const standardPreview = previewSize(width, height, insets.top, insets.bottom, expanded, (soundCues.length ? 26 : 0) + (voiceoverDuration > 0 ? 26 : 0));
  const magicHeight = Math.max(0, height * 0.58 - insets.top - 48);
  const sheetHeight = Math.max(250, Math.min(height * 0.4, 360));
  const reservedTimeline = 164 + (soundCues.length ? 26 : 0) + (voiceoverDuration > 0 ? 26 : 0);
  const sheetPreviewHeight = Math.max(120, Math.min(height * 0.34, height - insets.top - insets.bottom - 20 - 40 - sheetHeight - reservedTimeline));
  const adjustPreviewHeight = Math.max(140, height * 0.55 - insets.top - 48);
  const previewHeight = captionSheet ? (keyboardOpen ? 0 : sheetPreviewHeight)
    : renderMagic ? Math.min(magicHeight, (width - 24) * 16 / 9)
      : adjustSheetOpen ? adjustPreviewHeight
        : standardPreview.height;
  const previewWidth = captionSheet ? previewHeight * 9 / 16 : renderMagic ? previewHeight * 9 / 16 : adjustSheetOpen ? width : standardPreview.width;
  const trimLeftX = (activeClip ? timelineStartOf(clips, currentClip, speed) : 0) * pixelsPerSecond - scrollX - TRIM_HANDLE_W / 2;
  const trimRightX = trimLeftX + (activeClip ? clipOutputDuration(activeClip, speed) * pixelsPerSecond : 0);
  const playheadX = playhead * pixelsPerSecond - scrollX;

  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} enabled={Boolean(captionSheet)} style={[styles.root, { paddingTop: captionSheet ? 8 : insets.top, paddingBottom: Math.max(insets.bottom, captionSheet ? 4 : 12) + 8 }]}>
    {captionSheet ? null : <View style={[styles.header, compact && styles.compactBar]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={hitSlop} onPress={onBack} style={styles.headerButton}>
        <Ionicons name="chevron-back" size={27} color="#FFFFFF" />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Next" hitSlop={hitSlop} onPress={onNext} style={[styles.headerButton, styles.next]}>
        <Ionicons name="arrow-forward" size={24} color="#FFFFFF" />
      </Pressable>
    </View>}
    <View style={[styles.preview, { width: previewWidth, height: previewHeight }, adjustSheetOpen && styles.adjustPreview]}>
      {previewWidth > 0 && previewHeight > 0 ? renderPreview(previewWidth, previewHeight) : null}
    </View>
    <View style={[styles.transport, compact && styles.compactBar, captionSheet ? styles.captionTransport : undefined, adjustSheetOpen && styles.hiddenSheetContent]}>
      <Text style={styles.time}>{formatDuration(playhead)} / {formatDuration(total)}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Play'} hitSlop={hitSlop} onPress={onPlay} style={styles.play}>
        <Ionicons name={playing ? 'pause' : 'play'} size={25} color="#FFFFFF" />
      </Pressable>
      <View style={styles.transportActions}>
        <Pressable accessibilityRole="button" accessibilityLabel="Undo" disabled={!canUndo} accessibilityState={{ disabled: !canUndo }} style={styles.historyButton} onPress={onUndo}><Ionicons name="arrow-undo-outline" size={28} color={canUndo ? '#FFFFFF' : '#666666'} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Redo" disabled={!canRedo} accessibilityState={{ disabled: !canRedo }} style={styles.historyButton} onPress={onRedo}><Ionicons name="arrow-redo-outline" size={28} color={canRedo ? '#FFFFFF' : '#666666'} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={expanded ? 'Reduce preview' : 'Expand preview'} hitSlop={hitSlop} onPress={() => setExpanded(!expanded)}><Ionicons name={expanded ? 'contract-outline' : 'expand-outline'} size={21} color="#FFFFFF" /></Pressable>
      </View>
    </View>
    <View style={[styles.timelineRow, adjustSheetOpen && styles.hiddenSheetContent]}>
      <View style={styles.trackHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel={muted ? 'Unmute original audio' : 'Mute original audio'} hitSlop={hitSlop} onPress={onMute}>
          <Ionicons name={muted ? 'volume-mute-outline' : 'volume-high-outline'} color="#FFFFFF" size={22} />
        </Pressable>
      </View>
      <View style={styles.timelineViewport} onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}>
        <GestureDetector gesture={timelineGesture}>
                    <ScrollView ref={scrollRef} horizontal showsHorizontalScrollIndicator={false} scrollEventThrottle={16} scrollEnabled={!trimDragging && !pinching}
            onScrollBeginDrag={() => { isDragging.current = true; }}
            onScrollEndDrag={(event) => { if (Math.abs(event.nativeEvent.velocity?.x ?? 0) < 0.01) isDragging.current = false; }}
            onMomentumScrollBegin={() => { isDragging.current = true; }}
            onMomentumScrollEnd={() => { isDragging.current = false; }}
            onScroll={(event) => {
              const x = Math.max(0, event.nativeEvent.contentOffset.x);
              scrollXRef.current = x;
              setScrollX(x);
            }}>
            <View style={{ width: Math.max(timelineWidth, 80) + ADD_SLOT_WIDTH }}>
              <GestureDetector gesture={rulerGesture}>
                <View style={[styles.ruler, { width: timelineWidth }]}>
                  {rulerMinorTicks.map((time) => <View key={`minor-${time}`} pointerEvents="none" style={[styles.minorTick, { left: time * pixelsPerSecond }]} />)}
                  {rulerLabels.map((time) => {
                    const x = time * pixelsPerSecond;
                    const labelLeft = Math.min(x, Math.max(0, timelineWidth - 40));
                    return <Text key={`label-${time}`} numberOfLines={1} pointerEvents="none" style={[styles.tickText, { left: labelLeft }]}>{formatDuration(time)}</Text>;
                  })}
                  {rulerLabels.map((time) => <View key={`major-${time}`} pointerEvents="none" style={[styles.tickMark, { left: time * pixelsPerSecond }]} />)}
                </View>
              </GestureDetector>
              <View style={styles.videoTrack}>
                {clips.map((clip, clipIndex) => {
                  const clipWidth = Math.max(1, clipOutputDuration(clip, speed) * pixelsPerSecond);
                  const images = frames[clip.id] ?? [];
                  return <Pressable key={clip.id} accessibilityRole="button" accessibilityLabel={`Select clip ${clipIndex + 1}`}
                    accessibilityState={{ selected: clipIndex === currentClip }} onPress={() => onSelectClip(clipIndex)}
                    style={[styles.filmstrip, { width: clipWidth }]}>
                    {images.length ? images.map((uri, index) => <Image key={index} source={{ uri }} style={{ width: clipWidth / images.length, height: '100%' }} contentFit="cover" cachePolicy="memory-disk" />) :
                      <Ionicons name="film-outline" size={18} color="#AAAAAA" />}
                    {clipIndex === currentClip ? <View pointerEvents="none" style={styles.selectedClip} /> : null}
                  </Pressable>;
                })}
                <Pressable accessibilityRole="button" accessibilityLabel="Add clips" hitSlop={hitSlop} onPress={onAdd} style={styles.add}><Ionicons name="add" size={24} color="#FFFFFF" /></Pressable>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={music ? `Edit sound ${music.title}` : 'Add sound'} onPress={onAudio}
                style={[styles.audio, { width: Math.max(80, Math.min(total, music?.duration ?? total) * pixelsPerSecond) }]}>
                <Ionicons name="musical-note" size={16} color="#101326" />
                <Text numberOfLines={1} style={styles.audioText}>{music?.title ?? names[1]}</Text>
              </Pressable>
              {voiceoverDuration > 0 && voiceoverStart < total ? <View style={[styles.extraAudio, {
                marginLeft: voiceoverStart * pixelsPerSecond, width: Math.max(1, Math.min(total - voiceoverStart, voiceoverDuration) * pixelsPerSecond),
                flexDirection: 'row', paddingHorizontal: 0,
              }]}>
                <GestureDetector gesture={voiceGesture('start').enabled(Platform.OS !== 'web')}>
                  <View {...voiceWebDrag('start')} accessibilityLabel="Trim voiceover start" style={styles.voiceEdge} />
                </GestureDetector>
                <GestureDetector gesture={voiceGesture('move').enabled(Platform.OS !== 'web')}>
                  <View {...voiceWebDrag('move')} accessibilityLabel="Move voiceover" style={styles.voiceMove}>
                    <Ionicons name="reorder-two" size={14} color="#20203B" />
                  </View>
                </GestureDetector>
                <Pressable accessibilityRole="button" accessibilityLabel="Edit recorded voiceover" onPress={() => onTool('voiceover')} style={{ flex: 1 }}>
                  <Text style={styles.audioText} numberOfLines={1}>Voiceover</Text>
                </Pressable>
                <GestureDetector gesture={voiceGesture('end').enabled(Platform.OS !== 'web')}>
                  <View {...voiceWebDrag('end')} accessibilityLabel="Trim voiceover end" style={styles.voiceEdge} />
                </GestureDetector>
              </View> : null}
              {soundCues.length ? <View style={[styles.effectLane, { width: timelineWidth }]}>
                {soundCues.filter((cue) => cue.startMs / 1000 < total).map((cue) => {
                  const effect = TIMELINE_SOUND_EFFECTS[cue.soundId];
                  return <Pressable key={cue.id} accessibilityRole="button" accessibilityLabel={`Edit sound effect ${effect.title}`}
                    accessibilityState={{ selected: cue.id === selectedSfx }} onPress={() => onSfxClip(cue.id)}
                    style={[styles.extraAudio, styles.effectCue, cue.id === selectedSfx && styles.sfxSelected, {
                      left: cue.startMs / 1000 * pixelsPerSecond,
                      width: Math.max(18, Math.min((cue.durationMs ?? effect.durationMs) / 1000, total - cue.startMs / 1000) * pixelsPerSecond),
                    }]}><Ionicons name="musical-note" size={12} color="#101326" /></Pressable>;
                })}
              </View> : null}
              {captions && captions.length > 0 ? <View style={[styles.captionLane, { width: timelineWidth }]}>
                {captions.filter((item) => item.start < total && item.end > 0).map((item) => {
                  const left = Math.max(0, item.start) * pixelsPerSecond;
                  const width = Math.max(24, (Math.min(total, item.end) - Math.max(0, item.start)) * pixelsPerSecond);
                  const selected = item.id === selectedCaptionId;
                  return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Caption clip ${item.text}`}
                    accessibilityState={{ selected }} onPress={() => (onSelectCaptionClip ? onSelectCaptionClip(item.id) : onTool('captions'))}
                    style={[styles.captionClip, selected && styles.captionClipSelected, { left, width }]}>
                    <Text numberOfLines={1} style={styles.captionClipText}>{item.text || 'Caption'}</Text>
                  </Pressable>;
                })}
              </View> : null}
            </View>
          </ScrollView>
        </GestureDetector>
        <View pointerEvents="none" style={[styles.playhead, { left: playheadX - 1 }]} />
        {editMode && activeClip?.type === 'video' ? <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          <View accessibilityRole="adjustable" accessibilityLabel="Trim clip start" {...leftTrimPan.panHandlers}
            style={[styles.trimHandle, { left: trimLeftX, top: 29 }]}>
            <View style={styles.trimGrip} />
          </View>
          <View accessibilityRole="adjustable" accessibilityLabel="Trim clip end" {...rightTrimPan.panHandlers}
            style={[styles.trimHandle, { left: trimRightX, top: 29 }]}>
            <View style={styles.trimGrip} />
          </View>
        </View> : null}
        {editMode && activeClip?.type === 'video' ? <View pointerEvents="none" style={styles.trimDuration}>
          <Text style={styles.trimDurationText}>{formatDuration(clipOutputDuration(activeClip, speed))}</Text>
        </View> : null}
      </View>
    </View>
    {renderMagic?.(frames[clips[currentClip]?.id]?.[0])}
    {captionSheet ? <View style={{ height: sheetHeight }}>{captionSheet}</View> : null}
    {captionSheet ? null : <FlatList horizontal data={tools} keyExtractor={(item) => item.id} showsHorizontalScrollIndicator={false} style={[styles.dock, adjustSheetOpen && styles.hiddenSheetContent]}
      contentContainerStyle={styles.dockContent}       renderItem={({ item, index }) =>
        <Pressable accessibilityRole="button" accessibilityLabel={names[index]} accessibilityState={{ selected: item.id === 'edit' && editMode }} hitSlop={hitSlop} onPress={() => {
          if (item.id === 'edit') {
            if (!editMode) setScrollX(scrollXRef.current);
            setEditMode(!editMode);
            return;
          }
          setEditMode(false); onTool(item.id);
        }} style={[styles.tool, { width: toolWidth }, compact && styles.compactTool, item.id === 'edit' && editMode && styles.toolActive, (item.id === 'sound' || item.id === 'voiceover' || item.id === 'sfx') && styles.audioTool]}>
          <Ionicons name={item.icon} color="#FFFFFF" size={item.id === 'sound' || item.id === 'voiceover' || item.id === 'sfx' ? 26 : 23} />
          <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.toolText, (item.id === 'sound' || item.id === 'voiceover' || item.id === 'sfx') && styles.audioToolText]}>{names[index]}</Text>
        </Pressable>} />}
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  header: { height: 48, paddingHorizontal: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  compactBar: { height: 42 },
  headerButton: { width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  next: { backgroundColor: chrome.primary, borderRadius: 12 },
  preview: { alignSelf: 'center', borderRadius: 12, overflow: 'hidden', backgroundColor: '#171717' },
  adjustPreview: { alignSelf: 'stretch', borderRadius: 0 },
  hiddenSheetContent: { display: 'none' },
  transport: { height: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 },
  captionTransport: { height: 40 },
  time: { color: '#FFFFFF', fontSize: 12, fontVariant: ['tabular-nums'], flex: 1 },
  play: { position: 'absolute', left: '50%', marginLeft: -22, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  transportActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  historyButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  timelineRow: { flex: 1, minHeight: 0, flexDirection: 'row', overflow: 'hidden' },
  trackHeader: { width: 52, paddingTop: 42, alignItems: 'center' },
  timelineViewport: { flex: 1, overflow: 'hidden' },
  ruler: { height: 29 },
  tickText: { position: 'absolute', top: 0, width: 40, color: '#AAAAAA', fontSize: 10 },
  tickMark: { position: 'absolute', top: 15, width: 1, height: 8, backgroundColor: '#AAAAAA' },
  minorTick: { position: 'absolute', top: 19, width: 1, height: 4, backgroundColor: '#555555' },
  videoTrack: { flexDirection: 'row', height: 58, alignItems: 'center' },
  selectedClip: { ...StyleSheet.absoluteFillObject, borderWidth: 2, borderColor: '#FFFFFF', borderRadius: 5 },
  filmstrip: { height: 56, flexDirection: 'row', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#232326', borderRadius: 5 },
  add: { width: 44, height: 44, marginLeft: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: '#232326', borderRadius: 8 },
  audio: { height: 34, flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, paddingHorizontal: 9, borderRadius: 8, backgroundColor: '#8FA8FF' },
  audioText: { color: '#101326', flex: 1, fontSize: 12, fontWeight: '600' },
  voiceMove: { width: 14, justifyContent: 'center' },
  voiceEdge: { width: 9, backgroundColor: 'rgba(255,255,255,0.45)', alignSelf: 'stretch' },
  extraAudio: { height: 22, marginTop: 4, borderRadius: 5, backgroundColor: '#B5B0FF', paddingHorizontal: 3, justifyContent: 'center' },
  effectLane: { height: 26 },
  sfxSelected: { borderColor: '#FFFFFF', borderWidth: 2 },
  effectCue: { position: 'absolute', alignItems: 'center' },
  captionLane: { height: 26, marginTop: 6 },
  captionClip: { position: 'absolute', top: 0, height: 26, borderRadius: 6, backgroundColor: '#3A3A3C', paddingHorizontal: 6, justifyContent: 'center', overflow: 'hidden' },
  captionClipSelected: { backgroundColor: '#3B9CFF' },
  captionClipText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  playhead: { position: 'absolute', top: 20, bottom: 0, width: 2, backgroundColor: '#FFFFFF' },
  trimHandle: { position: 'absolute', width: TRIM_HANDLE_W, height: 58, borderRadius: 9, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', zIndex: 4, elevation: 4 },
  trimGrip: { width: 4, height: 26, borderRadius: 2, backgroundColor: chrome.primary },
  trimDuration: { position: 'absolute', top: 2, alignSelf: 'center', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: 'rgba(18,18,18,0.85)' },
  trimDurationText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  dock: { flexGrow: 0, maxHeight: 80 },
  dockContent: { gap: 6, paddingHorizontal: 12, paddingTop: 6 },
  tool: { height: 58, borderRadius: 10, backgroundColor: chrome.control, justifyContent: 'center', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  toolActive: { backgroundColor: chrome.primary },
  compactTool: { height: 50 },
  audioTool: { width: 72, height: 72, borderRadius: 16, backgroundColor: '#242424' },
  audioToolText: { fontSize: 14 },
  toolText: { color: '#FFFFFF', fontSize: 11, textAlign: 'center' },
});
