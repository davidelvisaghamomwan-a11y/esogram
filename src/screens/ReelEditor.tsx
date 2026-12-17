/**
 * Esogram REEL — EDIT REEL Page (new design, MAIN; overrides the old editor).
 *
 *   ┌──────────────────────────────────┐
 *   │ <           Edit Reel        Next│  black #000000, white title,
 *   ├──────────────────────────────────┤  BLUE #2196F3 Next pill
 *   │   ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐   │
 *   │   │  (camera) / user video    │   │  EMPTY user video placeholder:
 *   │   │ USER VIDEO WILL GO HERE    │   │  #2A2A2A + dashed border.
 *   │   │        - EMPTY             │   │  <Video source={{ uri:
 *   │   └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘   │  userSelectedVideo }} /> + effect,
 *   │ [🎞][ clips + BLUE trim handles ] │  text & sticker overlays.
 *   │      0:00 - 0:30                 │  Clips #2A2A2A, trim border/handles
 *   │ ✂ Trim  Aa Text  ☺ Stickers      │  #2196F3, time label white.
 *   │ ♫ Audio ✨ Effects ⚡ Speed        │  Trim white, Text white, Stickers
 *   │ [            Next             ]  │  #FACC15, Audio #EF4444, Effects
 *   └──────────────────────────────────┘  #9333EA, Speed #22C55E.
 *
 * STATE: trimStart, trimEnd, selectedClip, texts, stickers.
 * Back -> "Keep edits?" [Keep / Discard] -> ReelUpload.
 * Empty box -> "Replace video? Edits will be lost." -> gallery -> edits cleared.
 * Trim icon -> panel: Split clip / Delete clip / Reorder clips.
 * Text -> /reel/text, Stickers -> /reel/stickers, Audio -> /reel/audio,
 * Effects -> /reel/effects, Speed -> /reel/speed (all return with changes).
 * Next -> /reel/share. Disabled gray without a video ("Pick a video first.");
 * trimmed video over 90s shows "Trim to 90s or less."
 */
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Image,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNotificationStore } from '@/store/notificationStore';
import { useCreateStore } from '@/store/createStore';
import EffectOverlay from '../components/reel/EffectOverlay';
import StickerVisual from '../components/reel/StickerVisual';
import { reelTextStyle } from '@/lib/reelTextStyles';
import { stickerSummary } from '@/lib/reelStickers';
import {
  formatReelSpeed,
  peekReelDraft,
  resetReelEdits,
  updateReelDraft,
  type ReelAudioTrack,
  type ReelClip,
  type ReelEffect,
  type ReelSpeed,
  type ReelStickerItem,
  type ReelTextItem,
} from '../navigation/reelDraft';
import { fonts2026 } from '../theme/fonts2026';

const BLACK = '#000000';
const WHITE = '#FFFFFF';
const GRAY = '#9CA3AF';
const BLUE = '#2196F3';
const RED = '#EF4444';
const PURPLE = '#9333EA';
const YELLOW = '#FACC15';
const GREEN = '#22C55E';
const BOX_BG = '#2A2A2A';
const BOX_BORDER = '#6B7280';
const DISABLED = '#4B5563';
const MAX_CLIP_SECONDS = 90;

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function timeLabel(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

/* ---------------- Draggable / pinch-to-resize overlay item ---------------- */
function DraggableOverlay({
  x,
  y,
  size,
  width,
  height,
  rotation = 0,
  minSize = 12,
  maxSize = 72,
  selected,
  onSelect,
  onChange,
  onRotate,
  children,
}: {
  x: number;
  y: number;
  size: number;
  width: number;
  height: number;
  rotation?: number;
  minSize?: number;
  maxSize?: number;
  selected: boolean;
  onSelect: () => void;
  onChange: (x: number, y: number, size: number) => void;
  onRotate?: (rotation: number) => void;
  children: ReactNode;
}) {
  const latest = useRef({ x, y, size, rotation });
  latest.current = { x, y, size, rotation };
  const startRef = useRef({ x, y, size, rotation });
  const pinchRef = useRef<{ dist: number; angle: number; size: number; rotation: number } | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onRotateRef = useRef(onRotate);
  onRotateRef.current = onRotate;
  const minSizeRef = useRef(minSize);
  minSizeRef.current = minSize;
  const maxSizeRef = useRef(maxSize);
  maxSizeRef.current = maxSize;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          startRef.current = { ...latest.current };
          pinchRef.current = null;
          onSelectRef.current();
        },
        onPanResponderMove: (event, gesture) => {
          const touches = event.nativeEvent.touches;
          if (touches && touches.length >= 2) {
            const a = touches[0];
            const b = touches[1];
            const dist = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
            const angle = (Math.atan2(b.pageY - a.pageY, b.pageX - a.pageX) * 180) / Math.PI;
            if (!pinchRef.current) {
              pinchRef.current = {
                dist: Math.max(1, dist),
                angle,
                size: startRef.current.size,
                rotation: startRef.current.rotation,
              };
            }
            const nextSize = clamp(
              pinchRef.current.size * (dist / pinchRef.current.dist),
              minSizeRef.current,
              maxSizeRef.current,
            );
            onChangeRef.current(startRef.current.x, startRef.current.y, nextSize);
            onRotateRef.current?.(
              pinchRef.current.rotation + (angle - pinchRef.current.angle),
            );
            return;
          }
          pinchRef.current = null;
          const nx = clamp(startRef.current.x + gesture.dx / Math.max(1, width), 0.06, 0.94);
          const ny = clamp(startRef.current.y + gesture.dy / Math.max(1, height), 0.07, 0.93);
          onChangeRef.current(nx, ny, latest.current.size);
        },
      }),
    [height, width],
  );

  return (
    <View
      style={[
        styles.overlayWrap,
        {
          left: `${x * 100}%` as `${number}%`,
          top: `${y * 100}%` as `${number}%`,
          transform: [
            { translateX: '-50%' },
            { translateY: '-50%' },
            { rotate: `${rotation}deg` },
          ],
        },
        selected ? styles.overlaySelected : null,
      ]}
      {...pan.panHandlers}>
      {children}
    </View>
  );
}

/* ---------------- Draggable text timing bar (start..end) ---------------- */
function TextTimingBar({
  item,
  label,
  duration,
  trackW,
  selected,
  onSelect,
  onChange,
}: {
  item: { start: number; end: number };
  label: string;
  duration: number;
  trackW: number;
  selected: boolean;
  onSelect: () => void;
  onChange: (start: number, end: number) => void;
}) {
  const latest = useRef({ start: item.start, end: item.end });
  latest.current = { start: item.start, end: item.end };
  const origin = useRef({ start: item.start, end: item.end });
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const durationRef = useRef(duration);
  durationRef.current = duration;
  const trackWRef = useRef(trackW);
  trackWRef.current = trackW;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          origin.current = { ...latest.current };
          onSelectRef.current();
        },
        onPanResponderMove: (_event, gesture) => {
          const total = Math.max(1, durationRef.current);
          const span = Math.max(0.1, origin.current.end - origin.current.start);
          const delta = (gesture.dx / Math.max(1, trackWRef.current)) * total;
          const nextStart = clamp(origin.current.start + delta, 0, Math.max(0, total - span));
          onChangeRef.current(nextStart, nextStart + span);
        },
      }),
    [],
  );

  const total = Math.max(1, duration);
  const left = clamp(item.start / total, 0, 1);
  const width = clamp(Math.max(0.06, (item.end - item.start) / total), 0, 1 - left);

  return (
    <View style={styles.textBarRow}>
      <View style={styles.textBarTrack}>
        <View
          style={[
            styles.textBar,
            { left: `${left * 100}%` as `${number}%`, width: `${width * 100}%` as `${number}%` },
            selected ? styles.textBarSelected : null,
          ]}
          {...pan.panHandlers}
          accessibilityRole="adjustable"
          accessibilityLabel={`Text timing ${timeLabel(item.start)} to ${timeLabel(item.end)}`}>
          <Text style={styles.textBarLabel} numberOfLines={1}>
            {label}
          </Text>
          <Text style={styles.textBarTime} numberOfLines={1}>
            {timeLabel(item.start)}–{timeLabel(item.end)}
          </Text>
        </View>
      </View>
    </View>
  );
}

export default function ReelEditor() {
  const insets = useSafeAreaInsets();
  const draft = peekReelDraft();
  const storeVideoUri = useCreateStore.getState().media[0]?.uri ?? null;

  const [video, setVideo] = useState<string | null>(draft.video ?? storeVideoUri);
  const [duration, setDuration] = useState<number>(draft.duration || 15);
  const [trimStart, setTrimStart] = useState<number>(draft.trim.start || 0);
  const [trimEnd, setTrimEnd] = useState<number>(
    draft.trim.end > draft.trim.start ? draft.trim.end : draft.duration || 15,
  );
  const [clips, setClips] = useState<ReelClip[]>(draft.clips);
  const [selectedClip, setSelectedClip] = useState<string>(draft.clips[0]?.id ?? 'clip-1');
  const [texts, setTexts] = useState<ReelTextItem[]>(draft.texts);
  const [stickers, setStickers] = useState<ReelStickerItem[]>(draft.stickers);
  const [audio, setAudio] = useState<ReelAudioTrack | null>(draft.audio);
  const [effect, setEffect] = useState<ReelEffect | null>(draft.effect);
  const [speed, setSpeed] = useState<ReelSpeed>(draft.speed ?? 1);

  const [trimPanelOpen, setTrimPanelOpen] = useState(false);
  const [keepOpen, setKeepOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedOverlay, setSelectedOverlay] = useState<string | null>(null);
  const [trackW, setTrackW] = useState(0);
  const [boxSize, setBoxSize] = useState({ width: 0, height: 0 });

  const trimRef = useRef({ start: trimStart, end: trimEnd, dur: duration });
  useEffect(() => {
    trimRef.current = { start: trimStart, end: trimEnd, dur: duration };
  }, [trimStart, trimEnd, duration]);

  /* ---------------- Load the draft when the page gains focus ---------------- */
  useFocusEffect(
    useCallback(() => {
      const next = peekReelDraft();
      const fallback = useCreateStore.getState().media[0];
      const source = next.video ?? fallback?.uri ?? null;
      const dur = Math.max(1, next.duration || fallback?.duration || 15);
      let trim = next.trim;
      if (!trim || trim.end <= trim.start || trim.end > dur + 0.5) {
        trim = { start: 0, end: dur };
      }
      let nextClips = next.clips;
      if (!nextClips.length) nextClips = [{ id: 'clip-1', start: trim.start, end: trim.end }];
      setVideo(source);
      setDuration(dur);
      setTrimStart(trim.start);
      setTrimEnd(trim.end);
      setClips(nextClips);
      setSelectedClip((current) =>
        nextClips.some((clip) => clip.id === current) ? current : nextClips[0].id,
      );
      setTexts(next.texts);
      setStickers(next.stickers);
      setAudio(next.audio);
      setEffect(next.effect);
      setSpeed(next.speed ?? 1);
      updateReelDraft({ video: source, duration: dur, trim, clips: nextClips });
    }, []),
  );

  /* ---------------- Preview player (user's own video only) ---------------- */
  const player = useVideoPlayer(video ? { uri: video } : null, (instance) => {
    instance.loop = false;
    instance.muted = true;
    instance.playbackRate = speed;
  });

  useEffect(() => {
    player.playbackRate = speed;
  }, [speed, player]);

  useEffect(() => {
    if (video) {
      try {
        player.currentTime = trimRef.current.start;
        player.play();
      } catch {
        // The player is still loading its source.
      }
    } else {
      player.pause();
    }
  }, [video, player]);

  // Keep the preview inside the trim area while it plays.
  useEffect(() => {
    if (!video) return;
    const id = setInterval(() => {
      try {
        const current = player.currentTime ?? 0;
        const { start, end } = trimRef.current;
        if (current >= end - 0.05 || current < start - 0.3) {
          player.currentTime = start;
          if (!player.playing) player.play();
        }
      } catch {
        // Ignore player reads while loading.
      }
    }, 200);
    return () => clearInterval(id);
  }, [video, player]);

  /* ---------------- Audio preview (expo-av, loops with the video) ---------------- */
  const soundRef = useRef<Audio.Sound | null>(null);
  const audioUrl = audio?.url ?? null;

  useEffect(() => {
    let cancelled = false;
    const unload = async () => {
      const sound = soundRef.current;
      soundRef.current = null;
      if (sound) {
        try {
          await sound.stopAsync();
          await sound.unloadAsync();
        } catch {
          // Already unloaded.
        }
      }
    };
    void (async () => {
      await unload();
      if (!audioUrl || cancelled) return;
      try {
        await Audio.setAudioModeAsync({ playsInSilentModeIOS: true, staysActiveInBackground: false });
        const { sound } = await Audio.Sound.createAsync(
          { uri: audioUrl },
          { shouldPlay: true, isLooping: true, volume: 1 },
        );
        if (cancelled) {
          await sound.unloadAsync();
          return;
        }
        soundRef.current = sound;
      } catch {
        // The preview stays silent if the stream cannot load.
      }
    })();
    return () => {
      cancelled = true;
      void unload();
    };
  }, [audioUrl]);

  /* ---------------- Trim handles (blue, draggable) ---------------- */
  const dragStart = useRef(0);

  const seekToTrimStart = useCallback(() => {
    if (!video) return;
    try {
      player.currentTime = trimRef.current.start;
      player.play();
    } catch {
      // Player not ready.
    }
  }, [player, video]);

  const onTimelineLayout = (event: LayoutChangeEvent) => {
    setTrackW(Math.max(1, event.nativeEvent.layout.width));
  };

  const leftHandlePan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          dragStart.current = trimRef.current.start;
          setTrimPanelOpen(false);
        },
        onPanResponderMove: (_event, gesture) => {
          const { end, dur } = trimRef.current;
          const width = Math.max(1, trackW);
          const next = clamp(dragStart.current + (gesture.dx / width) * dur, 0, Math.max(0, end - 1));
          trimRef.current.start = next;
          setTrimStart(next);
        },
        onPanResponderRelease: () => {
          updateReelDraft({ trim: { start: trimRef.current.start, end: trimRef.current.end } });
          seekToTrimStart();
        },
      }),
    [seekToTrimStart, trackW],
  );

  const rightHandlePan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          dragStart.current = trimRef.current.end;
          setTrimPanelOpen(false);
        },
        onPanResponderMove: (_event, gesture) => {
          const { start, dur } = trimRef.current;
          const width = Math.max(1, trackW);
          const next = clamp(dragStart.current + (gesture.dx / width) * dur, Math.min(dur, start + 1), dur);
          trimRef.current.end = next;
          setTrimEnd(next);
        },
        onPanResponderRelease: () => {
          updateReelDraft({ trim: { start: trimRef.current.start, end: trimRef.current.end } });
          seekToTrimStart();
        },
      }),
    [seekToTrimStart, trackW],
  );

  const leftPct = duration > 0 ? clamp(trimStart / duration, 0, 1) : 0;
  const rightPct = duration > 0 ? clamp(trimEnd / duration, 0, 1) : 1;
  const trimWidthPct = Math.max(0.02, rightPct - leftPct);

  /* ---------------- Trim panel actions ---------------- */
  const persistClips = (next: ReelClip[]) => {
    setClips(next);
    updateReelDraft({ clips: next });
  };

  const onSplitClip = () => {
    const target = clips.find((clip) => clip.id === selectedClip) ?? clips[0];
    if (!target) return;
    let playhead = trimStart;
    try {
      playhead = player.currentTime ?? trimStart;
    } catch {
      playhead = trimStart;
    }
    if (playhead <= target.start + 0.3 || playhead >= target.end - 0.3) {
      flash('Move the playhead inside the clip to split it.');
      return;
    }
    const index = clips.findIndex((clip) => clip.id === target.id);
    const first: ReelClip = { id: `${target.id}-a${Date.now()}`, start: target.start, end: playhead };
    const second: ReelClip = { id: `${target.id}-b${Date.now()}`, start: playhead, end: target.end };
    const next = [...clips.slice(0, index), first, second, ...clips.slice(index + 1)];
    persistClips(next);
    setSelectedClip(second.id);
    flash('Clip split into 2 clips');
  };

  const onDeleteClip = () => {
    if (clips.length <= 1) {
      flash('Keep at least one clip.');
      return;
    }
    const next = clips.filter((clip) => clip.id !== selectedClip);
    const safe = next.length ? next : clips;
    const start = Math.min(...safe.map((clip) => clip.start));
    const end = Math.max(...safe.map((clip) => clip.end));
    persistClips(safe);
    setTrimStart(start);
    setTrimEnd(end);
    updateReelDraft({ trim: { start, end } });
    setSelectedClip(safe[0].id);
    flash('Selected clip deleted');
  };

  const onReorderClips = () => {
    if (clips.length <= 1) {
      flash('Add another clip to reorder.');
      return;
    }
    const index = clips.findIndex((clip) => clip.id === selectedClip);
    if (index < 0) return;
    // Rotate the selected clip to the end of the timeline.
    const next = [...clips.slice(0, index), ...clips.slice(index + 1), clips[index]];
    persistClips(next);
    flash('Clip reordered to the end');
  };

  /* ---------------- Replace video ---------------- */
  const confirmReplaceVideo = async () => {
    setReplaceOpen(false);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        flash('Allow photo access to pick a video.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 1 });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const nextDuration = Math.max(1, Math.round((asset.duration ?? 15_000) / 1000));
      const nextTrim = { start: 0, end: nextDuration };
      const nextClips: ReelClip[] = [{ id: 'clip-1', start: 0, end: nextDuration }];
      setVideo(asset.uri);
      setDuration(nextDuration);
      setTrimStart(0);
      setTrimEnd(nextDuration);
      setClips(nextClips);
      setSelectedClip('clip-1');
      setTexts([]);
      setStickers([]);
      setSelectedOverlay(null);
      updateReelDraft({
        video: asset.uri,
        duration: nextDuration,
        trim: nextTrim,
        clips: nextClips,
        texts: [],
        stickers: [],
      });
      flash('Video replaced. Edits cleared.');
    } catch {
      flash('Could not open the gallery.');
    }
  };

  /* ---------------- Back / Next ---------------- */
  const goUpload = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/reel/upload' as never);
  };

  const onKeep = () => {
    setKeepOpen(false);
    updateReelDraft({ trim: { start: trimStart, end: trimEnd }, clips, texts, stickers });
    flash('Edits kept');
    goUpload();
  };

  const onDiscard = () => {
    setKeepOpen(false);
    resetReelEdits(duration);
    const nextTrim = { start: 0, end: duration };
    const nextClips: ReelClip[] = [{ id: 'clip-1', start: 0, end: duration }];
    setTrimStart(0);
    setTrimEnd(duration);
    setClips(nextClips);
    setSelectedClip('clip-1');
    setTexts([]);
    setStickers([]);
    goUpload();
  };

  const onNext = () => {
    if (!video) {
      setError('Pick a video first.');
      return;
    }
    const length = trimEnd - trimStart;
    if (length > MAX_CLIP_SECONDS) {
      setError('Trim to 90s or less.');
      return;
    }
    setError(null);
    updateReelDraft({ trim: { start: trimStart, end: trimEnd }, clips, texts, stickers });
    router.push('/reel/share' as never);
  };

  const nextDisabled = !video;

  const updateText = (id: string, patch: Partial<ReelTextItem>) => {
    const next = texts.map((item) => (item.id === id ? { ...item, ...patch } : item));
    setTexts(next);
    updateReelDraft({ texts: next });
  };

  const updateSticker = (id: string, patch: Partial<ReelStickerItem>) => {
    const next = stickers.map((item) => (item.id === id ? { ...item, ...patch } : item));
    setStickers(next);
    updateReelDraft({ stickers: next });
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top bar: back <, Edit Reel, Next pill */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.topIcon}
          onPress={() => setKeepOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Back, keep edits">
          <Ionicons name="chevron-back" size={30} color={WHITE} />
        </Pressable>
        <Text style={styles.topTitle}>Edit Reel</Text>
        <Pressable
          style={[styles.topNext, nextDisabled ? styles.nextDisabled : null]}
          onPress={onNext}
          disabled={nextDisabled}
          accessibilityRole="button"
          accessibilityLabel="Next"
          accessibilityState={{ disabled: nextDisabled }}>
          <Text style={styles.topNextText}>Next</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Video box: empty placeholder, user video, overlays */}
        <Pressable
          style={styles.videoBox}
          onPress={() => setReplaceOpen(true)}
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            setBoxSize({ width, height });
          }}
          accessibilityRole="button"
          accessibilityLabel="Replace video">
          {video ? (
            <VideoView
              player={player}
              style={styles.userVideo}
              nativeControls={false}
              contentFit="cover"
              pointerEvents="none"
            />
          ) : (
            <View style={styles.emptyVideo} pointerEvents="none">
              <Ionicons name="videocam-outline" size={66} color={BOX_BORDER} />
              <Text style={styles.emptyText}>{'USER VIDEO WILL GO HERE -\nEMPTY'}</Text>
            </View>
          )}
          <EffectOverlay effect={effect} rounded={20} />

          {/* Text overlays on top of the video */}
          {texts.map((item) => (
            <DraggableOverlay
              key={item.id}
              x={item.x}
              y={item.y}
              size={item.size}
              rotation={item.rotation ?? 0}
              width={boxSize.width}
              height={boxSize.height}
              selected={selectedOverlay === item.id}
              onSelect={() => setSelectedOverlay(item.id)}
              onChange={(x, y, size) => updateText(item.id, { x, y, size })}
              onRotate={(nextRotation) => updateText(item.id, { rotation: nextRotation })}>
              <Text
                style={[
                  styles.overlayText,
                  reelTextStyle(item.font ?? 'classic', item.color, item.size),
                  item.style === 'box' ? styles.textBox : null,
                ]}>
                {item.text}
              </Text>
            </DraggableOverlay>
          ))}

          {/* Sticker overlays on top of the video */}
          {stickers.map((item) => (
            <DraggableOverlay
              key={item.id}
              x={item.x}
              y={item.y}
              size={(item.size || 1) * 40}
              minSize={20}
              maxSize={80}
              rotation={item.rotation ?? 0}
              width={boxSize.width}
              height={boxSize.height}
              selected={selectedOverlay === item.id}
              onSelect={() => setSelectedOverlay(item.id)}
              onChange={(x, y, size) => updateSticker(item.id, { x, y, size: size / 40 })}
              onRotate={(nextRotation) => updateSticker(item.id, { rotation: nextRotation })}>
              <StickerVisual item={item} />
            </DraggableOverlay>
          ))}
        </Pressable>

        {/* Timeline: film icon, dark clips, BLUE trim border + handles, time */}
        <View style={styles.timelineRow}>
          <MaterialCommunityIcons name="filmstrip" size={24} color={WHITE} />
          <View style={styles.timelineTrack} onLayout={onTimelineLayout}>
            {trackW > 0
              ? clips.map((clip) => {
                  const left = clamp(clip.start / Math.max(1, duration), 0, 1) * trackW;
                  const width = Math.max(
                    14,
                    clamp((clip.end - clip.start) / Math.max(1, duration), 0, 1) * trackW,
                  );
                  const active = clip.id === selectedClip;
                  return (
                    <Pressable
                      key={clip.id}
                      onPress={() => setSelectedClip(clip.id)}
                      style={[
                        styles.clipBlock,
                        { left, width },
                        active ? styles.clipBlockActive : null,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Select clip ${clip.id}`}>
                      <View style={styles.clipMountain} />
                    </Pressable>
                  );
                })
              : null}

            {/* Blue trim frame + draggable handles */}
            {trackW > 0 ? (
              <View
                pointerEvents="none"
                style={[
                  styles.trimFrame,
                  { left: leftPct * trackW, width: trimWidthPct * trackW },
                ]}
              />
            ) : null}
            {trackW > 0 ? (
              <View
                style={[styles.handleHit, { left: leftPct * trackW - 16 }]}
                {...leftHandlePan.panHandlers}
                accessibilityRole="adjustable"
                accessibilityLabel="Trim start handle">
                <View style={styles.handleBar}>
                  <View style={styles.handleLine} />
                  <View style={styles.handleLine} />
                </View>
              </View>
            ) : null}
            {trackW > 0 ? (
              <View
                style={[styles.handleHit, { left: rightPct * trackW - 16 }]}
                {...rightHandlePan.panHandlers}
                accessibilityRole="adjustable"
                accessibilityLabel="Trim end handle">
                <View style={styles.handleBar}>
                  <View style={styles.handleLine} />
                  <View style={styles.handleLine} />
                </View>
              </View>
            ) : null}
          </View>
        </View>
        <Text style={styles.timeLabel}>
          {timeLabel(trimStart)} - {timeLabel(trimEnd)}
        </Text>

        {/* Text timing bars: drag a bar to change the text start/end time */}
        {texts.map((item) => (
          <TextTimingBar
            key={`text-bar-${item.id}`}
            item={item}
            label={item.text}
            duration={duration}
            trackW={trackW}
            selected={selectedOverlay === item.id}
            onSelect={() => setSelectedOverlay(item.id)}
            onChange={(start, end) => updateText(item.id, { start, end })}
          />
        ))}

        {/* Sticker timing bars: drag a bar to change the sticker start/end time */}
        {stickers.map((item) => (
          <TextTimingBar
            key={`sticker-bar-${item.id}`}
            item={item}
            label={`${stickerSummary(item)}`}
            duration={duration}
            trackW={trackW}
            selected={selectedOverlay === item.id}
            onSelect={() => setSelectedOverlay(item.id)}
            onChange={(start, end) => updateSticker(item.id, { start, end })}
          />
        ))}

        {/* Trim panel: Split clip / Delete clip / Reorder clips */}
        {trimPanelOpen ? (
          <View style={styles.trimPanel}>
            <Pressable style={styles.trimAction} onPress={onSplitClip} accessibilityRole="button" accessibilityLabel="Split clip">
              <Ionicons name="cut-outline" size={20} color={WHITE} />
              <Text style={styles.trimActionText}>Split clip</Text>
            </Pressable>
            <Pressable style={styles.trimAction} onPress={onDeleteClip} accessibilityRole="button" accessibilityLabel="Delete clip">
              <Ionicons name="trash-outline" size={20} color={RED} />
              <Text style={styles.trimActionText}>Delete clip</Text>
            </Pressable>
            <Pressable style={styles.trimAction} onPress={onReorderClips} accessibilityRole="button" accessibilityLabel="Reorder clips">
              <Ionicons name="swap-horizontal-outline" size={20} color={WHITE} />
              <Text style={styles.trimActionText}>Reorder clips</Text>
            </Pressable>
            <Pressable style={styles.trimDone} onPress={() => setTrimPanelOpen(false)} accessibilityRole="button" accessibilityLabel="Close trim panel">
              <Text style={styles.trimActionText}>Done</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Tools row: Trim, Text, Stickers, Audio, Effects, Speed */}
        <View style={styles.toolsRow}>
          <Pressable
            style={styles.toolBtn}
            onPress={() => router.push('/reel/trim' as never)}
            accessibilityRole="button"
            accessibilityLabel="Trim">
            <Ionicons name="cut-outline" size={30} color={WHITE} />
            <Text style={styles.toolLabel}>Trim</Text>
          </Pressable>
          <Pressable
            style={styles.toolBtn}
            onPress={() => router.push('/reel/text' as never)}
            accessibilityRole="button"
            accessibilityLabel="Text">
            <Text style={styles.aaIcon}>Aa</Text>
            <Text style={styles.toolLabel}>Text</Text>
          </Pressable>
          <Pressable
            style={styles.toolBtn}
            onPress={() => router.push('/reel/stickers' as never)}
            accessibilityRole="button"
            accessibilityLabel="Stickers">
            <Ionicons name="happy-outline" size={32} color={YELLOW} />
            <Text style={styles.toolLabel}>Stickers</Text>
          </Pressable>
          <Pressable
            style={styles.toolBtn}
            onPress={() => router.push('/reel/audio?from=editor' as never)}
            accessibilityRole="button"
            accessibilityLabel="Audio">
            <MaterialCommunityIcons name="music-note" size={32} color={RED} />
            <Text style={styles.toolLabel}>Audio</Text>
          </Pressable>
          <Pressable
            style={styles.toolBtn}
            onPress={() => router.push('/reel/effects' as never)}
            accessibilityRole="button"
            accessibilityLabel="Effects">
            <Ionicons name="sparkles" size={28} color={PURPLE} />
            <Text style={styles.toolLabel}>Effects</Text>
          </Pressable>
          <Pressable
            style={styles.toolBtn}
            onPress={() => router.push('/reel/speed' as never)}
            accessibilityRole="button"
            accessibilityLabel={`Speed ${formatReelSpeed(speed)}`}>
            <MaterialCommunityIcons name="speedometer" size={30} color={GREEN} />
            <Text style={styles.toolLabel}>Speed</Text>
          </Pressable>
        </View>

        {/* Attached edits summary: audio, effect, speed */}
        <Text style={styles.metaText} numberOfLines={1}>
          {audio ? `♫ ${audio.title}` : 'No audio'} · {effect ? effect.name : 'Normal'} ·{' '}
          {formatReelSpeed(speed)}
        </Text>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </ScrollView>

      {/* Bottom Next */}
      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable
          style={[styles.nextBtn, nextDisabled ? styles.nextDisabled : null]}
          onPress={onNext}
          disabled={nextDisabled}
          accessibilityRole="button"
          accessibilityLabel="Next"
          accessibilityState={{ disabled: nextDisabled }}>
          <Text style={styles.nextText}>Next</Text>
        </Pressable>
      </View>

      {/* Back: Keep edits? [Keep / Discard] */}
      <Modal visible={keepOpen} transparent animationType="fade" onRequestClose={() => setKeepOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Keep edits?</Text>
            <Text style={styles.modalText}>Your trim, text, stickers, audio, effect and speed stay on this reel.</Text>
            <View style={styles.modalBtns}>
              <Pressable
                style={styles.modalGray}
                onPress={onDiscard}
                accessibilityRole="button"
                accessibilityLabel="Discard edits">
                <Text style={styles.modalGrayText}>Discard</Text>
              </Pressable>
              <Pressable
                style={styles.modalBlue}
                onPress={onKeep}
                accessibilityRole="button"
                accessibilityLabel="Keep edits">
                <Text style={styles.modalBlueText}>Keep</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Replace video? Edits will be lost. */}
      <Modal visible={replaceOpen} transparent animationType="fade" onRequestClose={() => setReplaceOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Replace video?</Text>
            <Text style={styles.modalText}>Edits will be lost. Your trim, text and stickers will be cleared.</Text>
            <View style={styles.modalBtns}>
              <Pressable
                style={styles.modalGray}
                onPress={() => setReplaceOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Cancel">
                <Text style={styles.modalGrayText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={styles.modalBlue}
                onPress={() => void confirmReplaceVideo()}
                accessibilityRole="button"
                accessibilityLabel="Replace video">
                <Text style={styles.modalBlueText}>Replace</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: BLACK,
  },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  topIcon: {
    width: 44,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    flex: 1,
    textAlign: 'center',
    color: WHITE,
    fontSize: 23,
    fontFamily: fonts2026.sansBold,
  },
  topNext: {
    minWidth: 78,
    height: 40,
    borderRadius: 20,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    marginRight: 4,
  },
  topNextText: {
    color: WHITE,
    fontSize: 17,
    fontFamily: fonts2026.sansSemiBold,
  },
  nextDisabled: {
    backgroundColor: DISABLED,
  },
  content: {
    paddingBottom: 12,
  },
  videoBox: {
    marginTop: 8,
    marginHorizontal: 40,
    height: 340,
    borderRadius: 20,
    backgroundColor: BOX_BG,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BOX_BORDER,
    overflow: 'hidden',
  },
  userVideo: {
    width: '100%',
    height: '100%',
  },
  emptyVideo: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 18,
  },
  emptyText: {
    color: GRAY,
    fontSize: 16,
    lineHeight: 23,
    letterSpacing: 0.5,
    textAlign: 'center',
    fontFamily: fonts2026.sansMedium,
  },
  overlayWrap: {
    position: 'absolute',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: 8,
    maxWidth: '88%',
  },
  overlaySelected: {
    borderColor: 'rgba(255,255,255,0.85)',
    borderStyle: 'dashed',
  },
  overlayText: {
    textAlign: 'center',
  },
  textBox: {
    backgroundColor: 'rgba(0,0,0,0.62)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    overflow: 'hidden',
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    marginHorizontal: 14,
    paddingHorizontal: 10,
    height: 78,
    borderRadius: 14,
    backgroundColor: '#1A1A1A',
    borderWidth: 1,
    borderColor: '#2A2A2A',
  },
  timelineTrack: {
    flex: 1,
    height: 54,
    borderRadius: 8,
    backgroundColor: '#222222',
    overflow: 'visible',
    position: 'relative',
  },
  clipBlock: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: BOX_BG,
    borderRightWidth: 1,
    borderRightColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  clipBlockActive: {
    backgroundColor: '#3A3A3A',
  },
  clipMountain: {
    width: 18,
    height: 18,
    borderRadius: 4,
    backgroundColor: '#555555',
    transform: [{ rotate: '45deg' }],
  },
  trimFrame: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderWidth: 2,
    borderColor: BLUE,
    borderRadius: 6,
  },
  handleHit: {
    position: 'absolute',
    top: -6,
    width: 32,
    height: 66,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  handleBar: {
    width: 14,
    height: 46,
    borderRadius: 5,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  handleLine: {
    width: 8,
    height: 2,
    borderRadius: 1,
    backgroundColor: WHITE,
  },
  timeLabel: {
    color: WHITE,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 6,
    fontFamily: fonts2026.sansMedium,
  },
  trimPanel: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 10,
    padding: 10,
    borderRadius: 14,
    backgroundColor: '#1A1A1A',
  },
  trimAction: {
    flex: 1,
    minWidth: 88,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#2A2A2A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
  },
  trimDone: {
    flex: 1,
    minWidth: 88,
    height: 40,
    borderRadius: 10,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trimActionText: {
    color: WHITE,
    fontSize: 13,
    fontFamily: fonts2026.sansSemiBold,
  },
  toolsRow: {
    flexDirection: 'row',
    marginTop: 14,
    paddingHorizontal: 4,
  },
  toolBtn: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  toolLabel: {
    color: WHITE,
    fontSize: 12,
    fontFamily: fonts2026.sansMedium,
  },
  aaIcon: {
    color: WHITE,
    fontSize: 24,
    lineHeight: 30,
    fontFamily: fonts2026.sansBold,
  },
  textBarRow: {
    marginTop: 8,
    marginHorizontal: 18,
    height: 26,
  },
  textBarTrack: {
    flex: 1,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#1A1A1A',
    position: 'relative',
    overflow: 'hidden',
  },
  textBar: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: 8,
    backgroundColor: '#3A3A3A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  textBarSelected: {
    backgroundColor: BLUE,
  },
  textBarLabel: {
    flex: 1,
    color: WHITE,
    fontSize: 11,
    fontFamily: fonts2026.sansSemiBold,
  },
  textBarTime: {
    color: WHITE,
    fontSize: 10,
    marginLeft: 4,
    fontFamily: fonts2026.mono,
  },
  metaText: {
    color: GRAY,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
    paddingHorizontal: 16,
    fontFamily: fonts2026.sans,
  },
  errorText: {
    color: RED,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 6,
    fontFamily: fonts2026.sansMedium,
  },
  bottomBar: {
    paddingHorizontal: 18,
    paddingTop: 8,
    backgroundColor: BLACK,
  },
  nextBtn: {
    height: 54,
    borderRadius: 16,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextText: {
    color: WHITE,
    fontSize: 19,
    fontFamily: fonts2026.sansSemiBold,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#1A1A1A',
    borderRadius: 18,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 16,
  },
  modalTitle: {
    color: WHITE,
    fontSize: 20,
    fontFamily: fonts2026.sansBold,
    textAlign: 'center',
  },
  modalText: {
    color: GRAY,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts2026.sans,
    textAlign: 'center',
    marginTop: 6,
  },
  modalBtns: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
  },
  modalGray: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#2A2A2A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalGrayText: {
    color: WHITE,
    fontSize: 16,
    fontFamily: fonts2026.sansSemiBold,
  },
  modalBlue: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBlueText: {
    color: WHITE,
    fontSize: 16,
    fontFamily: fonts2026.sansBold,
  },
});
