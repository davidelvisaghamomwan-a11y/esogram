import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PanResponder, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ViewProps } from 'react-native';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useLanguage } from '@/lib/i18n';
import { TOUCH_TARGET } from '@/lib/layout';
import { editorChromeColors as chrome } from '@/lib/theme';
import { fonts2026 } from '@/src/theme/fonts2026';
import { MIN_CLIP_SECONDS, clipOutputDuration, effectiveClipSpeed, timelineAtSource, timelineStartOf, useEditorStore } from '@/src/store/editorStore';
import type { EditorClip, VideoOverlay } from '@/src/types/create';
import { TIMELINE_SOUND_EFFECTS, type TimelineSoundCue } from '@/lib/media/timelineSoundEffects';
import type { CaptionItem, MusicChoice } from './editorData';
import {
  previewSize,
  timeAtOffset,
  timelineDefaultPixelsPerSecond,
  timelineMaxPixelsPerSecond,
  timelineMinPixelsPerSecond,
  timelineRulerSteps,
} from './multiTrackLayout';
import { readWebFilmstrip } from './webFilmstrip';
import { VoiceEffectsSheet } from './VoiceEffectsSheet';
import { SpeedSheet } from './SpeedSheet';
import { MotionBlurSheet, type MotionBlurSession } from './MotionBlurSheet';
import { CurveSpeedSheet, type CurveSpeedSession } from './CurveSpeedSheet';

type Tool = 'edit' | 'sound' | 'voiceover' | 'sfx' | 'text' | 'effects' | 'magic' | 'captions' | 'adjust' | 'overlay';
type Props = {
  clips: EditorClip[]; currentClip: number; onSelectClip: (index: number) => void; speed: number; total: number; playhead: number; playing: boolean;
  music: MusicChoice | null; soundCues: TimelineSoundCue[]; voiceoverDuration: number; voiceoverStart: number; onVoiceoverEdit: (mode: 'move' | 'start' | 'end', delta: number) => void; muted: boolean; active: boolean;
  onSeek: (seconds: number) => void; onPlay: () => void; onMute: () => void;
  onBack: () => void; onNext: () => void; onAdd: () => void; onAudio: () => void;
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
  captionSheet?: ReactNode;
  adjustSheetOpen?: boolean;
  renderMagic?: (thumbnail?: string) => ReactNode;
  renderPreview: (width: number, height: number) => ReactNode;
  /** Omit until the caller can preview, persist and export curves safely. */
  curveSession?: CurveSpeedSession;
  motionBlurSession?: MotionBlurSession;
  onOpenMotionBlur?: (clipId: string) => boolean;
  onReplace?: () => void;
  onCrop?: () => void;
  onVolume?: () => void;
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
const editLabels = {
  en: ['Split', 'Speed', 'Delete', 'Voice effect', 'Motion blur', 'Close edit tools', 'Move the playhead inside the clip to split it.', 'Could not read the video position. Try again.', 'Move earlier', 'Move later', 'Replace', 'Crop', 'Replace sound', 'Beats', 'Volume', 'Edit tools'],
  es: ['Dividir', 'Velocidad', 'Eliminar', 'Efecto de voz', 'Desenfoque', 'Cerrar edición', 'Mueve el cursor dentro del clip para dividirlo.', 'No se pudo leer la posición del video. Inténtalo de nuevo.', 'Mover antes', 'Mover después', 'Reemplazar', 'Recortar', 'Reemplazar sonido', 'Ritmos', 'Volumen', 'Herramientas de edición'],
  fr: ['Diviser', 'Vitesse', 'Supprimer', 'Effet vocal', 'Flou', 'Fermer les outils', 'Déplacez la tête de lecture dans le clip pour le diviser.', 'Impossible de lire la position de la vidéo. Réessayez.', 'Déplacer avant', 'Déplacer après', 'Remplacer', 'Rogner', 'Remplacer le son', 'Rythmes', 'Volume', 'Outils de montage'],
  de: ['Teilen', 'Tempo', 'Löschen', 'Stimmeffekt', 'Bewegungsunschärfe', 'Bearbeitung schließen', 'Bewege den Abspielkopf zum Teilen in den Clip.', 'Die Videoposition konnte nicht gelesen werden. Versuche es erneut.', 'Nach vorne', 'Nach hinten', 'Ersetzen', 'Zuschneiden', 'Ton ersetzen', 'Beats', 'Lautstärke', 'Bearbeitungswerkzeuge'],
  pt: ['Dividir', 'Velocidade', 'Excluir', 'Efeito de voz', 'Desfoque', 'Fechar edição', 'Mova o cursor para dentro do clipe para dividi-lo.', 'Não foi possível ler a posição do vídeo. Tente novamente.', 'Mover antes', 'Mover depois', 'Substituir', 'Cortar', 'Substituir som', 'Batidas', 'Volume', 'Ferramentas de edição'],
} as const;
const tools: { id: Tool; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'edit', icon: 'cut-outline' }, { id: 'sound', icon: 'musical-notes-outline' },
  { id: 'voiceover', icon: 'mic-outline' }, { id: 'sfx', icon: 'volume-high-outline' }, { id: 'text', icon: 'text-outline' }, { id: 'effects', icon: 'color-wand-outline' },
  { id: 'magic', icon: 'sparkles-outline' }, { id: 'captions', icon: 'chatbox-ellipses-outline' }, { id: 'adjust', icon: 'options-outline' },
  { id: 'overlay', icon: 'layers-outline' },
];
const hitSlop = { top: 8, bottom: 8, left: 4, right: 4 };
/** Visible width of the white clip trim pill. */
const TRIM_HANDLE_W = 14;
/** Invisible touch width around each trim pill. */
const TRIM_TOUCH_W = 48;
/** Two-digit clock label used by the timeline transport and ruler. */
function clockLabel(seconds: number) {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}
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
function ReorderableClip({ index, total, width, images, selected, duration, dragging, shift, dropTarget, onSelect, onStart, onMove, onDrop }: {
  index: number; total: number; width: number; images: string[]; selected: boolean; duration: number; dragging: boolean; shift: number; dropTarget: boolean;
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
        <Ionicons name="film-outline" size={18} color={chrome.subtle} />}
      {selected ? <View pointerEvents="none" style={styles.selectedClip} /> : null}
      {selected ? <Text pointerEvents="none" style={styles.clipDuration}>{duration.toFixed(1)}s</Text> : null}
    </Pressable>
  </GestureDetector>;
}

/** Two film bars with a cut gap, the TikTok timeline Split tool. */
function SplitDockIcon({ color }: { color: string }) {
  return <View style={styles.splitIcon}><View style={[styles.splitBar, { backgroundColor: color }]} /><View style={[styles.splitBar, { backgroundColor: color }]} /></View>;
}

export function MultiTrackEditor({ clips, currentClip, onSelectClip, speed, total, playhead, playing, music, soundCues, voiceoverDuration, voiceoverStart, onVoiceoverEdit, muted, active,
  onSeek, onPlay, onMute, onBack, onNext, onAdd, onAudio, onSfxClip, selectedSfx, onTool, onTrim, onTrimInteraction, onUndo, onRedo, onSplit, onDelete, onReorderClip, onOpenVoiceEffects, onOpenSpeed, onChangeSpeed, canUndo, canRedo, captions, selectedCaptionId, onSelectCaptionClip, captionSheet, adjustSheetOpen, renderPreview, renderMagic, curveSession, motionBlurSession, onOpenMotionBlur, onReplace, onCrop, onVolume, canAddVideoOverlay, videoOverlays = [], selectedVideoOverlay, onSelectVideoOverlay, onVideoOverlayEdit }: Props) {
  const { width, height } = useWindowDimensions();
  const keyboardPad = useKeyboardPadding();
  const insets = useSafeAreaInsets();
  const { language } = useLanguage();
  const compact = height < 450;
  const toolWidth = Math.max(TOUCH_TARGET, Math.min(72, Math.floor((width - insets.left - insets.right - 24 - 5 * 6) / 6)));
  const names = labels[language.code as keyof typeof labels] ?? labels.en;
  const editNames = editLabels[language.code as keyof typeof editLabels] ?? editLabels.en;
  const [expanded, setExpanded] = useState(false);
  const [editMode, setEditMode] = useState(true);
  const [showBeats, setShowBeats] = useState(false);
  const [editNotice, setEditNotice] = useState('');
  const [splitting, setSplitting] = useState(false);
  const [voiceClipId, setVoiceClipId] = useState<string | null>(null);
  const [speedClipId, setSpeedClipId] = useState<string | null>(null);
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
  const [scrollX, setScrollX] = useState(0);
  const [frames, setFrames] = useState<Record<string, string[]>>({});
  const [trackWidth, setTrackWidth] = useState(Math.max(1, width));
  const timelinePad = trackWidth / 2;
  const [zoom, setZoom] = useState<'default' | 'fit' | number>('default');
  const [pinching, setPinching] = useState(false);
  const halfViewport = Math.max(1, trackWidth / 2);
  const minPps = timelineMinPixelsPerSecond(total, halfViewport);
  const maxPps = Math.max(minPps, timelineMaxPixelsPerSecond(trackWidth));
  // Keep the same scale when a clip is trimmed, so its edge moves with the finger and can be extended again.
  const untrimmedTotal = clips.reduce((sum, item) => sum + Math.max(
    clipOutputDuration(item, speed),
    (item.type === 'video' ? item.sourceDuration : item.end) / Math.max(0.25, Math.abs(effectiveClipSpeed(item, speed))),
  ), 0);
  const defaultPps = timelineDefaultPixelsPerSecond(Math.max(total, untrimmedTotal), trackWidth);
  const pixelsPerSecond = zoom === 'default'
    ? Math.max(0.02, Math.min(maxPps, defaultPps))
    : zoom === 'fit'
      ? minPps
      : Math.max(minPps, Math.min(maxPps, zoom));
  const scrollRef = useRef<ScrollView>(null);
  const scrollXRef = useRef(0);
  const programmaticScrollAt = useRef(0);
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
    programmaticScrollAt.current = Date.now();
    setScrollX(next);
    scrollRef.current?.scrollTo({ x: next, animated: false });
  }, []);

  /** Zoom around the fixed centre playhead: its time stays at the middle of the timeline. */
  const applyZoom = useCallback((nextRaw: number, anchor?: { screenX: number; playhead: number }) => {
    const min = timelineMinPixelsPerSecond(totalRef.current, Math.max(1, trackWidthRef.current / 2));
    const max = Math.max(min, timelineMaxPixelsPerSecond(trackWidthRef.current));
    const nextPps = Math.max(min, Math.min(max, nextRaw));
    setZoom(nextPps);
    if (!anchor) return;
    const maxScroll = Math.max(0, totalRef.current * nextPps);
    scrollTimelineTo(Math.max(0, Math.min(maxScroll, anchor.playhead * nextPps)));
  }, [scrollTimelineTo]);

  const fitWholeVideo = useCallback(() => {
    setZoom('fit');
    onSeekRef.current(0);
    scrollTimelineTo(0);
  }, [scrollTimelineTo]);

  const seekAtRulerX = useCallback((x: number) => {
    onSeekRef.current(timeAtOffset(x, ppsRef.current, totalRef.current));
  }, []);

  // The playhead stays fixed in the centre, so scrolling follows its time while playing or seeking.
  useEffect(() => {
    if (!active || isDragging.current || isTrimmingRef.current) return;
    const target = playhead * ppsRef.current;
    const maxScroll = Math.max(0, totalRef.current * ppsRef.current);
    const next = Math.max(0, Math.min(maxScroll, target));
    if (Math.abs(next - scrollXRef.current) > 0.5) scrollTimelineTo(next);
  }, [playhead, active, scrollTimelineTo]);

  // After a duration or viewport change, keep the scrub position inside the new content.
  useEffect(() => {
    const pps = ppsRef.current;
    const maxScroll = Math.max(0, total * pps);
    const next = Math.max(0, Math.min(scrollXRef.current, maxScroll));
    if (Math.abs(next - scrollXRef.current) > 0.5) scrollTimelineTo(next);
  }, [total, trackWidth, scrollTimelineTo]);

  const scrollGesture = useMemo(() => Gesture.Native(), []);
  const pinch = useMemo(() => Gesture.Pinch().runOnJS(true)
    .blocksExternalGesture(scrollGesture)
    .onStart(() => {
      pinchStart.current = { pps: ppsRef.current, screenX: trackWidthRef.current / 2, playhead: playheadRef.current };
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
  const videoLayerGesture = (id: string, mode: 'move' | 'start' | 'end') => Gesture.Pan().runOnJS(true).activeOffsetX([-5, 5])
    .blocksExternalGesture(scrollGesture)
    .onStart(() => { onSelectVideoOverlay?.(id); onTrimInteraction(true); })
    .onEnd(({ translationX }) => onVideoOverlayEdit?.(id, mode, translationX / pixelsPerSecond))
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
  const previewWidth = curveCustomOpen ? previewHeight * 3 / 4 : captionSheet || renderMagic || adjustSheetOpen ? width : standardPreview.width;
  const sheetOverlayOpen = Boolean(captionSheet || renderMagic || adjustSheetOpen);
  const hideTimelineChrome = Boolean(adjustSheetOpen || captionSheet);
  const clipLeftX = timelinePad + (activeClip ? timelineStartOf(clips, currentClip, speed) : 0) * pixelsPerSecond - scrollX;
  const clipRightX = clipLeftX + (activeClip ? clipOutputDuration(activeClip, speed) * pixelsPerSecond : 0);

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
      <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={hitSlop} onPress={onBack} style={styles.headerBackTouch}>
        <View style={styles.headerBackCircle}>
          <Ionicons name="chevron-back" size={22} color={chrome.text} />
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Next" hitSlop={hitSlop} onPress={onNext} style={[styles.headerNext, compact && styles.compactNext]}>
        <Text style={styles.headerNextText}>Next</Text>
      </Pressable>
    </View>}
    <View style={[styles.preview, { width: previewWidth, height: previewHeight }, sheetOverlayOpen && styles.adjustPreview, speedClipId && styles.speedPreview]}>
      {previewWidth > 0 && previewHeight > 0 ? renderPreview(previewWidth, previewHeight) : null}
    </View>
    <View style={[styles.transport, compact && styles.compactBar, captionSheet ? styles.captionTransport : undefined, hideTimelineChrome && styles.hiddenSheetContent]}>
      <Text style={styles.time}>{clockLabel(playhead)}/{clockLabel(total)}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Play'} hitSlop={hitSlop} onPress={onPlay} style={styles.play}>
        <Ionicons name={playing ? 'pause' : 'play'} size={26} color={chrome.text} />
      </Pressable>
      <View style={styles.transportActions}>
        <Pressable accessibilityRole="button" accessibilityLabel={names[6]} hitSlop={hitSlop} onPress={() => onTool('magic')} style={styles.actionButton}>
          <View style={styles.diamondWrap}>
            <Ionicons name="diamond-outline" size={22} color={chrome.text} />
            <Ionicons name="sparkles" size={9} color={chrome.text} style={styles.diamondSparkle} />
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Undo" disabled={!canUndo} accessibilityState={{ disabled: !canUndo }} hitSlop={hitSlop} style={styles.actionButton} onPress={onUndo}>
          <Ionicons name="arrow-undo-outline" size={23} color={canUndo ? chrome.text : chrome.panelMuted} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Redo" disabled={!canRedo} accessibilityState={{ disabled: !canRedo }} hitSlop={hitSlop} style={styles.actionButton} onPress={onRedo}>
          <Ionicons name="arrow-redo-outline" size={23} color={canRedo ? chrome.text : chrome.panelMuted} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={expanded ? 'Reduce preview' : 'Expand preview'} hitSlop={hitSlop} onPress={() => setExpanded(!expanded)} style={styles.actionButton}>
          <Ionicons name={expanded ? 'contract-outline' : 'scan-outline'} size={21} color={chrome.text} />
        </Pressable>
      </View>
    </View>
    <View style={[styles.timelineRow, (hideTimelineChrome || curveCustomOpen) && styles.hiddenSheetContent]}>
      <View style={styles.timelineViewport} onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}>
        <Pressable accessibilityRole="button" accessibilityLabel={muted ? 'Unmute original audio' : 'Mute original audio'}
          hitSlop={hitSlop} onPress={onMute} style={[styles.muteButton, { left: Math.max(4, timelinePad - 62) }]}>
          <Ionicons name={muted ? 'volume-mute-outline' : 'volume-high-outline'} color={muted ? chrome.text : chrome.panelMuted} size={20} />
        </Pressable>
        <GestureDetector gesture={timelineGesture}>
          <ScrollView ref={scrollRef} horizontal showsHorizontalScrollIndicator={false} scrollEventThrottle={16} scrollEnabled={!trimDragging && !pinching && !reorderDrag}
            onScrollBeginDrag={() => { isDragging.current = true; }}
            onScrollEndDrag={(event) => { if (Math.abs(event.nativeEvent.velocity?.x ?? 0) < 0.01) isDragging.current = false; }}
            onMomentumScrollBegin={() => { isDragging.current = true; }}
            onMomentumScrollEnd={() => { isDragging.current = false; }}
            onScroll={(event) => {
              const x = Math.max(0, event.nativeEvent.contentOffset.x);
              const userDriven = isDragging.current || Date.now() - programmaticScrollAt.current > 100;
              scrollXRef.current = x;
              setScrollX(x);
              if (userDriven && !isTrimmingRef.current && !pinching) {
                onSeekRef.current(timeAtOffset(x, ppsRef.current, totalRef.current));
              }
            }}>
            <View style={{ width: Math.max(timelineWidth, 80) + trackWidth, paddingLeft: timelinePad }}>
              <GestureDetector gesture={rulerGesture}>
                <View style={[styles.ruler, { width: timelineWidth }]}>
                  {rulerMinorTicks.map((time) => <View key={`minor-${time}`} pointerEvents="none" style={[styles.minorTick, { left: time * pixelsPerSecond }]} />)}
                  {rulerLabels.map((time) => (
                    <Text key={`label-${time}`} numberOfLines={1} pointerEvents="none" style={[styles.tickText, { left: time * pixelsPerSecond - 20 }]}>{clockLabel(time)}</Text>
                  ))}
                  {rulerLabels.map((time) => <View key={`major-${time}`} pointerEvents="none" style={[styles.tickMark, { left: time * pixelsPerSecond - 0.5 }]} />)}
                </View>
              </GestureDetector>
              <View style={[styles.videoTrack, { width: timelineWidth }]}>
                {clips.map((clip, clipIndex) => (
                  <ReorderableClip key={clip.id} index={clipIndex} total={clips.length} width={clipWidths[clipIndex]}
                    images={frames[clip.id] ?? []} selected={clipIndex === currentClip} duration={clipOutputDuration(clip, speed)}
                    dragging={reorderDrag?.from === clipIndex} shift={reorderDrag?.from === clipIndex ? reorderDrag.dx : 0}
                    dropTarget={Boolean(reorderDrag && reorderDrag.from !== clipIndex && reorderDrag.to === clipIndex)}
                    onSelect={() => onSelectClip(clipIndex)}
                    onStart={() => startClipReorder(clipIndex)}
                    onMove={(dx) => moveClipReorder(clipIndex, dx)}
                    onDrop={(dx, success) => dropClipReorder(clipIndex, dx, success)} />
                ))}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={music ? `Edit sound ${music.title}` : 'Add sound'} onPress={onAudio}
                style={[styles.audio, { width: Math.max(80, Math.min(total, music?.duration ?? total) * pixelsPerSecond) }]}>
                <View pointerEvents="none" style={styles.audioHandle}>
                  <Ionicons name="chevron-back" size={11} color={chrome.onLight} />
                </View>
                <Ionicons name="musical-note" size={14} color={chrome.audioLaneText} />
                <Text numberOfLines={1} style={styles.audioText}>{music?.title ?? names[1]}</Text>
                {showBeats ? Array.from({ length: Math.min(240, Math.floor(Math.min(total, music?.duration ?? total) / 0.5)) }, (_, index) => (
                  <View key={`beat-${index}`} pointerEvents="none" style={[styles.beatTick, { left: (index + 1) * 0.5 * pixelsPerSecond }]} />
                )) : null}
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
                    <Ionicons name="reorder-two" size={14} color={chrome.audioLaneText} />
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
                <GestureDetector gesture={videoLayerGesture(item.id, 'move')}><View accessibilityLabel="Move video overlay" style={styles.voiceMove}><Ionicons name="reorder-two" size={14} color={chrome.audioLaneText} /></View></GestureDetector>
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
                    }]}><Ionicons name="musical-note" size={12} color={chrome.audioLaneText} /></Pressable>;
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
        <Pressable accessibilityRole="button" accessibilityLabel="Add clips" hitSlop={hitSlop} onPress={onAdd} style={styles.add}>
          <Ionicons name="add" size={26} color={chrome.onLight} />
        </Pressable>
        <View pointerEvents="none" style={styles.playhead} />
        {activeClip?.type === 'video' ? <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          <View accessibilityRole="adjustable" accessibilityLabel="Trim clip start" accessibilityHint="Drag left or right to shorten or lengthen the start of the clip" {...leftTrimPan.panHandlers}
            style={[styles.trimTouch, styles.trimTouchLeft, { left: clipLeftX - TRIM_TOUCH_W, top: 29 }]}>
            <View style={styles.trimHandle}><Ionicons name="chevron-back" size={11} color={chrome.onLight} /></View>
          </View>
          <View accessibilityRole="adjustable" accessibilityLabel="Trim clip end" accessibilityHint="Drag left or right to shorten or lengthen the end of the clip" {...rightTrimPan.panHandlers}
            style={[styles.trimTouch, styles.trimTouchRight, { left: clipRightX, top: 29 }]}>
            <View style={styles.trimHandle}><Ionicons name="chevron-forward" size={11} color={chrome.onLight} /></View>
          </View>
        </View> : null}
      </View>
    </View>
    {active && voiceClipId && activeClip?.id === voiceClipId ? <VoiceEffectsSheet key={voiceClipId} clip={activeClip}
      onSave={(filter) => useEditorStore.getState().setActiveClipVoiceFilter(voiceClipId, filter)}
      onClose={() => setVoiceClipId(null)} onRecord={(sourceSeconds) => { setVoiceClipId(null); onSeek(timelineAtSource(clips, currentClip, sourceSeconds, speed)); onTool('voiceover'); }} /> : null}
    {renderMagic?.(frames[clips[currentClip]?.id]?.[0])}
    {captionSheet ? <View style={[styles.captionSheetOverlay, { height: sheetHeight, bottom: keyboardPad }]}>{captionSheet}</View> : null}
    {editNotice && editMode ? <Text accessibilityLiveRegion="polite" style={styles.editNotice}>{editNotice}</Text> : null}
    {motionBlurSession && activeClip?.id === motionBlurSession.clipId ? <MotionBlurSheet session={motionBlurSession} /> : speedClipId && activeClip?.id === speedClipId ? (curveSession?.clipId === speedClipId ? <CurveSpeedSheet clip={activeClip} session={curveSession} value={activeClip.editSpeed ?? 1} baseRate={speed * (activeClip.initialSpeed ?? 1) * (activeClip.editSpeed ?? 1)} onChangeSpeed={(value) => onChangeSpeed(speedClipId, value)} onCustomChange={setCurveCustomOpen} onDone={() => { finishCurveSession(true); setCurveCustomOpen(false); setSpeedClipId(null); onTrimInteraction(false); }} /> : <SpeedSheet value={activeClip.editSpeed ?? 1} onChange={(value) => onChangeSpeed(speedClipId, value)} onDone={() => { setSpeedClipId(null); onTrimInteraction(false); }} />) : captionSheet ? null : editMode ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.dock, hideTimelineChrome && styles.hiddenSheetContent]} contentContainerStyle={styles.toolDock}>
      <Pressable accessibilityRole="button" accessibilityLabel={editNames[5]} onPress={() => { setEditNotice(''); setEditMode(false); }} style={[styles.editTool, { width: toolWidth }]}>
        <View style={styles.dockCircle}><Ionicons name="chevron-down" color={chrome.text} size={20} /></View>
      </Pressable>
      {([
        { id: 'split', icon: 'cut-outline', name: editNames[0] },
        { id: 'replace', icon: 'sync-outline', name: editNames[10] },
        { id: 'delete', icon: 'trash-outline', name: editNames[2] },
        { id: 'speed', icon: 'speedometer-outline', name: editNames[1] },
        { id: 'crop', icon: 'crop-outline', name: editNames[11] },
        { id: 'voice', icon: 'stats-chart-outline', name: editNames[3] },
        { id: 'motion', icon: 'walk-outline', name: editNames[4] },
      ] as const).map((item) => {
        const disabled = splitting || (item.id === 'delete' ? clips.length <= 1
          : item.id === 'replace' ? !onReplace
            : item.id === 'crop' ? !onCrop || activeClip?.type !== 'video'
            : item.id === 'motion' ? activeClip?.type !== 'video' || !onOpenMotionBlur
            : item.id === 'speed' || item.id === 'voice' ? activeClip?.type !== 'video'
            : false);
        return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.name} accessibilityState={{ disabled }} disabled={disabled}
          onPress={() => {
            if (splitPending.current) return;
            if (item.id === 'replace') { setEditNotice(''); onReplace?.(); return; }
            if (item.id === 'crop') { setEditNotice(''); onCrop?.(); return; }
            if (item.id === 'delete') {
              if (activeClip && onDelete(activeClip.id)) setEditNotice('');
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
          {item.id === 'split'
            ? <SplitDockIcon color={disabled ? chrome.subtle : chrome.text} />
            : <Ionicons name={item.icon} color={disabled ? chrome.subtle : chrome.text} size={23} />}
          <Text numberOfLines={2} style={[styles.toolText, disabled && styles.editToolLabelDisabled]}>{item.name}</Text>
        </Pressable>;
      })}
    </ScrollView> : <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.dock, hideTimelineChrome && styles.hiddenSheetContent]} contentContainerStyle={styles.toolDock}>
      <Pressable accessibilityRole="button" accessibilityLabel={editNames[15]} onPress={() => { setEditNotice(''); setEditMode(true); }} style={[styles.editTool, { width: toolWidth }]}>
        <View style={styles.dockCircle}><Ionicons name="chevron-down" color={chrome.text} size={20} /></View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={names[8]} hitSlop={hitSlop} onPress={() => onTool('adjust')} style={[styles.editTool, { width: toolWidth }]}>
        <Ionicons name="options-outline" color={chrome.text} size={23} />
        <Text numberOfLines={2} style={styles.toolText}>{names[8]}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={editNames[12]} hitSlop={hitSlop} onPress={onAudio} style={[styles.editTool, { width: toolWidth }]}>
        <Ionicons name="sync-outline" color={chrome.text} size={23} />
        <Text numberOfLines={2} style={styles.toolText}>{editNames[12]}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={editNames[13]} accessibilityState={{ selected: showBeats }} hitSlop={hitSlop}
        onPress={() => setShowBeats((value) => !value)} style={[styles.editTool, { width: toolWidth }]}>
        <Ionicons name="flag-outline" color={showBeats ? chrome.actionBlue : chrome.text} size={23} />
        <Text numberOfLines={2} style={[styles.toolText, showBeats && styles.toolTextActive]}>{editNames[13]}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={editNames[14]} disabled={!onVolume} accessibilityState={{ disabled: !onVolume }}
        hitSlop={hitSlop} onPress={onVolume} style={[styles.editTool, { width: toolWidth }]}>
        <Ionicons name="volume-high-outline" color={onVolume ? chrome.text : chrome.subtle} size={23} />
        <Text numberOfLines={2} style={[styles.toolText, !onVolume && styles.editToolLabelDisabled]}>{editNames[14]}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={editNames[2]} disabled={clips.length <= 1} accessibilityState={{ disabled: clips.length <= 1 }}
        hitSlop={hitSlop} onPress={() => { if (activeClip && onDelete(activeClip.id)) setEditNotice(''); }} style={[styles.editTool, { width: toolWidth }]}>
        <Ionicons name="trash-outline" color={clips.length <= 1 ? chrome.subtle : chrome.text} size={23} />
        <Text numberOfLines={2} style={[styles.toolText, clips.length <= 1 && styles.editToolLabelDisabled]}>{editNames[2]}</Text>
      </Pressable>
      {tools.filter((item) => item.id !== 'edit' && item.id !== 'sound' && item.id !== 'adjust' && (item.id !== 'overlay' || canAddVideoOverlay)).map((item) => {
        const index = tools.indexOf(item);
        return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={names[index]} accessibilityState={{ selected: item.id === 'magic' && Boolean(renderMagic) }}
          hitSlop={hitSlop} onPress={() => { setEditMode(false); onTool(item.id); }} style={[styles.editTool, { width: toolWidth }]}>
          <Ionicons name={item.icon} color={chrome.text} size={23} />
          <Text numberOfLines={2} style={styles.toolText}>{names[index]}</Text>
        </Pressable>;
      })}
    </ScrollView>}
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: chrome.canvas },
  header: { height: 48, paddingHorizontal: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  speedTopGap: { height: 24 },
  compactBar: { height: 42 },
  headerBackTouch: { width: 48, height: 48, alignItems: 'flex-start', justifyContent: 'center' },
  headerBackCircle: { width: 34, height: 34, borderRadius: 17, backgroundColor: chrome.panel, alignItems: 'center', justifyContent: 'center' },
  headerNext: { minWidth: 76, height: 36, paddingHorizontal: 16, borderRadius: 18, backgroundColor: chrome.actionBlue, alignItems: 'center', justifyContent: 'center' },
  compactNext: { height: 32 },
  headerNextText: { color: chrome.text, fontSize: 15, fontFamily: fonts2026.sansSemiBold, fontWeight: '700' },
  preview: { alignSelf: 'center', borderRadius: 1, borderWidth: 1, borderColor: chrome.text, overflow: 'hidden', backgroundColor: chrome.surface },
  speedPreview: { borderRadius: 0, borderWidth: 1, borderColor: chrome.text },
  adjustPreview: { alignSelf: 'stretch', borderRadius: 0 },
  hiddenSheetContent: { display: 'none' },
  captionSheetOverlay: { position: 'absolute', left: 0, right: 0, zIndex: 50, elevation: 50 },
  transport: { height: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 },
  captionTransport: { height: 40 },
  time: { color: chrome.panelMuted, fontSize: 11, fontVariant: ['tabular-nums'], flex: 1 },
  play: { position: 'absolute', left: '50%', marginLeft: -22, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  transportActions: { flexDirection: 'row', alignItems: 'center', gap: 0 },
  actionButton: { width: 36, height: 48, alignItems: 'center', justifyContent: 'center' },
  diamondWrap: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  diamondSparkle: { position: 'absolute', left: -2, top: -2 },
  timelineRow: { flex: 1, minHeight: 0, overflow: 'hidden' },
  timelineViewport: { flex: 1, overflow: 'hidden' },
  muteButton: { position: 'absolute', top: 34, width: 44, height: 48, alignItems: 'center', justifyContent: 'center', zIndex: 18, elevation: 18 },
  ruler: { height: 29 },
  tickText: { position: 'absolute', top: 0, width: 40, color: chrome.panelMuted, fontSize: 10, textAlign: 'center', fontVariant: ['tabular-nums'] },
  tickMark: { position: 'absolute', top: 15, width: 1, height: 8, backgroundColor: chrome.panelMuted },
  minorTick: { position: 'absolute', top: 19, width: 1, height: 4, backgroundColor: chrome.panelHandle },
  videoTrack: { flexDirection: 'row', height: 58, alignItems: 'center' },
  selectedClip: { ...StyleSheet.absoluteFillObject, borderWidth: 2, borderColor: chrome.text, borderRadius: 6 },
  clipDuration: { position: 'absolute', left: 6, top: 4, color: chrome.text, fontSize: 10, fontWeight: '700', backgroundColor: chrome.tool, paddingHorizontal: 4, paddingVertical: 1, borderRadius: 3, overflow: 'hidden', fontVariant: ['tabular-nums'] },
  filmstrip: { height: 52, flexDirection: 'row', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: chrome.surfaceRaised, borderRadius: 5 },
  clipDragging: { zIndex: 8, elevation: 8, opacity: 0.94, borderRadius: 7 },
  clipDropTarget: { borderWidth: 2, borderColor: chrome.actionBlue },
  add: { position: 'absolute', right: 12, top: 40, width: 36, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: chrome.text, zIndex: 20, elevation: 20 },
  audio: { height: 34, flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6, paddingHorizontal: 0, paddingRight: 8, borderRadius: 8, backgroundColor: chrome.audioLane, overflow: 'hidden' },
  audioHandle: { width: 14, height: 28, borderRadius: 7, backgroundColor: chrome.text, alignItems: 'center', justifyContent: 'center', marginRight: 2 },
  audioText: { color: chrome.audioLaneText, flex: 1, fontSize: 12, fontWeight: '600' },
  beatTick: { position: 'absolute', top: 6, bottom: 6, width: 1.5, backgroundColor: chrome.audioLaneText, opacity: 0.45 },
  voiceMove: { width: 14, justifyContent: 'center' },
  voiceEdge: { width: 8, borderRadius: 4, backgroundColor: chrome.text, alignSelf: 'stretch', marginVertical: 3 },
  extraAudio: { height: 22, marginTop: 4, borderRadius: 5, backgroundColor: chrome.audioLane, paddingHorizontal: 3, justifyContent: 'center', overflow: 'hidden' },
  effectLane: { height: 26 },
  sfxSelected: { borderColor: chrome.text, borderWidth: 2 },
  effectCue: { position: 'absolute', alignItems: 'center' },
  captionLane: { height: 26, marginTop: 6 },
  captionClip: { position: 'absolute', top: 0, height: 26, borderRadius: 6, backgroundColor: '#7C3AED', paddingHorizontal: 6, justifyContent: 'center', overflow: 'hidden' },
  captionClipSelected: { backgroundColor: '#A78BFA' },
  captionClipText: { color: chrome.text, fontSize: 11, fontWeight: '600' },
  playhead: { position: 'absolute', left: '50%', top: 18, bottom: 0, width: 2, marginLeft: -1, backgroundColor: chrome.text, borderRadius: 1, zIndex: 25, elevation: 25 },
  trimTouch: { position: 'absolute', width: TRIM_TOUCH_W, height: 58, zIndex: 24, elevation: 24, justifyContent: 'center' },
  trimTouchLeft: { alignItems: 'flex-end' },
  trimTouchRight: { alignItems: 'flex-start' },
  trimHandle: { width: TRIM_HANDLE_W, height: 46, borderRadius: 8, backgroundColor: chrome.text, alignItems: 'center', justifyContent: 'center' },
  dock: { flexGrow: 0, maxHeight: 80, backgroundColor: chrome.canvas },
  toolDock: { alignItems: 'center', paddingHorizontal: 10 },
  editTool: { minHeight: TOUCH_TARGET, height: 64, justifyContent: 'center', alignItems: 'center', gap: 4, paddingHorizontal: 0 },
  dockCircle: { width: 32, height: 32, borderRadius: 16, backgroundColor: chrome.panel, alignItems: 'center', justifyContent: 'center' },
  splitIcon: { width: 24, height: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  splitBar: { width: 7, height: 20, borderRadius: 2.5 },
  editToolLabelDisabled: { color: chrome.subtle },
  editNotice: { color: chrome.panelMuted, fontSize: 12, textAlign: 'center', paddingHorizontal: 12 },
  toolText: { color: chrome.text, fontSize: 10, lineHeight: 12, textAlign: 'center' },
  toolTextActive: { color: chrome.actionBlue },
});
