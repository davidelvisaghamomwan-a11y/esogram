import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlatList, PanResponder, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ViewProps } from 'react-native';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useLanguage } from '@/lib/i18n';
import { TOUCH_TARGET } from '@/lib/layout';
import { editorChromeColors as chrome } from '@/lib/theme';
import { MIN_CLIP_SECONDS, clipOutputDuration, effectiveClipSpeed, timelineAtSource, timelineStartOf, useEditorStore } from '@/src/store/editorStore';
import type { EditorClip, TextOverlay, VideoOverlay } from '@/src/types/create';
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
  timelineTransportSeek,
  transportFitsInline,
  transportInlineNavSize,
} from './multiTrackLayout';
import { readWebFilmstrip } from './webFilmstrip';
import { VoiceEffectsSheet } from './VoiceEffectsSheet';
import { SpeedSheet } from './SpeedSheet';
import { MotionBlurSheet, type MotionBlurSession } from './MotionBlurSheet';
import { CurveSpeedSheet, type CurveSpeedSession } from './CurveSpeedSheet';

type Tool = 'edit' | 'sound' | 'voiceover' | 'sfx' | 'text' | 'effects' | 'magic' | 'captions' | 'adjust' | 'overlay';
type Props = {
  clips: EditorClip[]; currentClip: number; onSelectClip: (index: number) => void; speed: number; total: number; playhead: number; playing: boolean;
  music: MusicChoice | null; musicWaveform?: number[]; soundCues: TimelineSoundCue[]; voiceoverDuration: number; voiceoverStart: number; onVoiceoverEdit: (mode: 'move' | 'start' | 'end', delta: number) => void; muted: boolean; active: boolean;
  onSeek: (seconds: number, preservePlayback?: boolean) => void; onPlay: () => void; onMute: () => void;
  onBack: () => void; onNext: () => void; onAdd: () => void; onAudio: () => void; onMusicControl?: (action: 'adjust' | 'replace' | 'beats' | 'volume' | 'delete' | 'fade') => void;
  onSfxClip: (id: string) => void;
  selectedSfx: string | null;
  onTool: (tool: Tool) => void; onTrim: (start: number, end: number) => void; onTrimInteraction: (active: boolean) => void; onUndo: () => void; onRedo: () => void;
  onSplit: () => Promise<'ok' | 'edge' | 'unavailable'>;
  onDelete: (clipId: string) => boolean;
  onReorderClip?: (from: number, to: number) => void;
  onOpenVoiceEffects: () => void;
  onOpenSpeed: () => Promise<string | null>;
  onChangeSpeed: (clipId: string, speed: number) => boolean;
  canUndo: boolean; canRedo: boolean;
  captions?: CaptionItem[]; selectedCaptionId?: string | null; onSelectCaptionClip?: (id: string) => void;
  texts?: TextOverlay[]; onTextEdit?: (id: string, mode: 'move' | 'start' | 'end', delta: number) => void;
  captionSheet?: ReactNode;
  adjustSheetOpen?: boolean;
  renderMagic?: (thumbnail?: string) => ReactNode;
  renderPreview: (width: number, height: number) => ReactNode;
  /** Omit until the caller can preview, persist and export curves safely. */
  curveSession?: CurveSpeedSession;
  motionBlurSession?: MotionBlurSession;
  onOpenMotionBlur?: (clipId: string) => boolean;
  canAddVideoOverlay?: boolean;
  videoOverlays?: VideoOverlay[];
  selectedVideoOverlay?: string | null;
  onSelectVideoOverlay?: (id: string) => void;
  onVideoOverlayEdit?: (id: string, mode: 'move' | 'start' | 'end', delta: number) => void;
};

const labels = {
  en: ['Edit', 'Sound', 'Voiceover', 'SFX', 'Text', 'Effects', 'Magic', 'Captions', 'Adjust', 'Overlay'],
  es: ['Editar', 'Sonido', 'Voz en off', 'SFX', 'Texto', 'Efectos', 'Magia', 'Subtítulos', 'Ajustar', 'Superponer'],
  fr: ['Modifier', 'Son', 'Voix off', 'SFX', 'Texte', 'Effets', 'Magie', 'Sous-titres', 'Réglages', 'Superposer'],
  de: ['Bearbeiten', 'Ton', 'Voiceover', 'SFX', 'Text', 'Effekte', 'Magie', 'Untertitel', 'Anpassen', 'Overlay'],
  pt: ['Editar', 'Som', 'Narração', 'SFX', 'Texto', 'Efeitos', 'Mágica', 'Legendas', 'Ajustar', 'Sobreposição'],
} as const;
const transportLabels = {
  en: ['Jump to start', 'Step back', 'Step forward', 'Jump to end'],
  es: ['Ir al inicio', 'Retroceder', 'Avanzar', 'Ir al final'],
  fr: ['Aller au début', 'Reculer', 'Avancer', 'Aller à la fin'],
  de: ['Zum Anfang', 'Schritt zurück', 'Schritt vor', 'Zum Ende'],
  pt: ['Ir ao início', 'Voltar', 'Avançar', 'Ir ao fim'],
} as const;
const editLabels = {
  en: ['Split', 'Speed', 'Delete', 'Voice effect', 'Motion blur', 'Close edit tools', 'Move the playhead inside the clip to split it.', 'Could not read the video position. Try again.', 'Move earlier', 'Move later'],
  es: ['Dividir', 'Velocidad', 'Eliminar', 'Efecto de voz', 'Desenfoque', 'Cerrar edición', 'Mueve el cursor dentro del clip para dividirlo.', 'No se pudo leer la posición del video. Inténtalo de nuevo.', 'Mover antes', 'Mover después'],
  fr: ['Diviser', 'Vitesse', 'Supprimer', 'Effet vocal', 'Flou', 'Fermer les outils', 'Déplacez la tête de lecture dans le clip pour le diviser.', 'Impossible de lire la position de la vidéo. Réessayez.', 'Déplacer avant', 'Déplacer après'],
  de: ['Teilen', 'Tempo', 'Löschen', 'Stimmeffekt', 'Bewegungsunschärfe', 'Bearbeitung schließen', 'Bewege den Abspielkopf zum Teilen in den Clip.', 'Die Videoposition konnte nicht gelesen werden. Versuche es erneut.', 'Nach vorne', 'Nach hinten'],
  pt: ['Dividir', 'Velocidade', 'Excluir', 'Efeito de voz', 'Desfoque', 'Fechar edição', 'Mova o cursor para dentro do clipe para dividi-lo.', 'Não foi possível ler a posição do vídeo. Tente novamente.', 'Mover antes', 'Mover depois'],
} as const;
const tools: { id: Tool; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'edit', icon: 'cut-outline' }, { id: 'sound', icon: 'musical-notes-outline' },
  { id: 'voiceover', icon: 'mic-outline' }, { id: 'sfx', icon: 'volume-high-outline' }, { id: 'text', icon: 'text-outline' }, { id: 'effects', icon: 'color-wand-outline' },
  { id: 'magic', icon: 'sparkles-outline' }, { id: 'captions', icon: 'chatbox-ellipses-outline' }, { id: 'adjust', icon: 'options-outline' },
  { id: 'overlay', icon: 'layers-outline' },
];
const hitSlop = { top: 8, bottom: 8, left: 6, right: 6 };
const TRIM_HANDLE_W = 24;
/** Width taken by the add-clip button after the last clip. */
const ADD_SLOT_WIDTH = 48;
const TRACK_HEADER_W = 52;
const frameCache = new Map<string, string[]>();

function cachedFramesForClip(clip: EditorClip): string[] | undefined {
  const prefix = `${clip.uri}|`;
  for (const [key, frames] of frameCache) {
    if (key.startsWith(prefix) && frames.length) return frames;
  }
  return undefined;
}

async function makeFrames(clip: EditorClip, signal: AbortSignal): Promise<string[]> {
  const key = `${clip.uri}|${clip.start}|${clip.end}`;
  const cached = frameCache.get(key);
  if (cached) return cached;
  const span = Math.max(MIN_CLIP_SECONDS, clip.end - clip.start);
  // About one frame per second, so the strip reads like the TikTok filmstrip instead of three stills.
  const count = Math.max(3, Math.min(12, Math.ceil(span)));
  const times = Array.from({ length: count }, (_, index) => clip.start + span * (index + 0.5) / count);
  let frames = Platform.OS === 'web' ? await readWebFilmstrip(clip.uri, times, signal) : [];
  // A busy preview player can make the first hidden capture fail. Try once more before showing the film icon.
  if (Platform.OS === 'web' && !frames.length && !signal.aborted) frames = await readWebFilmstrip(clip.uri, times, signal);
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

function reorderTargetIndex(starts: number[], widths: number[], from: number, dx: number) {
  if (!widths[from] || !widths.length) return from;
  const center = starts[from] + widths[from] / 2 + dx;
  let cursor = 0;
  for (let index = 0; index < widths.length; index += 1) {
    cursor += widths[index];
    if (center < cursor || index === widths.length - 1) return index;
  }
  return from;
}

/** A filmstrip clip that can be held and dragged to a new place on the track. */
function ReorderableClip({ index, total, width, images, selected, dragging, shift, dropTarget, onSelect, onStart, onMove, onDrop }: {
  index: number; total: number; width: number; images: string[]; selected: boolean; dragging: boolean; shift: number; dropTarget: boolean;
  onSelect: () => void; onStart: () => void; onMove: (dx: number) => void; onDrop: (dx: number, success: boolean) => void;
}) {
  const handlers = useRef({ onSelect, onStart, onMove, onDrop });
  handlers.current = { onSelect, onStart, onMove, onDrop };
  const gesture = useMemo(() => Gesture.Pan()
    .activateAfterLongPress(300)
    .runOnJS(true)
    .onStart(() => handlers.current.onStart())
    .onUpdate((event) => handlers.current.onMove(event.translationX))
    .onFinalize((event, success) => handlers.current.onDrop(success ? event.translationX : 0, success)), []);
  return <GestureDetector gesture={gesture}>
    <Pressable accessibilityRole="button"
      accessibilityLabel={`Select clip ${index + 1}${total > 1 ? ', hold and drag to change order' : ''}`}
      accessibilityState={{ selected }} onPress={() => handlers.current.onSelect()}
      style={[styles.filmstrip, { width }, dragging && styles.clipDragging,
        dropTarget && styles.clipDropTarget, dragging && { transform: [{ translateX: shift }, { scale: 1.05 }] }]}>
      {images.length ? images.map((uri, frameIndex) => <Image key={frameIndex} source={{ uri }} style={{ width: width / images.length, height: '100%' }} contentFit="cover" cachePolicy="memory-disk" />) :
        <Ionicons name="film-outline" size={18} color="#AAAAAA" />}
      {selected ? <View pointerEvents="none" style={styles.selectedClip} /> : null}
    </Pressable>
  </GestureDetector>;
}

export function MultiTrackEditor({ clips, currentClip, onSelectClip, speed, total, playhead, playing, music, soundCues, voiceoverDuration, voiceoverStart, onVoiceoverEdit, muted, active,
  onSeek, onPlay, onMute, onBack, onNext, onAdd, onAudio, onSfxClip, selectedSfx, onTool, onTrim, onTrimInteraction, onUndo, onRedo, onSplit, onDelete, onReorderClip, onOpenVoiceEffects, onOpenSpeed, onChangeSpeed, canUndo, canRedo, captions, selectedCaptionId, onSelectCaptionClip, texts = [], onTextEdit, captionSheet, adjustSheetOpen, renderPreview, renderMagic, curveSession, motionBlurSession, onOpenMotionBlur, canAddVideoOverlay, videoOverlays = [], selectedVideoOverlay, onSelectVideoOverlay, onVideoOverlayEdit }: Props) {
  const { width, height } = useWindowDimensions();
  const keyboardPad = useKeyboardPadding();
  const insets = useSafeAreaInsets();
  const { language } = useLanguage();
  const compact = height < 450;
  const toolWidth = Math.max(TOUCH_TARGET, Math.min(72, Math.floor((width - insets.left - insets.right - 24 - 5 * 6) / 6)));
  const names = labels[language.code as keyof typeof labels] ?? labels.en;
  const addSoundLabel = 'Add sound';
  const editNames = editLabels[language.code as keyof typeof editLabels] ?? editLabels.en;
  const transportNames = transportLabels[language.code as keyof typeof transportLabels] ?? transportLabels.en;
  const transportSeek = useCallback((action: 'start' | 'end' | 'stepBack' | 'stepForward') => {
    onSeekRef.current(timelineTransportSeek(playheadRef.current, totalRef.current, action));
  }, []);
  const transportContentWidth = Math.max(0, width - insets.left - insets.right - 28);
  const transportInline = transportFitsInline(transportContentWidth);
  const transportNavSize = transportInline ? transportInlineNavSize(transportContentWidth) : TOUCH_TARGET;
  const transportNavIcon = compact ? 18 : transportNavSize >= 44 ? 20 : 18;
  const transportPlayIcon = compact ? 22 : transportNavSize >= 44 ? 25 : 22;
  const [expanded, setExpanded] = useState(false);
  const [editMode, setEditMode] = useState(true);
  const [editNotice, setEditNotice] = useState('');
  const [splitting, setSplitting] = useState(false);
  const [voiceClipId, setVoiceClipId] = useState<string | null>(null);
  const [speedClipId, setSpeedClipId] = useState<string | null>(null);
  const [musicSelected, setMusicSelected] = useState(false);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [curveCustomOpen, setCurveCustomOpen] = useState(false);
  const curveSessionRef = useRef(curveSession);
  curveSessionRef.current = curveSession;
  const curveSessionClip = useRef<string | null>(null);
  const activeCurveSessionRef = useRef<CurveSpeedSession | undefined>(undefined);
  if (curveSession && curveSession.clipId === curveSessionClip.current) activeCurveSessionRef.current = curveSession;
  const finishCurveSession = (apply: boolean) => {
    const id = curveSessionClip.current;
    curveSessionClip.current = null;
    const session = activeCurveSessionRef.current;
    activeCurveSessionRef.current = undefined;
    if (id && session?.clipId === id) session.onFinish(apply);
  };
  const splitPending = useRef(false);
  const [trimDragging, setTrimDragging] = useState(false);
  const [trimHandle, setTrimHandle] = useState<'left' | 'right' | null>(null);
  const [scrollX, setScrollX] = useState(0);
  const [frames, setFrames] = useState<Record<string, string[]>>({});
  const [trackWidth, setTrackWidth] = useState(Math.max(1, width - 52));
  const [zoom, setZoom] = useState<'default' | 'fit' | number>('default');
  const [pinching, setPinching] = useState(false);
  const minPps = timelineMinPixelsPerSecond(total, trackWidth);
  const maxPps = Math.max(minPps, timelineMaxPixelsPerSecond(trackWidth));
  // Keep the same scale when a clip is trimmed, so its edge moves with the finger and can be extended again.
  const untrimmedTotal = clips.reduce((sum, item) => sum + Math.max(
    clipOutputDuration(item, speed),
    (item.type === 'video' ? item.sourceDuration : item.end) / Math.max(0.25, Math.abs(effectiveClipSpeed(item, speed))),
  ), 0);
  // TikTok scales the strip to the full screen, with the playhead on the screen centre.
  const defaultPps = timelineDefaultPixelsPerSecond(Math.max(total, untrimmedTotal), width);
  const pixelsPerSecond = zoom === 'default'
    ? Math.max(0.02, Math.min(maxPps, defaultPps))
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
  const syncingScroll = useRef(false);
  const dragSettle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;
  const onTrimRef = useRef(onTrim);
  onTrimRef.current = onTrim;
  const onTrimInteractionRef = useRef(onTrimInteraction);
  onTrimInteractionRef.current = onTrimInteraction;
  const activeClip = clips[currentClip];
  useEffect(() => {
    if (speedClipId && activeClip?.id !== speedClipId) { finishCurveSession(false); setCurveCustomOpen(false); setSpeedClipId(null); onTrimInteraction(false); }
  }, [activeClip?.id, speedClipId, onTrimInteraction]);
  useEffect(() => {
    if (speedClipId && curveSessionClip.current && curveSession?.clipId !== speedClipId) {
      finishCurveSession(false); setCurveCustomOpen(false); setSpeedClipId(null); onTrimInteraction(false);
    }
  }, [curveSession?.clipId, speedClipId, onTrimInteraction]);
  useEffect(() => () => onTrimInteraction(false), [onTrimInteraction]);
  useEffect(() => () => { finishCurveSession(false); }, []);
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
      setTrimHandle('left');
      const current = trimRef.current;
      trimOrigin.current = { start: current.start, end: current.end };
      isTrimmingRef.current = true;
      setTrimDragging(true);
      onTrimInteractionRef.current(true);
    },
    onPanResponderMove: (_event, gesture) => {
      setTrimHandle('left');
      const current = trimRef.current;
      const deltaSource = (gesture.dx / Math.max(1, current.pps)) * current.speed;
      const nextStart = Math.min(Math.max(trimOrigin.current.start + deltaSource, 0), trimOrigin.current.end - MIN_CLIP_SECONDS);
      onTrimRef.current(nextStart, trimOrigin.current.end);
    },
    onPanResponderRelease: () => {
      setTrimHandle(null);
      isTrimmingRef.current = false;
      setTrimDragging(false);
      onTrimInteractionRef.current(false);
    },
    onPanResponderTerminate: () => {
      setTrimHandle(null);
      isTrimmingRef.current = false;
      setTrimDragging(false);
      onTrimInteractionRef.current(false);
    },
  }), []);
  const rightTrimPan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      setTrimHandle('right');
      const current = trimRef.current;
      trimOrigin.current = { start: current.start, end: current.end };
      isTrimmingRef.current = true;
      setTrimDragging(true);
      onTrimInteractionRef.current(true);
    },
    onPanResponderMove: (_event, gesture) => {
      setTrimHandle('right');
      const current = trimRef.current;
      const deltaSource = (gesture.dx / Math.max(1, current.pps)) * current.speed;
      const nextEnd = Math.max(Math.min(trimOrigin.current.end + deltaSource, current.sourceDuration), trimOrigin.current.start + MIN_CLIP_SECONDS);
      onTrimRef.current(trimOrigin.current.start, nextEnd);
    },
    onPanResponderRelease: () => {
      setTrimHandle(null);
      isTrimmingRef.current = false;
      setTrimDragging(false);
      onTrimInteractionRef.current(false);
    },
    onPanResponderTerminate: () => {
      setTrimHandle(null);
      isTrimmingRef.current = false;
      setTrimDragging(false);
      onTrimInteractionRef.current(false);
    },
  }), []);
  const clipKey = clips.map((clip) => `${clip.id}|${clip.uri}|${clip.start}|${clip.end}`).join('\n');

  const frameAbort = useRef<AbortController | null>(null);
  useEffect(() => () => frameAbort.current?.abort(), []);
  useEffect(() => {
    if (!active) return;
    // Keep an in-flight capture alive across a clip-id refresh so its frames can be reused.
    if (!frameAbort.current || frameAbort.current.signal.aborted) frameAbort.current = new AbortController();
    const request = frameAbort.current;
    // Wait for the finger to rest before making new thumbnails, so edge dragging stays smooth.
    const timer = setTimeout(() => {
      void (async () => {
        for (const clip of clips) {
          if (request.signal.aborted) break;
          const images = await makeFrames(clip, request.signal);
          if (request.signal.aborted || !images.length) continue;
          setFrames((previous) => ({ ...previous, [clip.id]: images }));
        }
      })();
    }, 140);
    return () => { clearTimeout(timer); };
  // Only regenerate if a source or trim changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clipKey, active]);

  useEffect(() => {
    if (!active) isDragging.current = false;
    return () => { if (dragSettle.current) clearTimeout(dragSettle.current); };
  }, [active]);

  const scrollTimelineTo = useCallback((x: number) => {
    const next = Math.max(0, x);
    syncingScroll.current = true;
    scrollXRef.current = next;
    setScrollX(next);
    scrollRef.current?.scrollTo({ x: next, animated: false });
    requestAnimationFrame(() => { syncingScroll.current = false; });
  }, []);

  /** Zoom around the playhead: the playhead keeps its time and stays at the same screen point when possible. */
  const applyZoom = useCallback((nextRaw: number, anchor?: { screenX: number; playhead: number }) => {
    const nextPps = clampTimelinePixelsPerSecond(nextRaw, totalRef.current, trackWidthRef.current);
    setZoom(nextPps);
    if (!anchor) return;
    // The playhead stays in the centre, so zoom keeps the same time under that line.
    const maxScroll = Math.max(0, totalRef.current * nextPps + ADD_SLOT_WIDTH);
    scrollTimelineTo(Math.max(0, Math.min(maxScroll, anchor.playhead * nextPps)));
  }, [scrollTimelineTo]);

  const fitWholeVideo = useCallback(() => {
    setZoom('fit');
    const pps = timelineMinPixelsPerSecond(totalRef.current, trackWidthRef.current);
    scrollTimelineTo(playheadRef.current * pps);
  }, [scrollTimelineTo]);

  const seekAtRulerX = useCallback((x: number) => {
    onSeekRef.current(timeAtOffset(x, ppsRef.current, totalRef.current));
  }, []);

  // TikTok keeps the playhead fixed in the centre. Playback and seeks move the strip under it.
  useEffect(() => {
    if (!active || isDragging.current || isTrimmingRef.current || pinching) return;
    const target = Math.max(0, playhead * ppsRef.current);
    if (Math.abs(scrollXRef.current - target) > 0.75) scrollTimelineTo(target);
  // The finger owns the scroll while the strip is being dragged. Recenter when a trim ends.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playhead, active, pixelsPerSecond, trackWidth, trimDragging]);

  // After a duration or viewport change, keep the current time under the centre playhead.
  useEffect(() => {
    if (isDragging.current || isTrimmingRef.current) return;
    const target = Math.max(0, playheadRef.current * ppsRef.current);
    if (Math.abs(scrollXRef.current - target) > 0.75) scrollTimelineTo(target);
  }, [total, trackWidth, scrollTimelineTo]);

  const scrollGesture = useMemo(() => Gesture.Native(), []);
  const pinch = useMemo(() => Gesture.Pinch().runOnJS(true)
    .blocksExternalGesture(scrollGesture)
    .onStart(() => {
      const pps = ppsRef.current;
      const viewport = trackWidthRef.current;
      pinchStart.current = { pps, screenX: viewport / 2, playhead: playheadRef.current };
      setPinching(true);
    })
    .onUpdate((event) => {
      if (event.scale > 0) applyZoom(pinchStart.current.pps * event.scale, pinchStart.current);
    })
    .onFinalize(() => setPinching(false)), [applyZoom, scrollGesture]);
  const webDrag = useRef<{ x: number; scroll: number; moved: boolean } | null>(null);
  const webScrubProps: ViewProps = Platform.OS !== 'web' ? {} : {
    onPointerDown: (event) => {
      if (isTrimmingRef.current || pinching) return;
      webDrag.current = { x: event.nativeEvent.clientX, scroll: scrollXRef.current, moved: false };
    },
    onPointerMove: (event) => {
      const drag = webDrag.current;
      if (!drag || isTrimmingRef.current || pinching) return;
      const dx = event.nativeEvent.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) < 4) return;
      drag.moved = true;
      isDragging.current = true;
      const maxScroll = Math.max(0, totalRef.current * ppsRef.current);
      const next = Math.max(0, Math.min(maxScroll, drag.scroll - dx));
      scrollTimelineTo(next);
      const time = timeAtOffset(next, ppsRef.current, totalRef.current);
      playheadRef.current = time;
      onSeekRef.current(time, true);
    },
    onPointerUp: () => { webDrag.current = null; isDragging.current = false; },
    onPointerCancel: () => { webDrag.current = null; isDragging.current = false; },
  };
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
  const videoLayerGesture = (id: string, mode: 'move' | 'start' | 'end') => Gesture.Pan().runOnJS(true).activeOffsetX([-5, 5])
    .blocksExternalGesture(scrollGesture)
    .onStart(() => { onSelectVideoOverlay?.(id); onTrimInteraction(true); })
    .onEnd(({ translationX }) => onVideoOverlayEdit?.(id, mode, translationX / pixelsPerSecond))
    .onFinalize(() => onTrimInteraction(false));
  const textLayerGesture = (id: string, mode: 'move' | 'start' | 'end') => Gesture.Pan().runOnJS(true).activeOffsetX([-5, 5])
    .blocksExternalGesture(scrollGesture)
    .onStart(() => { setSelectedTextId(id); onTrimInteraction(true); })
    .onEnd(({ translationX }) => onTextEdit?.(id, mode, translationX / pixelsPerSecond))
    .onFinalize(() => onTrimInteraction(false));
  const rulerSteps = timelineRulerSteps(pixelsPerSecond);
  const rulerLabelCount = Math.min(2000, Math.floor(total / rulerSteps.major) + 1);
  const rulerMinorCount = Math.min(4000, Math.floor(total / rulerSteps.minor) + 1);
  const rulerLabels = Array.from({ length: rulerLabelCount }, (_, index) => index * rulerSteps.major);
  const rulerMinorTicks = Array.from({ length: rulerMinorCount }, (_, index) => index * rulerSteps.minor)
    .filter((time) => Math.abs(time / rulerSteps.major - Math.round(time / rulerSteps.major)) > 1e-6);
  const timelineWidth = Math.max(1, total * pixelsPerSecond);
  const standardPreview = previewSize(width, height, insets.top, insets.bottom, expanded, (soundCues.length ? 26 : 0) + (voiceoverDuration > 0 ? 26 : 0));
  const magicHeight = Math.max(140, height * 0.58 - insets.top - 48);
  const sheetHeight = Math.max(250, Math.min(height * 0.4, 360));
  const adjustPreviewHeight = Math.max(140, height * 0.55 - insets.top - 48);
  const captionPreviewHeight = Math.max(180, height * 0.62 - insets.top - 8);
  // Every open sheet keeps the preview full width edge to edge and overlays the bottom.
  const previewHeight = curveCustomOpen ? Math.max(0, Math.min(standardPreview.height, height - insets.top - Math.max(insets.bottom, 12) - Math.min(236, height * 0.28) - 215)) : captionSheet ? captionPreviewHeight
    : renderMagic ? magicHeight
      : adjustSheetOpen ? adjustPreviewHeight
        : standardPreview.height;
  const previewWidth = curveCustomOpen ? previewHeight * 9 / 16 : captionSheet || renderMagic || adjustSheetOpen ? width : standardPreview.width;
  const sheetOverlayOpen = Boolean(captionSheet || renderMagic || adjustSheetOpen);
  const hideTimelineChrome = Boolean(adjustSheetOpen || captionSheet);
  // Screen-centre playhead. The mute column sits left of the strip, so the pad is measured from the window centre.
  const centerPad = Math.max(1, width / 2 - TRACK_HEADER_W);
  const clipStartX = centerPad + (activeClip ? timelineStartOf(clips, currentClip, speed) : 0) * pixelsPerSecond - scrollX;
  const clipSpan = activeClip ? clipOutputDuration(activeClip, speed) * pixelsPerSecond : 0;
  // TikTok centres each trim handle on the clip edge, so the playhead bisects the handle at the start.
  const trimLeftX = clipStartX - TRIM_HANDLE_W / 2;
  const trimRightX = clipStartX + clipSpan - TRIM_HANDLE_W / 2;
  // TikTok keeps the add button on the right until the end of the clip scrolls into view.
  const addPinned = centerPad + timelineWidth - scrollX >= trackWidth - 8;

  const clipWidths = clips.map((clip) => Math.max(1, clipOutputDuration(clip, speed) * pixelsPerSecond));
  const clipStarts: number[] = [];
  let clipCursor = 0;
  clipWidths.forEach((clipWidth) => { clipStarts.push(clipCursor); clipCursor += clipWidth; });
  const reorderLayout = useRef({ starts: clipStarts, widths: clipWidths });
  reorderLayout.current = { starts: clipStarts, widths: clipWidths };
  const reorderDragRef = useRef<{ from: number; to: number; dx: number } | null>(null);
  const [reorderDrag, setReorderDrag] = useState<{ from: number; to: number; dx: number } | null>(null);
  const startClipReorder = useCallback((from: number) => {
    const next = { from, to: from, dx: 0 };
    reorderDragRef.current = next;
    setReorderDrag(next);
    onTrimInteraction(true);
  }, [onTrimInteraction]);
  const moveClipReorder = useCallback((from: number, dx: number) => {
    const { starts, widths } = reorderLayout.current;
    if (!widths[from]) return;
    const next = { from, to: reorderTargetIndex(starts, widths, from, dx), dx };
    reorderDragRef.current = next;
    setReorderDrag(next);
  }, []);
  const dropClipReorder = useCallback((from: number, dx: number, success: boolean) => {
    const current = reorderDragRef.current;
    if (!current) return;
    reorderDragRef.current = null;
    setReorderDrag(null);
    onTrimInteraction(false);
    if (!success) return;
    const { starts, widths } = reorderLayout.current;
    const to = widths[from] ? reorderTargetIndex(starts, widths, from, dx) : from;
    if (to !== from) onReorderClip?.(from, to);
  }, [onReorderClip, onTrimInteraction]);

  return <View style={[styles.root, { paddingTop: captionSheet ? 8 : insets.top, paddingBottom: Math.max(insets.bottom, captionSheet ? 4 : 12) + 8 }]}>
    {captionSheet ? null : speedClipId ? <View style={styles.speedTopGap} /> : <View style={[styles.header, compact && styles.compactBar]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Cancel" hitSlop={hitSlop} onPress={onBack} style={styles.headerButton}>
        <Text style={styles.headerText}>Cancel</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Save" hitSlop={hitSlop} onPress={onNext} style={styles.headerButton}>
        <Text style={styles.headerText}>Save</Text>
      </Pressable>
    </View>}
    <View style={[styles.preview, { width: previewWidth, height: previewHeight }, sheetOverlayOpen && styles.adjustPreview, speedClipId && styles.speedPreview]}>
      {previewWidth > 0 && previewHeight > 0 ? renderPreview(previewWidth, previewHeight) : null}
    </View>
    <View style={[styles.transport, transportInline ? styles.transportInline : styles.transportStacked, Boolean(captionSheet) && styles.captionTransport, hideTimelineChrome && styles.hiddenSheetContent]}>
      {transportInline ? null : <View style={styles.transportMetaRow}>
        <Text style={styles.time} numberOfLines={1}>{formatDuration(playhead)} / {formatDuration(total)}</Text>
        <View style={styles.transportActions}>
          <Pressable accessibilityRole="button" accessibilityLabel="Undo" disabled={!canUndo} accessibilityState={{ disabled: !canUndo }} style={styles.historyButton} onPress={onUndo}><Ionicons name="arrow-undo-outline" size={28} color={canUndo ? chrome.text : chrome.subtle} /></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Redo" disabled={!canRedo} accessibilityState={{ disabled: !canRedo }} style={styles.historyButton} onPress={onRedo}><Ionicons name="arrow-redo-outline" size={28} color={canRedo ? chrome.text : chrome.subtle} /></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={expanded ? 'Reduce preview' : 'Expand preview'} hitSlop={hitSlop} onPress={() => setExpanded(!expanded)} style={styles.historyButton}><Ionicons name={expanded ? 'contract-outline' : 'expand-outline'} size={21} color={chrome.text} /></Pressable>
        </View>
      </View>}
      {transportInline ? <Text style={styles.timeInline} numberOfLines={1}>{formatDuration(playhead)} / {formatDuration(total)}</Text> : null}
      <View style={[styles.transportNavRow, transportInline && styles.transportNavRowInline]}>
        <Pressable accessibilityRole="button" accessibilityLabel={transportNames[0]} hitSlop={hitSlop} onPress={() => transportSeek('start')} style={[styles.transportNavButton, { width: transportNavSize, height: transportNavSize }]}>
          <Ionicons name="play-skip-back-outline" size={transportNavIcon} color={chrome.text} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={transportNames[1]} hitSlop={hitSlop} onPress={() => transportSeek('stepBack')} style={[styles.transportNavButton, { width: transportNavSize, height: transportNavSize }]}>
          <Ionicons name="play-back-outline" size={transportNavIcon} color={chrome.text} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Play'} hitSlop={hitSlop} onPress={onPlay} style={[styles.transportNavButton, { width: transportNavSize, height: transportNavSize }]}>
          <Ionicons name={playing ? 'pause' : 'play'} size={transportPlayIcon} color={chrome.text} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={transportNames[2]} hitSlop={hitSlop} onPress={() => transportSeek('stepForward')} style={[styles.transportNavButton, { width: transportNavSize, height: transportNavSize }]}>
          <Ionicons name="play-forward-outline" size={transportNavIcon} color={chrome.text} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={transportNames[3]} hitSlop={hitSlop} onPress={() => transportSeek('end')} style={[styles.transportNavButton, { width: transportNavSize, height: transportNavSize }]}>
          <Ionicons name="play-skip-forward-outline" size={transportNavIcon} color={chrome.text} />
        </Pressable>
      </View>
      {transportInline ? <View style={styles.transportActions}>
        <Pressable accessibilityRole="button" accessibilityLabel="Undo" disabled={!canUndo} accessibilityState={{ disabled: !canUndo }} style={styles.historyButton} onPress={onUndo}><Ionicons name="arrow-undo-outline" size={28} color={canUndo ? chrome.text : chrome.subtle} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Redo" disabled={!canRedo} accessibilityState={{ disabled: !canRedo }} style={styles.historyButton} onPress={onRedo}><Ionicons name="arrow-redo-outline" size={28} color={canRedo ? chrome.text : chrome.subtle} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={expanded ? 'Reduce preview' : 'Expand preview'} hitSlop={hitSlop} onPress={() => setExpanded(!expanded)} style={styles.historyButton}><Ionicons name={expanded ? 'contract-outline' : 'expand-outline'} size={21} color={chrome.text} /></Pressable>
      </View> : null}
    </View>
    <View style={[styles.timelineRow, (hideTimelineChrome || curveCustomOpen) && styles.hiddenSheetContent]}>
      <View style={styles.trackHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel={muted ? 'Unmute audio output' : 'Mute audio output'} accessibilityHint="Controls original clip audio in the timeline" hitSlop={hitSlop} onPress={onMute}>
          <Ionicons name={muted ? 'volume-mute-outline' : 'volume-high-outline'} color="#FFFFFF" size={22} />
        </Pressable>
      </View>
      <View style={styles.timelineViewport} onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}>
        <GestureDetector gesture={timelineGesture}>
                    <ScrollView ref={scrollRef} horizontal showsHorizontalScrollIndicator={false} scrollEventThrottle={16} scrollEnabled={!trimDragging && !pinching && !reorderDrag}
            onScrollBeginDrag={() => { isDragging.current = true; }}
            onScrollEndDrag={(event) => { if (Math.abs(event.nativeEvent.velocity?.x ?? 0) < 0.01) isDragging.current = false; }}
            onMomentumScrollBegin={() => { isDragging.current = true; }}
            onMomentumScrollEnd={() => { isDragging.current = false; }}
            onScroll={(event) => {
              const x = Math.max(0, event.nativeEvent.contentOffset.x);
              scrollXRef.current = x;
              setScrollX(x);
              // Playback scrollTo stays aligned with the playhead. A user drag moves the strip away, then we seek.
              if (syncingScroll.current || isTrimmingRef.current || pinching) return;
              const expected = Math.max(0, playheadRef.current * ppsRef.current);
              if (!isDragging.current && Math.abs(x - expected) < 1.5) return;
              isDragging.current = true;
              if (dragSettle.current) clearTimeout(dragSettle.current);
              dragSettle.current = setTimeout(() => { isDragging.current = false; }, 140);
              const time = timeAtOffset(x, ppsRef.current, totalRef.current);
              playheadRef.current = time;
              onSeekRef.current(time, true);
            }}>
            <View {...webScrubProps} style={{ width: centerPad + Math.max(timelineWidth, 80) + ADD_SLOT_WIDTH + centerPad, paddingLeft: centerPad }}>
              <GestureDetector gesture={rulerGesture}>
                <View style={[styles.ruler, { width: timelineWidth }]}>
                  {rulerMinorTicks.map((time) => <View key={`minor-${time}`} pointerEvents="none" style={[styles.minorTick, { left: time * pixelsPerSecond }]} />)}
                  {rulerLabels.map((time) => {
                    const x = time * pixelsPerSecond;
                    // Centre the label on its tick, including 0:00, which sits on the playhead at the start.
                    return <Text key={`label-${time}`} numberOfLines={1} pointerEvents="none" style={[styles.tickText, { left: x - 20 }]}>{formatDuration(time)}</Text>;
                  })}
                  {rulerLabels.map((time) => <View key={`major-${time}`} pointerEvents="none" style={[styles.tickMark, { left: time * pixelsPerSecond }]} />)}
                </View>
              </GestureDetector>
              <View style={styles.videoTrack}>
                {clips.map((clip, clipIndex) => (
                  <ReorderableClip key={clip.id} index={clipIndex} total={clips.length} width={clipWidths[clipIndex]}
                    images={frames[clip.id] ?? frameCache.get(`${clip.uri}|${clip.start}|${clip.end}`) ?? cachedFramesForClip(clip) ?? []} selected={clipIndex === currentClip}
                    dragging={reorderDrag?.from === clipIndex} shift={reorderDrag?.from === clipIndex ? reorderDrag.dx : 0}
                    dropTarget={Boolean(reorderDrag && reorderDrag.from !== clipIndex && reorderDrag.to === clipIndex)}
                    onSelect={() => onSelectClip(clipIndex)}
                    onStart={() => startClipReorder(clipIndex)}
                    onMove={(dx) => moveClipReorder(clipIndex, dx)}
                    onDrop={(dx, success) => dropClipReorder(clipIndex, dx, success)} />
                ))}
                <Pressable accessibilityRole="button" accessibilityLabel="Add clips" hitSlop={hitSlop} onPress={onAdd}
                  pointerEvents={addPinned ? 'none' : 'auto'} style={[styles.add, addPinned && styles.addHidden]}><Ionicons name="add" size={24} color="#111111" /></Pressable>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={music ? `Edit sound ${music.title}` : 'Add sound'} onPress={onAudio}
                style={[styles.audio, !music && styles.audioEmpty, { width: Math.max(80, Math.min(total, music?.duration ?? total) * pixelsPerSecond) }]}>
                <Ionicons name="musical-note" size={16} color="#101326" />
                <Text numberOfLines={1} style={styles.audioText}>{music?.title ?? addSoundLabel}</Text>
                {musicSelected && <View style={styles.selectedMusicBorder} />}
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
              {videoOverlays.map((item) => <View key={item.id} style={[styles.extraAudio, {
                marginLeft: Math.max(0, item.start) * pixelsPerSecond,
                width: Math.max(24, Math.min(total - item.start, item.end - item.start) * pixelsPerSecond),
                flexDirection: 'row', paddingHorizontal: 0,
              }, item.id === selectedVideoOverlay && styles.sfxSelected]}>
                <GestureDetector gesture={videoLayerGesture(item.id, 'start')}><View accessibilityLabel="Trim video overlay start" style={styles.voiceEdge} /></GestureDetector>
                <GestureDetector gesture={videoLayerGesture(item.id, 'move')}><View accessibilityLabel="Move video overlay" style={styles.voiceMove}><Ionicons name="reorder-two" size={14} color="#20203B" /></View></GestureDetector>
                <Pressable accessibilityRole="button" accessibilityLabel="Select video overlay" accessibilityState={{ selected: item.id === selectedVideoOverlay }}
                  onPress={() => onSelectVideoOverlay?.(item.id)} style={{ flex: 1 }}><Text style={styles.audioText} numberOfLines={1}>Overlay</Text></Pressable>
                <GestureDetector gesture={videoLayerGesture(item.id, 'end')}><View accessibilityLabel="Trim video overlay end" style={styles.voiceEdge} /></GestureDetector>
              </View>)}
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
              {texts.some((item) => item.text.trim() && item.end > item.start && item.start < total) ? <View style={[styles.captionLane, { width: timelineWidth }]}>
                {texts.filter((item) => item.text.trim() && item.start < total && item.end > 0).map((item) => {
                  const left = Math.max(0, item.start) * pixelsPerSecond;
                  const width = Math.max(24, (Math.min(total, item.end) - Math.max(0, item.start)) * pixelsPerSecond);
                  const selected = item.id === selectedTextId;
                  return <View key={item.id} style={[styles.textClip, selected && styles.textClipSelected, { left, width }]}>
                    {selected ? <GestureDetector gesture={textLayerGesture(item.id, 'start')}><View accessibilityLabel="Trim text start" style={styles.voiceEdge} /></GestureDetector> : null}
                    <GestureDetector gesture={textLayerGesture(item.id, 'move')}>
                      <Pressable accessibilityRole="button" accessibilityLabel={`Text clip ${item.text}`} accessibilityState={{ selected }}
                        onPress={() => { setSelectedTextId(item.id); onSeek(item.start); }} style={styles.textClipBody}>
                        <Text numberOfLines={1} style={styles.captionClipText}>{item.text}</Text>
                      </Pressable>
                    </GestureDetector>
                    {selected ? <GestureDetector gesture={textLayerGesture(item.id, 'end')}><View accessibilityLabel="Trim text end" style={styles.voiceEdge} /></GestureDetector> : null}
                  </View>;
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
        <View pointerEvents="none" style={[styles.playhead, { left: centerPad - 1 }]}>
          <View style={styles.playheadCap} />
        </View>
        {addPinned ? <Pressable accessibilityRole="button" accessibilityLabel="Add clips" hitSlop={hitSlop} onPress={onAdd}
          style={[styles.add, styles.addPinned]}><Ionicons name="add" size={24} color="#111111" /></Pressable> : null}
        {activeClip?.type === 'video' ? <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          <View accessibilityRole="adjustable" accessibilityLabel="Trim clip start" accessibilityHint="Drag left or right to shorten or lengthen the start of the clip" {...leftTrimPan.panHandlers}
            style={[styles.trimHandle, { left: trimLeftX, top: 29 }]}>
            <View style={styles.trimGrip} />
          </View>
          <View accessibilityRole="adjustable" accessibilityLabel="Trim clip end" accessibilityHint="Drag left or right to shorten or lengthen the end of the clip" {...rightTrimPan.panHandlers}
            style={[styles.trimHandle, { left: trimRightX, top: 29 }]}>
            <View style={styles.trimGrip} />
          </View>
        </View> : null}
        {activeClip?.type === 'video' ? <View pointerEvents="none" style={[styles.trimDuration, { left: clipStartX + TRIM_HANDLE_W / 2 + 6 }]}>
          <Text style={styles.trimDurationText}>{clipOutputDuration(activeClip, speed).toFixed(1)}s</Text>
        </View> : null}
      </View>
    </View>
    {active && voiceClipId && activeClip?.id === voiceClipId ? <VoiceEffectsSheet key={voiceClipId} clip={activeClip}
      onSave={(filter) => useEditorStore.getState().setActiveClipVoiceFilter(voiceClipId, filter)}
      onClose={() => setVoiceClipId(null)} onRecord={(sourceSeconds) => { setVoiceClipId(null); onSeek(timelineAtSource(clips, currentClip, sourceSeconds, speed)); onTool('voiceover'); }} /> : null}
    {renderMagic?.(frames[clips[currentClip]?.id]?.[0])}
    {captionSheet ? <View style={[styles.captionSheetOverlay, { height: sheetHeight, bottom: keyboardPad }]}>{captionSheet}</View> : null}
    {editNotice && editMode ? <Text accessibilityLiveRegion="polite" style={styles.editNotice}>{editNotice}</Text> : null}
    {motionBlurSession && activeClip?.id === motionBlurSession.clipId ? <MotionBlurSheet session={motionBlurSession} /> : speedClipId && activeClip?.id === speedClipId ? (curveSession?.clipId === speedClipId ? <CurveSpeedSheet clip={activeClip} session={curveSession} value={activeClip.editSpeed ?? 1} baseRate={speed * (activeClip.initialSpeed ?? 1) * (activeClip.editSpeed ?? 1)} onChangeSpeed={(value) => onChangeSpeed(speedClipId, value)} onCustomChange={setCurveCustomOpen} onDone={() => { finishCurveSession(true); setCurveCustomOpen(false); setSpeedClipId(null); onTrimInteraction(false); }} /> : <SpeedSheet value={activeClip.editSpeed ?? 1} onChange={(value) => onChangeSpeed(speedClipId, value)} onDone={() => { setSpeedClipId(null); onTrimInteraction(false); }} />) : captionSheet ? null : editMode ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.dock, hideTimelineChrome && styles.hiddenSheetContent]} contentContainerStyle={styles.editDock}>
      <Pressable accessibilityRole="button" accessibilityLabel={editNames[5]} onPress={() => { setEditNotice(''); setEditMode(false); }} style={[styles.editTool, { width: toolWidth }]}>
        <Ionicons name="chevron-down" color={chrome.text} size={24} />
      </Pressable>
      {([
        { id: 'split', icon: 'cut-outline', name: editNames[0] },
        { id: 'speed', icon: 'speedometer-outline', name: editNames[1] },
        { id: 'delete', icon: 'trash-outline', name: editNames[2] },
        { id: 'voice', icon: 'stats-chart-outline', name: editNames[3] },
        { id: 'motion', icon: 'walk-outline', name: editNames[4] },
      ] as const).map((item) => {
        const disabled = splitting || (item.id === 'delete' ? clips.length <= 1 && !musicSelected : item.id === 'motion' ? activeClip?.type !== 'video' || !onOpenMotionBlur : (item.id === 'speed' || item.id === 'voice') ? activeClip?.type !== 'video' : item.id !== 'split');
        return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.name} accessibilityState={{ disabled }} disabled={disabled}
          onPress={() => {
            if (splitPending.current) return;
            if (item.id === 'delete') {
              if (activeClip) {
                if (clips.length <= 1 && !musicSelected) {
                  // Single clip delete: exit editor instead of removing (preserves discardClip guard)
                  setEditNotice('');
                  onBack();
                  return;
                }
                if (onDelete(activeClip.id)) setEditNotice('');
                return;
              }
              return;
            }
            if (item.id === 'voice') {
              if (activeClip?.type !== 'video') return;
              onOpenVoiceEffects();
              setVoiceClipId(activeClip.id);
              return;
            }
            if (item.id === 'motion') {
              if (activeClip?.type === 'video') onOpenMotionBlur?.(activeClip.id);
              return;
            }
            if (item.id === 'speed') {
              const id = activeClip?.id;
              if (!id) return;
              splitPending.current = true;
              setSplitting(true);
              void onOpenSpeed().then((error) => {
                if (error) { setEditNotice(error); return; }
                setEditNotice(''); onTrimInteraction(true); curveSessionClip.current = curveSessionRef.current?.clipId === id ? id : null; activeCurveSessionRef.current = curveSessionClip.current ? curveSessionRef.current : undefined; setSpeedClipId(id);
              }).catch(() => setEditNotice(editNames[7]))
                .finally(() => { splitPending.current = false; setSplitting(false); });
              return;
            }
            splitPending.current = true;
            setSplitting(true);
            void onSplit().then((result) => setEditNotice(result === 'ok' ? '' : editNames[result === 'edge' ? 6 : 7]))
              .catch(() => setEditNotice(editNames[7]))
              .finally(() => { splitPending.current = false; setSplitting(false); });
          }} style={[styles.editTool, { width: toolWidth }]}>
          <Ionicons name={item.icon} color={disabled ? chrome.subtle : chrome.text} size={23} />
          <Text numberOfLines={1} style={[styles.toolText, styles.editToolText, disabled && styles.editToolLabelDisabled]}>{item.name}</Text>
        </Pressable>;
      })}
    </ScrollView> : <FlatList horizontal data={canAddVideoOverlay ? tools : tools.filter((item) => item.id !== 'overlay')} keyExtractor={(item) => item.id} showsHorizontalScrollIndicator={false} style={[styles.dock, hideTimelineChrome && styles.hiddenSheetContent]}
      contentContainerStyle={styles.dockContent}       renderItem={({ item, index }) =>
        <Pressable accessibilityRole="button" accessibilityLabel={names[index]} accessibilityState={{ selected: item.id === 'edit' && editMode }} hitSlop={hitSlop} onPress={() => {
          if (item.id === 'edit') {
            if (!editMode) setScrollX(scrollXRef.current);
            setEditMode(!editMode);
            return;
          }
          setEditMode(false); onTool(item.id);
        }} style={[styles.tool, { width: toolWidth }, compact && styles.compactTool, item.id === 'edit' && editMode && styles.toolActive]}>
          <Ionicons name={item.icon} color="#FFFFFF" size={23} />
          <Text numberOfLines={1} adjustsFontSizeToFit style={styles.toolText}>{names[index]}</Text>
        </Pressable>} />}
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  header: { height: 48, paddingHorizontal: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  speedTopGap: { height: 24 },
  compactBar: { height: 42 },
  headerButton: { minWidth: TOUCH_TARGET, height: TOUCH_TARGET, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  headerText: { color: '#FFFFFF', fontSize: 17, fontWeight: '600' },
  preview: { alignSelf: 'center', borderRadius: 2, borderWidth: 1, borderColor: '#FFFFFF', overflow: 'hidden', backgroundColor: '#171717' },
  speedPreview: { borderRadius: 0, borderWidth: 1, borderColor: chrome.text },
  adjustPreview: { alignSelf: 'stretch', borderRadius: 0 },
  hiddenSheetContent: { display: 'none' },
  captionSheetOverlay: { position: 'absolute', left: 0, right: 0, zIndex: 50, elevation: 50 },
  transport: { paddingHorizontal: 14, paddingVertical: 2 },
  transportInline: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH_TARGET },
  transportStacked: { flexDirection: 'column', minHeight: TOUCH_TARGET * 2 },
  captionTransport: { minHeight: TOUCH_TARGET * 2 },
  transportMetaRow: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH_TARGET },
  transportNavRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%', minHeight: TOUCH_TARGET },
  transportNavRowInline: { flex: 1, justifyContent: 'center', gap: 2, minWidth: 0 },
  time: { color: chrome.text, fontSize: 12, fontVariant: ['tabular-nums'], flex: 1, flexShrink: 1, paddingRight: 8 },
  timeInline: { color: chrome.text, fontSize: 12, fontVariant: ['tabular-nums'], width: 76, flexShrink: 0 },
  transportNavButton: { alignItems: 'center', justifyContent: 'center' },
  transportActions: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  historyButton: { width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  timelineRow: { flex: 1, minHeight: 0, flexDirection: 'row', overflow: 'hidden' },
  trackHeader: { width: TRACK_HEADER_W, paddingTop: 42, alignItems: 'center' },
  timelineViewport: { flex: 1, overflow: 'hidden' },
  ruler: { height: 29, overflow: 'visible' },
  tickText: { position: 'absolute', top: 0, width: 40, color: '#AAAAAA', fontSize: 10, textAlign: 'center' },
  tickMark: { position: 'absolute', top: 15, width: 1, height: 8, backgroundColor: '#AAAAAA' },
  minorTick: { position: 'absolute', top: 19, width: 1, height: 4, backgroundColor: '#555555' },
  videoTrack: { flexDirection: 'row', height: 58, alignItems: 'center' },
  selectedClip: { ...StyleSheet.absoluteFillObject, borderWidth: 2, borderColor: '#FFFFFF', borderRadius: 5 },
  filmstrip: { height: 56, flexDirection: 'row', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#232326', borderRadius: 5 },
  clipDragging: { zIndex: 8, elevation: 8, opacity: 0.94, borderRadius: 7 },
  clipDropTarget: { borderWidth: 2, borderColor: chrome.primary },
  add: { width: 44, height: 44, marginLeft: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: 22 },
  addHidden: { opacity: 0 },
  addPinned: { position: 'absolute', right: 8, top: 36, marginLeft: 0, zIndex: 4, elevation: 4 },
  audio: { height: 34, flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, paddingHorizontal: 9, borderRadius: 8, backgroundColor: '#2DD4BF' },
  audioEmpty: { backgroundColor: '#202124', borderStyle: 'dashed', borderWidth: 1, borderColor: '#555' },
  audioText: { color: '#0B1F1C', flex: 1, fontSize: 12, fontWeight: '600' },
  selectedMusicBorder: { position: 'absolute', top: -3, right: -3, bottom: -3, left: -3, borderWidth: 2, borderColor: '#0B1F1C', borderRadius: 12 },
  voiceMove: { width: 14, justifyContent: 'center' },
  voiceEdge: { width: 9, backgroundColor: 'rgba(255,255,255,0.45)', alignSelf: 'stretch' },
  extraAudio: { height: 22, marginTop: 4, borderRadius: 5, backgroundColor: '#5EEAD4', paddingHorizontal: 3, justifyContent: 'center' },
  effectLane: { height: 26 },
  sfxSelected: { borderColor: '#FFFFFF', borderWidth: 2 },
  effectCue: { position: 'absolute', alignItems: 'center' },
  captionLane: { height: 26, marginTop: 6 },
  captionClip: { position: 'absolute', top: 0, height: 26, borderRadius: 6, backgroundColor: '#7C3AED', paddingHorizontal: 6, justifyContent: 'center', overflow: 'hidden' },
  captionClipSelected: { backgroundColor: '#A78BFA' },
  textClip: { position: 'absolute', top: 0, height: 26, borderRadius: 6, backgroundColor: chrome.primary, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  textClipSelected: { borderWidth: 2, borderColor: '#FFFFFF' },
  textClipBody: { flex: 1, height: '100%', justifyContent: 'center', paddingHorizontal: 6 },
  captionClipText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  playhead: { position: 'absolute', top: 20, bottom: 16, width: 2, backgroundColor: chrome.text, borderRadius: 1 },
  playheadCap: { position: 'absolute', top: -5, left: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: chrome.text },
  trimHandle: { position: 'absolute', width: TRIM_HANDLE_W, height: 58, borderRadius: 9, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', zIndex: 6, elevation: 6, borderWidth: 1, borderColor: 'rgba(0,0,0,0.28)' },
  trimGrip: { width: 4, height: 26, borderRadius: 2, backgroundColor: chrome.primary },
  trimGhost: { position: 'absolute', top: 29, bottom: 29, backgroundColor: 'rgba(0,0,0,0.15)', zIndex: 5, pointerEvents: 'none' },
  trimDuration: { position: 'absolute', top: 32, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: 'rgba(18,18,18,0.85)', zIndex: 7, elevation: 7 },
  trimDurationText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  dock: { flexGrow: 0, maxHeight: 80 },
  dockContent: { gap: 6, paddingHorizontal: 12, paddingTop: 6 },
  editDock: { paddingHorizontal: 12, alignItems: 'center' },
  editTool: { minHeight: TOUCH_TARGET, height: 68, justifyContent: 'center', alignItems: 'center', gap: 3, paddingHorizontal: 0 },
  editToolText: { fontSize: 9.5, lineHeight: 12 },
  editToolLabelDisabled: { color: chrome.subtle },
  editNotice: { color: chrome.muted, fontSize: 12, textAlign: 'center', paddingHorizontal: 12 },
  tool: { height: 58, borderRadius: 10, backgroundColor: chrome.control, justifyContent: 'center', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  toolActive: { backgroundColor: chrome.primary },
  compactTool: { height: 50 },
  audioTool: { width: 72, height: 72, borderRadius: 16, backgroundColor: '#242424' },
  audioToolText: { fontSize: 14 },
  toolText: { color: '#FFFFFF', fontSize: 11, textAlign: 'center' },
});
