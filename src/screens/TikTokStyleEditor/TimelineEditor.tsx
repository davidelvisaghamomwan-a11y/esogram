/**
 * CapCut-style timeline Edit section (Phase 3).
 *
 * A full-screen timeline built on the same useEditorStore state and the same
 * export pipeline as TikTokStyleEditor: every control writes the state that
 * the final export reads. Tools that the existing export cannot bake are not
 * shown (see the final Phase 3 report).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ResizeMode, Video } from 'expo-av';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as VideoThumbnails from 'expo-video-thumbnails';
import {
  clipIndexAtTime,
  clipOutputDuration,
  effectiveClipSpeed,
  sourceAtTimeline,
  timelineDuration,
  timelineStartOf,
  useEditorStore,
} from '@/src/store/editorStore';
import type { MediaAsset, TextFont } from '@/src/types/create';
import { FILTER_PRESETS, filterLook, type FilterPresetDef } from '@/src/data/editorPresets';
import { REEL_EFFECTS } from '@/lib/reelEffects';
import { VIDEO_SIZE_OPTIONS, type VideoSize } from '@/lib/media/editorTimeline';
import { useMusicStore } from '@/store/musicStore';
import { CustomSlider } from '@/components/create/editor/CustomSlider';
import { StickerOverlayNode, TextOverlayNode } from './overlays';
import type { CaptionItem, MusicChoice } from './editorData';
import { lookFilterStyle } from '@/src/utils/filters';

type SlideFilter = { name: FilterPresetDef['name']; intensity: number };

export type TimelineEditorProps = {
  onClose: () => void;
  slideFilters: Record<string, SlideFilter>;
  onChangeSlideFilters: (value: Record<string, SlideFilter>) => void;
  captions: CaptionItem[];
  onChangeCaptions: (value: CaptionItem[]) => void;
  music: MusicChoice | null;
  onChangeMusic: (value: MusicChoice | null) => void;
  musicVolume: number;
  onChangeMusicVolume: (value: number) => void;
  originalVolume: number;
  onChangeOriginalVolume: (value: number) => void;
  effectId: string;
  onChangeEffectId: (value: string) => void;
  videoSize: VideoSize;
  onChangeVideoSize: (value: VideoSize) => void;
};

type Sheet = 'edit' | 'sound' | 'text' | 'effects' | 'magic' | 'captions' | 'overlay' | 'stickers' | 'filters' | 'adjust';

const TOOLS: { id: Sheet; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'edit', label: 'Edit', icon: 'cut-outline' },
  { id: 'sound', label: 'Sound', icon: 'musical-note' },
  { id: 'text', label: 'Text', icon: 'text' },
  { id: 'effects', label: 'Effects', icon: 'sparkles' },
  { id: 'magic', label: 'Magic', icon: 'color-wand-outline' },
  { id: 'captions', label: 'Captions', icon: 'chatbox-ellipses-outline' },
  { id: 'overlay', label: 'Overlay', icon: 'albums-outline' },
  { id: 'stickers', label: 'Stickers', icon: 'happy-outline' },
  { id: 'filters', label: 'Filters', icon: 'color-filter-outline' },
  { id: 'adjust', label: 'Adjust', icon: 'options-outline' },
];

const EMOJIS = ['😀', '😂', '😍', '🔥', '❤️', '✨', '🎉', '👏', '💯', '😎', '🥳', '💫'];
const TEXT_FONTS: TextFont[] = ['Classic', 'Modern', 'Bold', 'Comic'];
const TEXT_COLORS = ['#FFFFFF', '#000000', '#FF2D55', '#FFD60A', '#30D158', '#0A84FF', '#BF5AF2'];

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function timeLabel(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

function PreviewVideo({
  uri,
  clipId,
  seekSeconds,
  shouldPlay,
  rate,
  volume,
  style,
}: {
  uri: string;
  clipId: string;
  seekSeconds: number;
  shouldPlay: boolean;
  rate: number;
  volume: number;
  style: object;
}) {
  const ref = useRef<Video | null>(null);
  const seekRef = useRef(seekSeconds);
  seekRef.current = seekSeconds;
  useEffect(() => {
    void ref.current?.setPositionAsync(Math.max(0, seekRef.current * 1000)).catch(() => {});
  }, [uri, clipId]);
  useEffect(() => {
    if (!shouldPlay) void ref.current?.setPositionAsync(Math.max(0, seekRef.current * 1000)).catch(() => {});
  }, [shouldPlay, seekSeconds]);
  useEffect(() => {
    void ref.current?.setStatusAsync({ shouldPlay, rate, volume }).catch(() => {});
  }, [shouldPlay, rate, volume]);
  return (
    <Video
      ref={ref}
      source={{ uri }}
      shouldPlay={shouldPlay}
      rate={rate}
      volume={volume}
      resizeMode={ResizeMode.CONTAIN}
      style={style}
    />
  );
}

function TimelineClip({
  clip,
  index,
  selected,
  startSec,
  durSec,
  pps,
  thumb,
  onSelect,
  onScrub,
  onReorder,
  onTrim,
  onTrimStart,
  onTrimEnd,
}: {
  clip: ReturnType<typeof useEditorStore.getState>['clips'][number];
  index: number;
  selected: boolean;
  startSec: number;
  durSec: number;
  pps: number;
  thumb?: string;
  onSelect: (index: number) => void;
  onScrub: (dx: number) => void;
  onReorder: (from: number, to: number) => void;
  onTrim: (index: number, start: number, end: number) => void;
  onTrimStart: () => void;
  onTrimEnd: () => void;
}) {
  const [dragDx, setDragDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const state = useRef({ timer: null as ReturnType<typeof setTimeout> | null, dragging: false, scrub: false, dx: 0 });
  const latest = useRef({ index, startSec, durSec, pps, clip, onSelect, onScrub, onReorder });
  latest.current = { index, startSec, durSec, pps, clip, onSelect, onScrub, onReorder };

  const body = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          scrubAnchor.current = null;
          state.current.timer = setTimeout(() => {
            state.current.dragging = true;
            setDragging(true);
          }, 380);
        },
        onPanResponderMove: (_e, g) => {
          if (state.current.dragging) {
            state.current.dx = g.dx;
            setDragDx(g.dx);
            return;
          }
          if (Math.abs(g.dx) > 7) {
            if (state.current.timer) clearTimeout(state.current.timer);
            state.current.timer = null;
            state.current.scrub = true;
            latest.current.onScrub(g.dx);
          }
        },
        onPanResponderRelease: (_e, g) => {
          if (state.current.timer) clearTimeout(state.current.timer);
          state.current.timer = null;
          if (state.current.dragging) {
            const width = Math.max(24, latest.current.durSec * latest.current.pps);
            const steps = Math.round(g.dx / width);
            const to = clamp(latest.current.index + steps, 0, useEditorStore.getState().clips.length - 1);
            latest.current.onReorder(latest.current.index, to);
            setDragDx(0);
            setDragging(false);
          } else if (!state.current.scrub) {
            latest.current.onSelect(latest.current.index);
          }
          state.current.dragging = false;
          state.current.scrub = false;
          state.current.dx = 0;
        },
        onPanResponderTerminate: () => {
          if (state.current.timer) clearTimeout(state.current.timer);
          state.current.timer = null;
          state.current.dragging = false;
          state.current.scrub = false;
          setDragDx(0);
          setDragging(false);
        },
      }),
    []
  );

  const makeHandle = (edge: 'left' | 'right') =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        onTrimStart();
        state.current.dx = 0;
      },
      onPanResponderMove: (_e, g) => {
        const c = latest.current;
        const speedFactor = effectiveClipSpeed(c.clip, useEditorStore.getState().speed);
        const deltaSource = (g.dx / c.pps) * speedFactor;
        const minimum = 0.5 * speedFactor;
        if (edge === 'left') {
          const nextStart = clamp(c.clip.start + deltaSource, 0, c.clip.end - minimum);
          onTrim(c.index, nextStart, c.clip.end);
        } else {
          const nextEnd = clamp(c.clip.end + deltaSource, c.clip.start + minimum, c.clip.sourceDuration);
          onTrim(c.index, c.clip.start, nextEnd);
        }
      },
      onPanResponderRelease: () => onTrimEnd(),
      onPanResponderTerminate: () => onTrimEnd(),
    });

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const leftHandle = useMemo(() => makeHandle('left'), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rightHandle = useMemo(() => makeHandle('right'), []);

  return (
    <View
      {...body.panHandlers}
      style={[
        styles.clip,
        selected && styles.clipSelected,
        dragging && styles.clipDragging,
        { left: startSec * pps, width: Math.max(24, durSec * pps), transform: [{ translateX: dragDx }] },
      ]}>
      {thumb ? (
        <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.clipFallback]}>
          <Ionicons name={clip.type === 'photo' ? 'image' : 'videocam'} size={18} color="#8E8E93" />
        </View>
      )}
      <View style={styles.clipShade} />
      <Text numberOfLines={1} style={styles.clipLabel}>
        {clip.type === 'photo' ? 'Photo' : `${durSec.toFixed(1)}s`}
      </Text>
      <View {...leftHandle.panHandlers} style={[styles.trimHandle, styles.trimLeft]} />
      <View {...rightHandle.panHandlers} style={[styles.trimHandle, styles.trimRight]} />
    </View>
  );
}

function EdgeBlock({
  left,
  width,
  top,
  color,
  label,
  selected,
  onSelect,
  onResizeStart,
  onResize,
}: {
  left: number;
  width: number;
  top: number;
  color: string;
  label: string;
  selected: boolean;
  onSelect: () => void;
  onResizeStart: () => void;
  onResize: (edge: 'left' | 'right', dx: number) => void;
}) {
  const latest = useRef({ onResize, onSelect, onResizeStart });
  latest.current = { onResize, onSelect, onResizeStart };
  const leftPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => latest.current.onResizeStart(),
        onPanResponderMove: (_e, g) => latest.current.onResize('left', g.dx),
      }),
    []
  );
  const rightPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => latest.current.onResizeStart(),
        onPanResponderMove: (_e, g) => latest.current.onResize('right', g.dx),
      }),
    []
  );
  return (
    <Pressable
      onPress={onSelect}
      style={[styles.edgeBlock, { left, width: Math.max(18, width), top, backgroundColor: color }, selected && styles.edgeBlockSelected]}>
      <Text numberOfLines={1} style={styles.edgeBlockLabel}>{label}</Text>
      <View {...leftPan.panHandlers} style={[styles.blockHandle, styles.trimLeft]} />
      <View {...rightPan.panHandlers} style={[styles.blockHandle, styles.trimRight]} />
    </Pressable>
  );
}

export default function TimelineEditor(props: TimelineEditorProps) {
  const {
    onClose,
    slideFilters,
    onChangeSlideFilters,
    captions,
    onChangeCaptions,
    music,
    onChangeMusic,
    musicVolume,
    onChangeMusicVolume,
    originalVolume,
    onChangeOriginalVolume,
    effectId,
    onChangeEffectId,
    videoSize,
    onChangeVideoSize,
  } = props;
  const { width: W, height: H } = useWindowDimensions();
  const clips = useEditorStore((s) => s.clips);
  const currentClip = useEditorStore((s) => s.currentClip);
  const speed = useEditorStore((s) => s.speed);
  const playhead = useEditorStore((s) => s.playhead);
  const texts = useEditorStore((s) => s.texts);
  const stickers = useEditorStore((s) => s.stickers);
  const setState = useEditorStore.setState;
  const setPlayhead = useEditorStore((s) => s.setPlayhead);
  const setCurrentClip = useEditorStore((s) => s.setCurrentClip);
  const setSpeed = useEditorStore((s) => s.setSpeed);
  const splitAtPlayhead = useEditorStore((s) => s.splitAtPlayhead);
  const discardClip = useEditorStore((s) => s.discardClip);
  const duplicateClip = useEditorStore((s) => s.duplicateClip);
  const reorderClip = useEditorStore((s) => s.reorderClip);
  const replaceClip = useEditorStore((s) => s.replaceClip);
  const appendMedia = useEditorStore((s) => s.appendMedia);
  const addText = useEditorStore((s) => s.addText);
  const updateText = useEditorStore((s) => s.updateText);
  const removeText = useEditorStore((s) => s.removeText);
  const addSticker = useEditorStore((s) => s.addSticker);
  const updateSticker = useEditorStore((s) => s.updateSticker);
  const removeSticker = useEditorStore((s) => s.removeSticker);
  const setStickerSpan = useEditorStore((s) => s.setStickerSpan);
  const hydrateMusic = useMusicStore((s) => s.hydrate);
  const libraryTracks = useMusicStore((s) => s.tracks);

  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [selectedClipIndex, setSelectedClipIndex] = useState(currentClip);
  const [selectedTrack, setSelectedTrack] = useState<{ kind: 'text' | 'sticker' | 'caption'; id: string } | null>(null);
  const [zoom, setZoom] = useState(64); // px per second
  const [playing, setPlaying] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [newCaptionText, setNewCaptionText] = useState('Caption');
  const [pickerBusy, setPickerBusy] = useState(false);
  const [historyTick, setHistoryTick] = useState(0);

  const history = useRef<Snapshot[]>([]);
  const redoStack = useRef<Snapshot[]>([]);
  const lastPush = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const propsRef = useRef(props);
  propsRef.current = props;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  type Snapshot = {
    store: ReturnType<typeof pickStore>;
    slideFilters: Record<string, SlideFilter>;
    captions: CaptionItem[];
    music: MusicChoice | null;
    musicVolume: number;
    originalVolume: number;
    effectId: string;
    videoSize: VideoSize;
  };
  function pickStore() {
    const s = useEditorStore.getState();
    return {
      clips: s.clips,
      currentClip: s.currentClip,
      trimStart: s.trimStart,
      trimEnd: s.trimEnd,
      playhead: s.playhead,
      speed: s.speed,
      texts: s.texts,
      stickers: s.stickers,
    };
  }
  const capture = useCallback((): Snapshot => {
    const p = propsRef.current;
    return {
      store: pickStore(),
      slideFilters: p.slideFilters,
      captions: p.captions,
      music: p.music,
      musicVolume: p.musicVolume,
      originalVolume: p.originalVolume,
      effectId: p.effectId,
      videoSize: p.videoSize,
    };
  }, []);
  const pushHistory = useCallback((key?: string) => {
    const now = Date.now();
    if (key && lastPush.current.key === key && now - lastPush.current.at < 700) {
      lastPush.current.at = now;
      return;
    }
    lastPush.current = { key: key ?? '', at: now };
    history.current = [...history.current.slice(-59), capture()];
    redoStack.current = [];
    setHistoryTick((v) => v + 1);
  }, [capture]);
  const applySnapshot = useCallback((snap: Snapshot) => {
    setState({ ...snap.store, isPlaying: false });
    const p = propsRef.current;
    p.onChangeSlideFilters(snap.slideFilters);
    p.onChangeCaptions(snap.captions);
    p.onChangeMusic(snap.music);
    p.onChangeMusicVolume(snap.musicVolume);
    p.onChangeOriginalVolume(snap.originalVolume);
    p.onChangeEffectId(snap.effectId);
    p.onChangeVideoSize(snap.videoSize);
  }, [setState]);
  const undo = useCallback(() => {
    const prev = history.current.pop();
    if (!prev) return;
    redoStack.current.push(capture());
    applySnapshot(prev);
    setHistoryTick((v) => v + 1);
  }, [applySnapshot, capture]);
  const redo = useCallback(() => {
    const next = redoStack.current.pop();
    if (!next) return;
    history.current.push(capture());
    applySnapshot(next);
    setHistoryTick((v) => v + 1);
  }, [applySnapshot, capture]);

  useEffect(() => {
    void hydrateMusic();
  }, [hydrateMusic]);

  useEffect(() => {
    useEditorStore.setState({ isPlaying: false });
    setPlaying(false);
    return () => {
      useEditorStore.setState({ isPlaying: false });
    };
  }, []);

  // Thumbnails for video clips.
  useEffect(() => {
    let live = true;
    const pending = clips.filter((c) => c.type === 'video' && !thumbs[c.uri]);
    if (!pending.length) return;
    void Promise.all(
      pending.map(async (c) => {
        const frame = await VideoThumbnails.getThumbnailAsync(c.uri, { time: Math.round(c.start * 1000) }).catch(() => null);
        return [c.uri, frame?.uri ?? ''] as const;
      })
    ).then((entries) => {
      if (!live) return;
      const valid = entries.filter(([, uri]) => Boolean(uri));
      if (valid.length) setThumbs((prev) => ({ ...prev, ...Object.fromEntries(valid) }));
    });
    return () => { live = false; };
  }, [clips, thumbs]);

  const total = Math.max(0.1, timelineDuration(clips, speed));
  const centerX = W / 2;

  // Playhead: advance timeline time while playing.
  useEffect(() => {
    if (!playing) return;
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      const dt = (now - last) / 1000;
      last = now;
      const state = useEditorStore.getState();
      const end = timelineDuration(state.clips, state.speed);
      const next = state.playhead + dt;
      if (next >= end) {
        state.setPlayhead(end);
        setPlaying(false);
      } else {
        state.setPlayhead(next);
      }
    }, 50);
    return () => clearInterval(timer);
  }, [playing]);

  useEffect(() => {
    if (!clips.length) return;
    setSelectedClipIndex((i) => clamp(i, 0, clips.length - 1));
  }, [clips.length]);

  const activeIndex = clips.length ? clipIndexAtTime(clips, playhead, speed) : 0;
  const activeClip = clips[activeIndex] ?? clips[0];
  const source = activeClip ? sourceAtTimeline(clips, playhead, speed) : null;
  const seekSeconds = activeClip && source ? activeClip.start + Math.max(0, source.source - activeClip.start) : 0;
  const selectedClip = clips[selectedClipIndex] ?? activeClip;
  const selectedFilter: SlideFilter = selectedClip
    ? slideFilters[selectedClip.id] ?? { name: 'Normal', intensity: 100 }
    : { name: 'Normal', intensity: 100 };
  const previewH = fullscreen ? H : Math.round(H * 0.52);
  const previewW = fullscreen ? W : Math.min(Math.round(W * 0.64), Math.round(previewH * 0.62));
  const previewTop = fullscreen ? 0 : 58;
  const preset = FILTER_PRESETS.find((p) => p.name === selectedFilter.name) ?? FILTER_PRESETS[0];
  const look = filterLook(selectedFilter.name, selectedFilter.intensity);
  const filterStyle = lookFilterStyle(look);

  const togglePlay = () => {
    if (!playing && playhead >= total - 0.05) setPlayhead(0);
    setPlaying((p) => !p);
  };
  const selectClip = (index: number) => {
    setSelectedClipIndex(index);
    setSelectedTrack(null);
    setCurrentClip(index);
  };
  const updateClipTrim = (index: number, start: number, end: number) => {
    setState((state) => {
      const nextClips = state.clips.map((c, i) => (i === index ? { ...c, start, end } : c));
      return {
        clips: nextClips,
        trimStart: index === state.currentClip ? start : state.trimStart,
        trimEnd: index === state.currentClip ? end : state.trimEnd,
        playhead: clamp(state.playhead, 0, timelineDuration(nextClips, state.speed)),
      };
    });
  };

  const pickMedia = async (mode: 'append' | 'replace') => {
    if (pickerBusy) return;
    setPickerBusy(true);
    try {
      if (mode === 'append') {
        const firstType = clips[0]?.type ?? 'video';
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: firstType === 'photo' ? ['images'] : ['videos'],
          allowsMultipleSelection: false,
          quality: 1,
        });
        if (!result.canceled && result.assets?.length) {
          const a = result.assets[0];
          const asset: MediaAsset = {
            id: `timeline-${Date.now()}`,
            uri: a.uri,
            type: a.type === 'video' ? 'video' : 'photo',
            width: a.width || 1080,
            height: a.height || 1920,
            duration: a.type === 'video' && Number.isFinite(a.duration) ? Number(a.duration) / 1000 : 0,
            filename: a.fileName ?? undefined,
            creationTime: Date.now(),
          };
          pushHistory();
          appendMedia([asset], { allowMixed: false });
        }
      } else if (selectedClip) {
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: selectedClip.type === 'photo' ? ['images'] : ['videos'],
          allowsMultipleSelection: false,
          quality: 1,
        });
        if (!result.canceled && result.assets?.length) {
          const a = result.assets[0];
          const duration = a.type === 'video' && Number.isFinite(a.duration) ? Number(a.duration) / 1000 : 3;
          pushHistory();
          replaceClip(selectedClipIndex, a.uri, selectedClip.type, duration);
        }
      }
    } catch {
      // Picker closed or unavailable; nothing changes.
    } finally {
      setPickerBusy(false);
    }
  };

  const selectText = (id: string) => setSelectedTrack({ kind: 'text', id });
  const selectSticker = (id: string) => setSelectedTrack({ kind: 'sticker', id });
  const selectCaption = (id: string) => setSelectedTrack({ kind: 'caption', id });

  const renderTrackBlocks = () => {
    const blocks: React.ReactNode[] = [];
    texts.forEach((item, i) => {
      blocks.push(
        <EdgeBlock
          key={item.id}
          left={item.start * zoom}
          width={(item.end - item.start) * zoom}
          top={150 + i * 28}
          color="#5E5CE6"
          label={item.text || 'Text'}
          selected={selectedTrack?.kind === 'text' && selectedTrack.id === item.id}
          onSelect={() => selectText(item.id)}
          onResizeStart={() => pushHistory()}
          onResize={(edge, dx) => {
            const c = useEditorStore.getState().texts.find((t) => t.id === item.id);
            if (!c) return;
            const delta = dx / zoom;
            if (edge === 'left') {
              updateText(item.id, { start: clamp(c.start + delta, 0, c.end - 0.2) });
            } else {
              updateText(item.id, { end: clamp(c.end + delta, c.start + 0.2, total) });
            }
          }}
        />
      );
    });
    stickers.forEach((item, i) => {
      blocks.push(
        <EdgeBlock
          key={item.id}
          left={item.start * zoom}
          width={(item.end - item.start) * zoom}
          top={168 + texts.length * 28 + i * 28}
          color="#FF9F0A"
          label={item.emoji || 'Sticker'}
          selected={selectedTrack?.kind === 'sticker' && selectedTrack.id === item.id}
          onSelect={() => selectSticker(item.id)}
          onResizeStart={() => pushHistory()}
          onResize={(edge, dx) => {
            const c = useEditorStore.getState().stickers.find((s) => s.id === item.id);
            if (!c) return;
            const delta = dx / zoom;
            if (edge === 'left') setStickerSpan(item.id, clamp(c.start + delta, 0, c.end - 0.2), c.end);
            else setStickerSpan(item.id, c.start, clamp(c.end + delta, c.start + 0.2, total));
          }}
        />
      );
    });
    captions.forEach((item, i) => {
      blocks.push(
        <EdgeBlock
          key={item.id}
          left={item.start * zoom}
          width={(item.end - item.start) * zoom}
          top={186 + (texts.length + stickers.length) * 28 + i * 28}
          color="#0A84FF"
          label={item.text || 'Caption'}
          selected={selectedTrack?.kind === 'caption' && selectedTrack.id === item.id}
          onSelect={() => selectCaption(item.id)}
          onResizeStart={() => pushHistory()}
          onResize={(edge, dx) => {
            const c = propsRef.current.captions.find((t) => t.id === item.id);
            if (!c) return;
            const delta = dx / zoom;
            const next = edge === 'left'
              ? { ...c, start: clamp(c.start + delta, 0, c.end - 0.2) }
              : { ...c, end: clamp(c.end + delta, c.start + 0.2, total) };
            onChangeCaptions(propsRef.current.captions.map((t) => (t.id === item.id ? next : t)));
          }}
        />
      );
    });
    return blocks;
  };

  const selectedTextItem = selectedTrack?.kind === 'text' ? texts.find((t) => t.id === selectedTrack.id) : undefined;
  const selectedStickerItem = selectedTrack?.kind === 'sticker' ? stickers.find((s) => s.id === selectedTrack.id) : undefined;
  const selectedCaptionItem = selectedTrack?.kind === 'caption' ? captions.find((c) => c.id === selectedTrack.id) : undefined;

  const renderSheet = () => {
    if (!sheet) return null;
    const close = () => setSheet(null);
    const body = (() => {
      switch (sheet) {
        case 'edit':
          if (!selectedClip) return <Text style={styles.sheetHint}>Tap a clip on the timeline to edit it.</Text>;
          return (
            <>
              <View style={styles.toolRow}>
                <SheetButton icon="cut-outline" label="Split" onPress={() => {
                  const startT = timelineStartOf(clips, selectedClipIndex, speed);
                  const dur = clipOutputDuration(selectedClip, speed);
                  const target = playhead > startT + 0.3 && playhead < startT + dur - 0.3 ? playhead : startT + dur / 2;
                  pushHistory();
                  setCurrentClip(selectedClipIndex);
                  useEditorStore.getState().setPlayhead(target);
                  splitAtPlayhead();
                }} />
                <SheetButton icon="copy-outline" label="Duplicate" onPress={() => {
                  pushHistory();
                  duplicateClip(selectedClipIndex);
                  setSelectedClipIndex(selectedClipIndex + 1);
                }} />
                <SheetButton icon="trash-outline" label="Delete" onPress={() => {
                  if (clips.length <= 1) return;
                  pushHistory();
                  discardClip(selectedClipIndex);
                }} /><SheetButton icon="musical-note" label="Sound" onPress={() => setSheet('sound')} />
                <SheetButton icon="repeat-outline" label="Replace" onPress={() => void pickMedia('replace')} />
                <SheetButton icon="scan-outline" label="Filter" onPress={() => setSheet('filters')} />
              </View>
              <Text style={styles.sheetLabel}>Speed {speed.toFixed(1)}x (0.1x – 10x)</Text>
              <CustomSlider
                value={speed}
                min={0.1}
                max={10}
                step={0.1}
                label="Clip speed"
                onChange={(v) => {
                  pushHistory('speed');
                  setSpeed(v);
                }}
                onChangeEnd={(v) => {
                  if (Math.abs(v - speed) > 0.001) {
                    pushHistory('speed');
                    setSpeed(v);
                  }
                }}
              />
              <Text style={styles.sheetLabel}>Original sound {Math.round(originalVolume * 100)}%</Text>
              <CustomSlider
                value={originalVolume * 100}
                min={0}
                max={100}
                step={1}
                label="Original sound volume"
                onChange={(v) => { pushHistory('origVol'); onChangeOriginalVolume(v / 100); }}
                onChangeEnd={(v) => onChangeOriginalVolume(v / 100)}
              />
              <Text style={styles.sheetLabel}>Music {Math.round(musicVolume * 100)}%</Text>
              <CustomSlider
                value={musicVolume * 100}
                min={0}
                max={100}
                step={1}
                label="Music volume"
                onChange={(v) => { pushHistory('musicVol'); onChangeMusicVolume(v / 100); }}
                onChangeEnd={(v) => onChangeMusicVolume(v / 100)}
              />
              <Text style={styles.sheetLabel}>Crop frame</Text>
              <View style={styles.toolRow}>
                {VIDEO_SIZE_OPTIONS.map((option) => (
                  <Pressable
                    key={option.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Crop ${option.label}`}
                    accessibilityState={{ selected: videoSize === option.id }}
                    onPress={() => { pushHistory(); onChangeVideoSize(option.id); }}
                    style={[styles.chip, videoSize === option.id && styles.chipSelected]}>
                    <Text style={styles.chipLabel}>{option.label}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          );
        case 'sound':
          return (
            <>
              <Text style={styles.sheetLabel}>Current sound</Text>
              {music ? (
                <View style={styles.rowBetween}>
                  <Text style={styles.sheetValue} numberOfLines={1}>{music.title} · {music.artist}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Remove music" onPress={() => { pushHistory(); onChangeMusic(null); }} style={styles.smallBtn}>
                    <Text style={styles.smallBtnLabel}>Remove</Text>
                  </Pressable>
                </View>
              ) : (
                <Text style={styles.sheetHint}>No music yet. Pick a track below.</Text>
              )}
              <Text style={styles.sheetLabel}>Original sound {Math.round(originalVolume * 100)}%</Text>
              <CustomSlider
                value={originalVolume * 100}
                min={0}
                max={100}
                step={1}
                label="Original sound volume"
                onChange={(v) => { pushHistory('origVol'); onChangeOriginalVolume(v / 100); }}
                onChangeEnd={(v) => onChangeOriginalVolume(v / 100)}
              />
              <Text style={styles.sheetLabel}>Music {Math.round(musicVolume * 100)}%</Text>
              <CustomSlider
                value={musicVolume * 100}
                min={0}
                max={100}
                step={1}
                label="Music volume"
                onChange={(v) => { pushHistory('musicVol'); onChangeMusicVolume(v / 100); }}
                onChangeEnd={(v) => onChangeMusicVolume(v / 100)}
              />
              {music ? (
                <>
                  <Text style={styles.sheetLabel}>Trim music start {music.startTime.toFixed(1)}s</Text>
                  <CustomSlider
                    value={music.startTime}
                    min={0}
                    max={Math.max(1, (music.trackDuration ?? music.startTime + 30) - (music.duration ?? 1))}
                    step={0.1}
                    label="Music start"
                    onChange={(v) => { pushHistory('musicTrim'); onChangeMusic({ ...music, startTime: v }); }}
                    onChangeEnd={(v) => onChangeMusic({ ...music, startTime: v })}
                  />
                </>
              ) : null}
              <Text style={styles.sheetLabel}>Add or replace music</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trackRow}>
                {libraryTracks.slice(0, 20).map((track) => (
                  <Pressable
                    key={track.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Use sound ${track.title}`}
                    onPress={() => {
                      pushHistory();
                      onChangeMusic({
                        id: track.id,
                        title: track.title,
                        artist: track.artist,
                        startTime: 0,
                        previewUrl: track.previewUrl,
                        trackDuration: (track as { duration?: number }).duration ?? 30,
                        loopToFit: true,
                      });
                    }}
                    style={[styles.trackCard, music?.id === track.id && styles.chipSelected]}>
                    <Ionicons name="musical-note" size={16} color="#FFFFFF" />
                    <Text numberOfLines={2} style={styles.trackCardTitle}>{track.title}</Text>
                    <Text numberOfLines={1} style={styles.trackCardArtist}>{track.artist}</Text>
                  </Pressable>
                ))}
                {libraryTracks.length === 0 ? <Text style={styles.sheetHint}>No catalogue tracks loaded.</Text> : null}
              </ScrollView>
            </>
          );
        case 'text':
          return (
            <>
              <View style={styles.rowBetween}>
                <Text style={styles.sheetLabel}>Text on timeline ({texts.length})</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Add text"
                  onPress={() => {
                    pushHistory();
                    const id = addText({ text: 'Your text', font: 'Classic', color: '#FFFFFF', background: false, backgroundStyle: 'none', align: 'center' });
                    selectText(id);
                  }}
                  style={styles.primaryBtn}>
                  <Text style={styles.primaryBtnLabel}>+ Add text</Text>
                </Pressable>
              </View>
              {selectedTextItem ? (
                <>
                  <TextInput
                    value={selectedTextItem.text}
                    onChangeText={(value) => { pushHistory('textText'); updateText(selectedTextItem.id, { text: value }); }}
                    placeholder="Type text"
                    placeholderTextColor="#8E8E93"
                    style={styles.input}
                  />
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trackRow}>
                    {TEXT_FONTS.map((font) => (
                      <Pressable key={font} onPress={() => { pushHistory(); updateText(selectedTextItem.id, { font }); }}
                        style={[styles.chip, selectedTextItem.font === font && styles.chipSelected]}>
                        <Text style={styles.chipLabel}>{font}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                  <View style={styles.swatchRow}>
                    {TEXT_COLORS.map((color) => (
                      <Pressable key={color} accessibilityRole="button" accessibilityLabel={`Text color ${color}`}
                        onPress={() => { pushHistory(); updateText(selectedTextItem.id, { color }); }}
                        style={[styles.swatch, { backgroundColor: color }, selectedTextItem.color === color && styles.swatchSelected]} />
                    ))}
                  </View>
                  <View style={styles.swatchRow}>
                    {(['none', 'solid', 'translucent', 'outline'] as const).map((styleName) => (
                      <Pressable key={styleName} onPress={() => {
                        pushHistory();
                        updateText(selectedTextItem.id, { backgroundStyle: styleName, background: styleName !== 'none' });
                      }} style={[styles.chip, selectedTextItem.backgroundStyle === styleName && styles.chipSelected]}>
                        <Text style={styles.chipLabel}>{styleName}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.sheetLabel}>Start {selectedTextItem.start.toFixed(1)}s</Text>
                  <CustomSlider value={selectedTextItem.start} min={0} max={Math.max(0.2, total - 0.2)} step={0.1} label="Text start"
                    onChange={(v) => { pushHistory('textStart'); updateText(selectedTextItem.id, { start: Math.min(v, selectedTextItem.end - 0.2) }); }}
                    onChangeEnd={(v) => updateText(selectedTextItem.id, { start: Math.min(v, selectedTextItem.end - 0.2) })} />
                  <Text style={styles.sheetLabel}>End {selectedTextItem.end.toFixed(1)}s</Text>
                  <CustomSlider value={selectedTextItem.end} min={0.2} max={Math.max(0.4, total)} step={0.1} label="Text end"
                    onChange={(v) => { pushHistory('textEnd'); updateText(selectedTextItem.id, { end: Math.max(v, selectedTextItem.start + 0.2) }); }}
                    onChangeEnd={(v) => updateText(selectedTextItem.id, { end: Math.max(v, selectedTextItem.start + 0.2) })} />
                  <Pressable onPress={() => { pushHistory(); removeText(selectedTextItem.id); setSelectedTrack(null); }} style={styles.dangerBtn}>
                    <Text style={styles.dangerLabel}>Delete text</Text>
                  </Pressable>
                </>
              ) : (
                <Text style={styles.sheetHint}>Tap a text block on the timeline, or add a new text.</Text>
              )}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trackRow}>
                {texts.map((item) => (
                  <Pressable key={item.id} onPress={() => selectText(item.id)} style={[styles.chip, selectedTextItem?.id === item.id && styles.chipSelected]}>
                    <Text style={styles.chipLabel} numberOfLines={1}>{item.text || 'Text'}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </>
          );
        case 'effects':
          return (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trackRow}>
                {REEL_EFFECTS.map((item) => (
                  <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Effect ${item.name}`}
                    onPress={() => { pushHistory(); onChangeEffectId(item.id); }}
                    style={[styles.trackCard, effectId === item.id && styles.chipSelected]}>
                    <Ionicons name="sparkles" size={18} color="#FFFFFF" />
                    <Text style={styles.trackCardTitle}>{item.id === 'normal' ? 'None' : item.name}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <Text style={styles.sheetHint}>The effect is baked into the exported video for the whole timeline.</Text>
            </>
          );
        case 'magic':
          return (
            <>
              <Text style={styles.sheetTitle}>Magic</Text>
              <Text style={styles.sheetHint}>
                Background remove, Enhance and speech-to-text auto captions are not available in this build, so no Magic buttons are shown. Use Captions to add timed captions by hand.
              </Text>
            </>
          );
        case 'captions':
          return (
            <>
              <View style={styles.rowBetween}>
                <Text style={styles.sheetLabel}>Captions ({captions.length})</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Add caption" style={styles.primaryBtn}
                  onPress={() => {
                    const text = newCaptionText.trim() || 'Caption';
                    const item: CaptionItem = {
                      id: `cap-${Date.now()}`,
                      text,
                      start: Math.min(playhead, Math.max(0, total - 1)),
                      end: Math.min(total, Math.min(playhead, Math.max(0, total - 1)) + 2),
                      color: '#FFFFFF',
                      background: 'rgba(0,0,0,0.55)',
                      size: 'M',
                      position: 'bottom',
                    };
                    pushHistory();
                    onChangeCaptions([...captions, item]);
                    selectCaption(item.id);
                  }}>
                  <Text style={styles.primaryBtnLabel}>+ Add caption</Text>
                </Pressable>
              </View>
              <TextInput value={newCaptionText} onChangeText={setNewCaptionText} placeholder="Caption text" placeholderTextColor="#8E8E93" style={styles.input} />
              {selectedCaptionItem ? (
                <>
                  <TextInput
                    value={selectedCaptionItem.text}
                    onChangeText={(value) => { pushHistory('capText'); onChangeCaptions(captions.map((c) => (c.id === selectedCaptionItem.id ? { ...c, text: value } : c))); }}
                    style={styles.input}
                  />
                  <View style={styles.swatchRow}>
                    {(['S', 'M', 'L'] as const).map((size) => (
                      <Pressable key={size} onPress={() => { pushHistory(); onChangeCaptions(captions.map((c) => (c.id === selectedCaptionItem.id ? { ...c, size } : c))); }}
                        style={[styles.chip, selectedCaptionItem.size === size && styles.chipSelected]}>
                        <Text style={styles.chipLabel}>{size}</Text>
                      </Pressable>
                    ))}
                    {(['top', 'middle', 'bottom'] as const).map((position) => (
                      <Pressable key={position} onPress={() => { pushHistory(); onChangeCaptions(captions.map((c) => (c.id === selectedCaptionItem.id ? { ...c, position } : c))); }}
                        style={[styles.chip, selectedCaptionItem.position === position && styles.chipSelected]}>
                        <Text style={styles.chipLabel}>{position}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={styles.swatchRow}>
                    {TEXT_COLORS.map((color) => (
                      <Pressable key={color} accessibilityRole="button" accessibilityLabel={`Caption color ${color}`}
                        onPress={() => { pushHistory(); onChangeCaptions(captions.map((c) => (c.id === selectedCaptionItem.id ? { ...c, color } : c))); }}
                        style={[styles.swatch, { backgroundColor: color }, selectedCaptionItem.color === color && styles.swatchSelected]} />
                    ))}
                  </View>
                  <Text style={styles.sheetLabel}>Start {selectedCaptionItem.start.toFixed(1)}s</Text>
                  <CustomSlider value={selectedCaptionItem.start} min={0} max={Math.max(0.2, total - 0.2)} step={0.1} label="Caption start"
                    onChange={(v) => { pushHistory('capStart'); onChangeCaptions(captions.map((c) => (c.id === selectedCaptionItem.id ? { ...c, start: Math.min(v, c.end - 0.2) } : c))); }}
                    onChangeEnd={(v) => onChangeCaptions(captions.map((c) => (c.id === selectedCaptionItem.id ? { ...c, start: Math.min(v, c.end - 0.2) } : c)))} />
                  <Text style={styles.sheetLabel}>End {selectedCaptionItem.end.toFixed(1)}s</Text>
                  <CustomSlider value={selectedCaptionItem.end} min={0.2} max={Math.max(0.4, total)} step={0.1} label="Caption end"
                    onChange={(v) => { pushHistory('capEnd'); onChangeCaptions(captions.map((c) => (c.id === selectedCaptionItem.id ? { ...c, end: Math.max(v, c.start + 0.2) } : c))); }}
                    onChangeEnd={(v) => onChangeCaptions(captions.map((c) => (c.id === selectedCaptionItem.id ? { ...c, end: Math.max(v, c.start + 0.2) } : c)))} />
                  <Pressable style={styles.dangerBtn} onPress={() => { pushHistory(); onChangeCaptions(captions.filter((c) => c.id !== selectedCaptionItem.id)); setSelectedTrack(null); }}>
                    <Text style={styles.dangerLabel}>Delete caption</Text>
                  </Pressable>
                </>
              ) : null}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trackRow}>
                {captions.map((item) => (
                  <Pressable key={item.id} onPress={() => selectCaption(item.id)} style={[styles.chip, selectedCaptionItem?.id === item.id && styles.chipSelected]}>
                    <Text style={styles.chipLabel} numberOfLines={1}>{item.text || 'Caption'}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </>
          );
        case 'overlay':
          return (
            <>
              <Text style={styles.sheetTitle}>Overlay</Text>
              <Text style={styles.sheetHint}>The picture-in-picture overlay track is not baked into the exported video in this build, so it is not shown here. Use Text or Stickers for top layers.</Text>
            </>
          );
        case 'stickers':
          return (
            <>
              <Text style={styles.sheetLabel}>Add sticker</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trackRow}>
                {EMOJIS.map((emoji) => (
                  <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={`Add sticker ${emoji}`}
                    onPress={() => {
                      pushHistory();
                      const id = addSticker('Emoji', emoji, emoji);
                      selectSticker(id);
                    }}
                    style={styles.emojiBtn}>
                    <Text style={styles.emojiText}>{emoji}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              {selectedStickerItem ? (
                <>
                  <Text style={styles.sheetLabel}>Size {(selectedStickerItem.scale ?? 1).toFixed(1)}x</Text>
                  <CustomSlider value={selectedStickerItem.scale ?? 1} min={0.4} max={3} step={0.1} label="Sticker size"
                    onChange={(v) => { pushHistory('stickerScale'); updateSticker(selectedStickerItem.id, { scale: v }); }}
                    onChangeEnd={(v) => updateSticker(selectedStickerItem.id, { scale: v })} />
                  <Text style={styles.sheetLabel}>Start {selectedStickerItem.start.toFixed(1)}s</Text>
                  <CustomSlider value={selectedStickerItem.start} min={0} max={Math.max(0.2, total - 0.2)} step={0.1} label="Sticker start"
                    onChange={(v) => { pushHistory('stickerStart'); setStickerSpan(selectedStickerItem.id, Math.min(v, selectedStickerItem.end - 0.2), selectedStickerItem.end); }}
                    onChangeEnd={(v) => setStickerSpan(selectedStickerItem.id, Math.min(v, selectedStickerItem.end - 0.2), selectedStickerItem.end)} />
                  <Text style={styles.sheetLabel}>End {selectedStickerItem.end.toFixed(1)}s</Text>
                  <CustomSlider value={selectedStickerItem.end} min={0.2} max={Math.max(0.4, total)} step={0.1} label="Sticker end"
                    onChange={(v) => { pushHistory('stickerEnd'); setStickerSpan(selectedStickerItem.id, selectedStickerItem.start, Math.max(v, selectedStickerItem.start + 0.2)); }}
                    onChangeEnd={(v) => setStickerSpan(selectedStickerItem.id, selectedStickerItem.start, Math.max(v, selectedStickerItem.start + 0.2))} />
                  <Pressable style={styles.dangerBtn} onPress={() => { pushHistory(); removeSticker(selectedStickerItem.id); setSelectedTrack(null); }}>
                    <Text style={styles.dangerLabel}>Delete sticker</Text>
                  </Pressable>
                </>
              ) : (
                <Text style={styles.sheetHint}>Tap a sticker block on the timeline to resize it.</Text>
              )}
            </>
          );
        case 'filters':
          return (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trackRow}>
                {FILTER_PRESETS.map((item) => {
                  const selected = selectedFilter.name === item.name;
                  return (
                    <Pressable
                      key={item.name}
                      accessibilityRole="button"
                      accessibilityLabel={`Filter ${item.label}`}
                      accessibilityState={{ selected }}
                      onPress={() => {
                        if (!selectedClip) return;
                        pushHistory();
                        onChangeSlideFilters({ ...slideFilters, [selectedClip.id]: { name: item.name, intensity: selectedFilter.intensity } });
                      }}
                      style={styles.filterTile}>
                      <View style={[styles.filterThumb, selected && styles.filterThumbSelected, { backgroundColor: item.tint === 'transparent' ? '#3A3A3C' : item.tint }]}>
                        <View style={[StyleSheet.absoluteFill, { backgroundColor: item.tint === 'transparent' ? '#8E8E93' : item.tint, opacity: 0.65 }]} />
                      </View>
                      <Text style={styles.filterName} numberOfLines={1}>{item.label}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              <Text style={styles.sheetLabel}>Intensity {selectedFilter.intensity}%</Text>
              <CustomSlider value={selectedFilter.intensity} min={0} max={100} step={1} label="Filter intensity"
                onChange={(v) => {
                  if (!selectedClip) return;
                  pushHistory('filterIntensity');
                  onChangeSlideFilters({ ...slideFilters, [selectedClip.id]: { name: selectedFilter.name, intensity: v } });
                }}
                onChangeEnd={(v) => {
                  if (!selectedClip) return;
                  onChangeSlideFilters({ ...slideFilters, [selectedClip.id]: { name: selectedFilter.name, intensity: v } });
                }} />
              {!selectedClip ? <Text style={styles.sheetHint}>Select a clip first.</Text> : null}
            </>
          );
        case 'adjust':
          return (
            <>
              <Text style={styles.sheetTitle}>Adjust</Text>
              <Text style={styles.sheetHint}>
                Brightness, Contrast, Saturation, Sharpen and Vignette sliders are not baked into exported video in this build, so they are not shown as working tools. Use Filters for real colour changes.
              </Text>
            </>
          );
      }
    })();
    return (
      <View style={[styles.sheet, { maxHeight: H * 0.4 }]}>
        <View style={styles.sheetHeader}>
          <Text style={styles.sheetTitle}>{TOOLS.find((t) => t.id === sheet)?.label}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close tool sheet" onPress={close} style={styles.sheetDone}>
            <Text style={styles.sheetDoneLabel}>Done</Text>
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>{body}</ScrollView>
      </View>
    );
  };

  const timelineOffset = centerX - playhead * zoom;
  const contentWidth = Math.max(W, (total + 4) * zoom);
  const ticks: number[] = [];
  const tickStep = zoom < 38 ? 2 : zoom < 70 ? 1 : 0.5;
  for (let t = 0; t <= total + 2; t += tickStep) ticks.push(Math.round(t * 10) / 10);
  const trackAreaTop = 250;

  const viewportPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderGrant: () => {
          viewportStart.current = useEditorStore.getState().playhead;
        },
        onPanResponderMove: (_e, g) => {
          const next = viewportStart.current - g.dx / zoomRef.current;
          useEditorStore.getState().setPlayhead(clamp(next, 0, timelineDuration(useEditorStore.getState().clips, useEditorStore.getState().speed)));
        },
      }),
    []
  );
  const viewportStart = useRef(0);

  const pinch = useMemo(() => {
    let startDistance = 0;
    let startZoom = 64;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: (e) => (e.nativeEvent.touches?.length ?? 0) >= 2,
      onMoveShouldSetPanResponderCapture: (e, g) => (e.nativeEvent.touches?.length ?? 0) >= 2 || Boolean(g.numberActiveTouches && g.numberActiveTouches >= 2),
      onMoveShouldSetPanResponder: (e, g) => (e.nativeEvent.touches?.length ?? 0) === 2 || Boolean(g.numberActiveTouches && g.numberActiveTouches >= 2),
      onPanResponderGrant: (e) => {
        const touches = e.nativeEvent.touches ?? [];
        startZoom = zoomRef.current;
        if (touches.length >= 2) {
          startDistance = Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
        }
      },
      onPanResponderMove: (e) => {
        const touches = e.nativeEvent.touches ?? [];
        if (touches.length < 2 || startDistance <= 0) return;
        const distance = Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
        setZoom(clamp((startZoom * distance) / startDistance, 22, 160));
      },
    });
  }, []);

  return (
    <View style={styles.root}>
      {/* Top bar: back circle 44 and pink/red Done circle 48. */}
      {!fullscreen ? (
        <View style={styles.topBar} pointerEvents="box-none">
          <Pressable accessibilityRole="button" accessibilityLabel="Back to editor" onPress={() => { setPlaying(false); onClose(); }} style={styles.backBtn}>
            <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Done, return to editor with edits" onPress={() => { setPlaying(false); onClose(); }} style={styles.doneBtn}>
            <Ionicons name="arrow-forward" size={24} color="#FFFFFF" />
          </Pressable>
        </View>
      ) : null}

      {/* Preview */}
      <Pressable
        onPress={fullscreen ? () => setFullscreen(false) : undefined}
        disabled={!fullscreen}
        style={[
          styles.preview,
          { top: previewTop, width: previewW, height: previewH, left: (W - previewW) / 2, borderRadius: fullscreen ? 0 : 12 },
        ]}>
        {activeClip && activeClip.type === 'video' ? (
          <View style={[StyleSheet.absoluteFill, filterStyle]}>
            <PreviewVideo
              uri={activeClip.uri}
              clipId={activeClip.id}
              seekSeconds={seekSeconds}
              shouldPlay={playing}
              rate={effectiveClipSpeed(activeClip, speed)}
              volume={originalVolume}
              style={[styles.previewMedia, { borderRadius: fullscreen ? 0 : 12 }]}
            />
            {preset.tint !== 'transparent' && preset.opacity > 0 ? (
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: preset.tint, opacity: (preset.opacity * selectedFilter.intensity) / 100 }]} />
            ) : null}
          </View>
        ) : activeClip ? (
          <View style={[StyleSheet.absoluteFill, filterStyle]}>
            <Image source={{ uri: activeClip.uri }} style={[styles.previewMedia, { borderRadius: fullscreen ? 0 : 12 }]} contentFit="contain" />
            {preset.tint !== 'transparent' && preset.opacity > 0 ? (
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: preset.tint, opacity: (preset.opacity * selectedFilter.intensity) / 100 }]} />
            ) : null}
          </View>
        ) : null}
        {/* Text, sticker and caption overlays at the playhead. */}
        {activeClip && texts.filter((t) => playhead >= t.start && playhead <= t.end).map((item) => (
          <View key={item.id} pointerEvents="none" style={[styles.overlaySlot, { left: item.x * previewW - 80, top: item.y * previewH - 30, width: 160, height: 60 }]}>
            <TextOverlayNode item={item} frameWidth={previewW} frameHeight={previewH} />
          </View>
        ))}
        {activeClip && stickers.filter((s) => playhead >= s.start && playhead <= s.end).map((item) => (
          <View key={item.id} pointerEvents="none" style={[styles.overlaySlot, { left: item.x * previewW - 50, top: item.y * previewH - 50, width: 100, height: 100 }]}>
            <StickerOverlayNode item={item} frameWidth={previewW} />
          </View>
        ))}
        {activeClip && captions.filter((c) => playhead >= c.start && playhead <= c.end).map((item) => (
          <View key={item.id} pointerEvents="none" style={[styles.captionSlot, { backgroundColor: item.background, top: item.position === 'top' ? previewH * 0.12 : item.position === 'middle' ? previewH * 0.45 : previewH * 0.78 }]}>
            <Text style={{ color: item.color, fontWeight: '700', fontSize: item.size === 'L' ? 22 : item.size === 'M' ? 16 : 12, textAlign: 'center' }}>{item.text}</Text>
          </View>
        ))}
      </Pressable>

      {!fullscreen ? (
        <>
          {/* Playback controls row. */}
          <View style={[styles.controls, { top: previewTop + previewH + 8 }]}>
            <Text style={styles.timeLabel}>{timeLabel(playhead)}/{timeLabel(total)}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Play'} onPress={togglePlay} style={styles.playBtn}>
              <Ionicons name={playing ? 'pause' : 'play'} size={28} color="#FFFFFF" />
            </Pressable>
            <View style={styles.controlsRight}>
              <Pressable accessibilityRole="button" accessibilityLabel="Undo" disabled={historyTick >= 0 && history.current.length === 0} onPress={undo} style={styles.controlIcon}>
                <Ionicons name="arrow-undo" size={22} color={historyTick >= 0 && history.current.length === 0 ? '#48484A' : '#FFFFFF'} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Redo" disabled={historyTick >= 0 && redoStack.current.length === 0} onPress={redo} style={styles.controlIcon}>
                <Ionicons name="arrow-redo" size={22} color={historyTick >= 0 && redoStack.current.length === 0 ? '#48484A' : '#FFFFFF'} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Fullscreen preview" onPress={() => setFullscreen(true)} style={styles.controlIcon}>
                <Ionicons name="expand-outline" size={22} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>

          {/* Timeline viewport with pinch zoom and drag scrub. */}
          <View
            {...pinch.panHandlers}
            style={[styles.viewport, { top: previewTop + previewH + 48, height: Math.max(200, H - (previewTop + previewH + 48) - 122) }]}>
            <View
              {...viewportPan.panHandlers}
              style={StyleSheet.absoluteFill}>
              <View style={{ position: 'absolute', left: 0, top: 0, width: contentWidth, height: trackAreaTop + 150, transform: [{ translateX: timelineOffset }] }}>
                {/* Ruler */}
                <View style={styles.ruler}>
                  {ticks.map((t) => (
                    <View key={t} style={[styles.tick, { left: t * zoom }]}>
                      <View style={styles.tickLine} />
                      <Text style={styles.tickLabel}>{timeLabel(t)}</Text>
                    </View>
                  ))}
                </View>
                {/* Video track (56 px) */}
                <View style={[styles.videoTrack, { width: total * zoom }]} />
                {clips.map((clip, index) => {
                  const startSec = timelineStartOf(clips, index, speed);
                  return (
                    <TimelineClip
                      key={clip.id}
                      clip={clip}
                      index={index}
                      selected={selectedClipIndex === index}
                      startSec={startSec}
                      durSec={clipOutputDuration(clip, speed)}
                      pps={zoom}
                      thumb={clip.type === 'photo' ? clip.uri : thumbs[clip.uri]}
                      onSelect={selectClip}
                      onScrub={(dx) => {
                        // Called repeatedly with total dx from gesture start; anchor on first call via closure ref.
                        if (scrubAnchor.current === null) scrubAnchor.current = useEditorStore.getState().playhead;
                        const next = scrubAnchor.current - dx / zoomRef.current;
                        const s = useEditorStore.getState();
                        s.setPlayhead(clamp(next, 0, timelineDuration(s.clips, s.speed)));
                      }}
                      onReorder={(from, to) => {
                        if (from === to) return;
                        pushHistory();
                        reorderClip(from, to);
                        setSelectedClipIndex(to);
                      }}
                      onTrimStart={() => {
                        pushHistory();
                        setSelectedClipIndex(index);
                        scrubAnchor.current = null;
                      }}
                      onTrim={(i, start, end) => updateClipTrim(i, start, end)}
                      onTrimEnd={() => {}}
                    />
                  );
                })}
                {/* + button at end of video track */}
                <Pressable accessibilityRole="button" accessibilityLabel="Add clip or photo" disabled={pickerBusy}
                  onPress={() => void pickMedia('append')}
                  style={[styles.addClip, { left: total * zoom + 8 }]}>
                  <Ionicons name="add" size={26} color="#000000" />
                </Pressable>
                {/* Audio track (44 px) */}
                {music ? (
                  <View style={[styles.audioTrack, { left: 0, width: Math.max(30, total * zoom) }]}>
                    <Ionicons name="musical-note" size={16} color="#1B1B5A" />
                    <Text numberOfLines={1} style={styles.audioLabel}>{music.title} · {music.artist}</Text>
                    <View style={styles.waveform} pointerEvents="none">
                      {Array.from({ length: Math.max(6, Math.min(90, Math.round(total * 4))) }).map((_, i) => (
                        <View key={i} style={[styles.waveBar, { height: 6 + ((i * 7 + 5) % 18) }]} />
                      ))}
                    </View>
                  </View>
                ) : (
                  <View style={[styles.audioEmpty, { left: 0, width: Math.max(80, total * zoom) }]}>
                    <Text style={styles.audioEmptyLabel}>No sound · open Sound to add music</Text>
                  </View>
                )}
                {renderTrackBlocks()}
              </View>
            </View>
            {/* Fixed white playhead in the center, through ruler/video/audio/tracks */}
            <View pointerEvents="none" style={[styles.playhead, { left: centerX - 1 }]} />
            <View pointerEvents="none" style={styles.playheadHandle} />
          </View>

          {/* Bottom toolbar: order Edit, Sound, Text, Effects, Magic, Captions, Overlay, Stickers, Filters, Adjust */}
          {!sheet ? (
            <View style={styles.toolbarWrap}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.toolbar}>
                {TOOLS.map((tool) => (
                  <Pressable
                    key={tool.id}
                    accessibilityRole="button"
                    accessibilityLabel={tool.label}
                    onPress={() => {
                      setPlaying(false);
                      setSheet(tool.id);
                    }}
                    style={styles.toolBtn}>
                    <Ionicons name={tool.icon} size={24} color="#FFFFFF" />
                    <Text style={styles.toolLabel}>{tool.label}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}
        </>
      ) : null}

      {sheet && !fullscreen ? renderSheet() : null}
    </View>
  );
}

function SheetButton({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.sheetBtn}>
      <Ionicons name={icon} size={22} color="#FFFFFF" />
      <Text style={styles.sheetBtnLabel}>{label}</Text>
    </Pressable>
  );
}

const scrubAnchor = { current: null as number | null };

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, backgroundColor: '#000000', zIndex: 200, elevation: 30 },
  topBar: { position: 'absolute', top: 34, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', zIndex: 30 },
  backBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#2C2C2E', alignItems: 'center', justifyContent: 'center' },
  doneBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#FF2D55', alignItems: 'center', justifyContent: 'center' },
  preview: { position: 'absolute', backgroundColor: '#000000', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  previewMedia: { width: '100%', height: '100%' },
  overlaySlot: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  captionSlot: { position: 'absolute', left: 12, right: 12, alignItems: 'center', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  controls: { position: 'absolute', left: 16, right: 16, height: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', zIndex: 15 },
  timeLabel: { color: '#FFFFFF', fontSize: 14, fontWeight: '500', width: 104 },
  playBtn: { width: 44, height: 40, alignItems: 'center', justifyContent: 'center' },
  controlsRight: { flexDirection: 'row', alignItems: 'center', gap: 8, width: 104, justifyContent: 'flex-end' },
  controlIcon: { width: 32, height: 36, alignItems: 'center', justifyContent: 'center' },
  viewport: { position: 'absolute', left: 0, right: 0, overflow: 'hidden', backgroundColor: '#000000' },
  ruler: { position: 'absolute', left: 0, top: 0, height: 30 },
  tick: { position: 'absolute', top: 0, alignItems: 'center' },
  tickLine: { height: 7, width: 1.5, backgroundColor: '#636366' },
  tickLabel: { color: '#AEAEB2', fontSize: 11, marginTop: 3 },
  videoTrack: { position: 'absolute', left: 0, top: 34, height: 56, backgroundColor: '#151517', borderRadius: 6 },
  clip: { position: 'absolute', top: 34, height: 56, borderRadius: 6, overflow: 'hidden', backgroundColor: '#2C2C2E', borderWidth: 2, borderColor: 'transparent' },
  clipSelected: { borderColor: '#FFFFFF' },
  clipDragging: { opacity: 0.8, zIndex: 20 },
  clipFallback: { alignItems: 'center', justifyContent: 'center' },
  clipShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.18)' },
  clipLabel: { position: 'absolute', left: 14, bottom: 4, color: '#FFFFFF', fontSize: 10, fontWeight: '600' },
  trimHandle: { position: 'absolute', top: 0, bottom: 0, width: 14, backgroundColor: '#FFFFFF', opacity: 0.92 },
  trimLeft: { left: 0, borderTopLeftRadius: 5, borderBottomLeftRadius: 5 },
  trimRight: { right: 0, borderTopRightRadius: 5, borderBottomRightRadius: 5 },
  addClip: { position: 'absolute', top: 34, width: 56, height: 56, borderRadius: 10, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  audioTrack: { position: 'absolute', top: 98, height: 44, borderRadius: 8, backgroundColor: '#8E8EFF', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, overflow: 'hidden' },
  audioLabel: { flex: 1, color: '#15153A', fontSize: 13, fontWeight: '600', marginLeft: 6, marginRight: 8 },
  waveform: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 26, overflow: 'hidden' },
  waveBar: { width: 2, borderRadius: 1, backgroundColor: '#3A3AA8', opacity: 0.6 },
  audioEmpty: { position: 'absolute', top: 98, height: 44, borderRadius: 8, borderWidth: 1, borderColor: '#2C2C2E', borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  audioEmptyLabel: { color: '#636366', fontSize: 11 },
  edgeBlock: { position: 'absolute', height: 24, borderRadius: 5, justifyContent: 'center', paddingHorizontal: 12, overflow: 'hidden' },
  edgeBlockSelected: { borderWidth: 1.5, borderColor: '#FFFFFF' },
  edgeBlockLabel: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  blockHandle: { position: 'absolute', top: 0, bottom: 0, width: 9, backgroundColor: 'rgba(255,255,255,0.85)' },
  playhead: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: '#FFFFFF', zIndex: 25 },
  playheadHandle: { position: 'absolute', top: 0, left: '50%', marginLeft: -5, width: 10, height: 10, borderRadius: 5, backgroundColor: '#FFFFFF', zIndex: 26 },
  toolbarWrap: { position: 'absolute', left: 0, right: 0, bottom: 16, height: 76, zIndex: 20 },
  toolbar: { paddingHorizontal: 10, gap: 8, alignItems: 'center' },
  toolBtn: { width: 72, height: 64, borderRadius: 12, backgroundColor: '#1C1C1E', alignItems: 'center', justifyContent: 'center', gap: 5 },
  toolLabel: { color: '#FFFFFF', fontSize: 12, fontWeight: '500' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#141416', borderTopLeftRadius: 18, borderTopRightRadius: 18, zIndex: 40, paddingBottom: 14 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
  sheetTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  sheetDone: { paddingHorizontal: 12, paddingVertical: 6 },
  sheetDoneLabel: { color: '#FF2D55', fontSize: 15, fontWeight: '700' },
  sheetBody: { paddingHorizontal: 16, paddingBottom: 24, gap: 8 },
  sheetHint: { color: '#AEAEB2', fontSize: 13, lineHeight: 19 },
  sheetLabel: { color: '#D1D1D6', fontSize: 13, fontWeight: '600', marginTop: 6 },
  sheetValue: { color: '#FFFFFF', fontSize: 14, flex: 1 },
  toolRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  sheetBtn: { width: 72, height: 58, borderRadius: 10, backgroundColor: '#2C2C2E', alignItems: 'center', justifyContent: 'center', gap: 4 },
  sheetBtnLabel: { color: '#FFFFFF', fontSize: 11 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: '#2C2C2E', maxWidth: 160 },
  chipSelected: { backgroundColor: '#FF2D55' },
  chipLabel: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  primaryBtn: { backgroundColor: '#FF2D55', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  primaryBtnLabel: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  smallBtn: { backgroundColor: '#2C2C2E', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  smallBtnLabel: { color: '#FFFFFF', fontSize: 12 },
  dangerBtn: { alignSelf: 'flex-start', backgroundColor: '#3A1C22', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, marginTop: 6 },
  dangerLabel: { color: '#FF453A', fontSize: 13, fontWeight: '700' },
  input: { backgroundColor: '#2C2C2E', color: '#FFFFFF', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 },
  swatchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  swatch: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: '#3A3A3C' },
  swatchSelected: { borderWidth: 2, borderColor: '#FF2D55' },
  trackRow: { flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 4 },
  trackCard: { width: 108, height: 64, borderRadius: 10, backgroundColor: '#2C2C2E', padding: 8, justifyContent: 'center', gap: 4 },
  trackCardTitle: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  trackCardArtist: { color: '#AEAEB2', fontSize: 10 },
  filterTile: { alignItems: 'center', gap: 4, width: 62 },
  filterThumb: { width: 54, height: 54, borderRadius: 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  filterThumbSelected: { borderColor: '#FFFFFF' },
  filterName: { color: '#FFFFFF', fontSize: 10, textAlign: 'center' },
  emojiBtn: { width: 44, height: 44, borderRadius: 10, backgroundColor: '#2C2C2E', alignItems: 'center', justifyContent: 'center' },
  emojiText: { fontSize: 24 },
});
