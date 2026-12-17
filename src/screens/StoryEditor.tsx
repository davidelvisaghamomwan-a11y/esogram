/**
 * Esogram STORY — EDITOR Page (new design, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ <   Aa  sticker  music  ⤓  Next  │  black background, Next blue
 *   ├──────────────────────────────────┤
 *   │   ┌──────────────────────────┐   │
 *   │   │ ┌┐ ┌┐ ┌┐                 │   │
 *   │   │ │+│ │+│ │+│   (layers)   │   │  USER'S PHOTO OR VIDEO PREVIEW
 *   │   │        Your Story Here   │   │  (empty placeholder only with no media)
 *   │   │        Here              │   │
 *   │   └──────────────────────────┘   │
 *   │  Text  Sticker  Music  Filter Draw│ bottom tools row
 *   │ [ + Your Story ] [ ☆ Close Friends ]│ blue / gray + green star
 *   └──────────────────────────────────┘
 *
 * Tools:
 *  - Aa / Text: type text, choose colour, font, size; drag to move, pinch to
 *    resize, × to delete.
 *  - Sticker: open the sticker tray; tap to add; drag / pinch / delete.
 *  - Music: open Add Music (real catalogue); chosen song shows as a sticker.
 *  - Filter: swipe left / right on the preview or tap the chips.
 *  - Draw: freehand pen with colour + size, Undo, Eraser.
 *  - Download: save the edited story to the phone gallery.
 *  - Your Story / Close Friends: publish via addStory for everyone or close
 *    friends only (green star badge comes from the story audience).
 *
 * story = { mediaUri, texts: [], stickers: [], music: null, filter: null,
 *           audience: 'everyone' | 'close_friends' }
 */
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import * as MediaLibrary from 'expo-media-library';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Image,
} from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { prefetchTrendingAudiusTracks } from '@/lib/audius';
import { StoryMusicPicker } from '@/components/story/StoryMusic';
import { STORY_DURATION } from '@/lib/storyTheme';
import type { StoryDrawing, StorySticker, StoryTextLayer } from '@/lib/storyData';
import { useNotificationStore } from '@/store/notificationStore';
import {
  clearStoryTextDraft,
  peekStoryTextDraft,
  setStoryTextDraft,
  type StoryTextAnimation,
  type StoryTextFont,
} from '../navigation/storyTextDraft';
import {
  clearStoryStickerDraft,
  peekStoryStickerDraft,
  type StoryStickerType,
} from '../navigation/storyStickerDraft';
import {
  clearStoryFilterDraft,
  peekStoryFilterDraft,
} from '../navigation/storyFilterDraft';
import {
  clearStoryDrawDraft,
  peekStoryDrawDraft,
  setStoryDrawDraft,
} from '../navigation/storyDrawDraft';
import { setStoryYourStoryDraft } from '../navigation/storyYourStoryDraft';
import { useStoryStore, type NewStoryInput } from '@/store/storyStore';
import { fonts2026 } from '../theme/fonts2026';

const BLACK = '#000000';
const WHITE = '#FFFFFF';
const MUTED = '#8E8E8E';
const BLUE = '#3B6EF6';
const GREEN = '#2ECC71';
const GRAY_BOX = '#5A5A5A';
const GRAY_DASH = '#8A8A8A';

const MAX_SECONDS = 60;
const HOLDS_MS = 5000;

const TEXT_COLORS = ['#FFFFFF', '#111111', '#FFE24A', '#FF4D4D', '#4DA3FF', '#3DDC84', '#C77DFF'];
const TEXT_FONTS: StoryTextLayer['font'][] = ['system', 'serif', 'mono', 'italic', 'strong', 'light'];
const FILTERS = [
  { name: 'Normal', id: 'normal', tint: 'transparent', maxOpacity: 0 },
  { name: 'Clarendon', id: 'clarendon', tint: '#2196F3', maxOpacity: 0.38 },
  { name: 'Juno', id: 'juno', tint: '#F97316', maxOpacity: 0.45 },
  { name: 'Lark', id: 'lark', tint: '#A7F3D0', maxOpacity: 0.42 },
  { name: 'Moon', id: 'moon', tint: '#000000', maxOpacity: 0.55 },
  { name: 'Valencia', id: 'valencia', tint: '#F9A8D4', maxOpacity: 0.42 },
] as const;

function filterOverlay(hex: string, alpha: number): string {
  if (hex === 'transparent') return 'transparent';
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

type StickerItem = {
  id: string;
  stickerType: StoryStickerType;
  emoji: string;
  label: string;
  x: number;
  y: number;
  scale: number;
  userId?: string;
  style?: 'blue' | 'white' | 'black' | 'purple' | 'rainbow' | 'pink' | 'orange' | 'red' | 'teal' | 'darkblue' | 'digital_navy' | 'analog_white' | 'minimal_black' | 'sunny' | 'cloudy' | 'rainy';
  question?: string;
  option1?: string;
  option2?: string;
  votes1?: number;
  votes2?: number;
  options?: string[];
  correctIndex?: number;
  songId?: string;
  title?: string;
  artist?: string;
  audioUri?: string;
  duration?: number;
  showLyrics?: boolean;
  lyricsStyle?: 'show' | 'hide' | 'album';
  giphyId?: string;
  giphyUrl?: string;
  gifType?: 'sticker' | 'gif';
  eventName?: string;
  eventDate?: string;
  eventTime?: string;
  remind?: boolean;
  url?: string;
  text?: string;
  showPreview?: boolean;
  time?: string;
  display?: string;
  date?: string;
  city?: string;
  temp?: number;
  condition?: 'sunny' | 'cloudy' | 'rainy';
};
type LocalText = {
  id: string;
  text: string;
  x: number;
  y: number;
  color: string;
  bgColor: string | null;
  font: StoryTextFont;
  size: number;
  align: 'left' | 'center' | 'right';
  animation: StoryTextAnimation;
  rotation: number;
};
type LocalStroke = {
  id: string;
  pen?: 'marker' | 'neon';
  color: string;
  width: number;
  points: { x: number; y: number }[];
};
type MusicData = { id: string; title: string; artist: string; startTime: number; duration: number } | null;

function flash(message: string) {
  useNotificationStore.getState().flash(message);
}

function uid(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

let zSeed = 1;
const nextZ = () => ++zSeed;

/* ------------------------------------------------------------------ */
/* Draggable + pinch-resizable layer (text or sticker)                 */
/* ------------------------------------------------------------------ */
function LayerBox({
  x,
  y,
  canvasW,
  canvasH,
  selected,
  rotation = 0,
  onSelect,
  onMove,
  onPinch,
  onRotate,
  onRelease,
  onTap,
  onDelete,
  children,
}: {
  x: number;
  y: number;
  canvasW: number;
  canvasH: number;
  selected: boolean;
  rotation?: number;
  onSelect: () => void;
  onMove: (x: number, y: number) => void;
  onPinch: (ratio: number) => void;
  onRotate?: (deltaDeg: number) => void;
  onRelease?: (x: number, y: number) => void;
  onTap?: () => void;
  onDelete: () => void;
  children: React.ReactNode;
}) {
  const latest = useRef({ x, y, canvasW, canvasH, onSelect, onMove, onPinch, onRotate, onRelease, onTap });
  latest.current = { x, y, canvasW, canvasH, onSelect, onMove, onPinch, onRotate, onRelease, onTap };
  const start = useRef({ x: 0, y: 0, dist: 0, angle: 0, moved: false });

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          latest.current.onSelect();
          const touches = event.nativeEvent.touches;
          start.current = { x: latest.current.x, y: latest.current.y, dist: 0, angle: 0, moved: false };
          if (touches.length >= 2) {
            const dx = touches[0].pageX - touches[1].pageX;
            const dy = touches[0].pageY - touches[1].pageY;
            start.current.dist = Math.hypot(dx, dy) || 1;
            start.current.angle = Math.atan2(dy, dx);
          }
        },
        onPanResponderMove: (event, gesture) => {
          const cur = latest.current;
          const touches = event.nativeEvent.touches;
          if (Math.abs(gesture.dx) > 4 || Math.abs(gesture.dy) > 4) start.current.moved = true;
          if (touches.length >= 2) {
            const dx = touches[0].pageX - touches[1].pageX;
            const dy = touches[0].pageY - touches[1].pageY;
            const dist = Math.hypot(dx, dy) || 1;
            if (start.current.dist > 0) cur.onPinch(dist / start.current.dist);
            if (cur.onRotate && start.current.dist > 0) {
              const angle = Math.atan2(dy, dx);
              let delta = ((angle - start.current.angle) * 180) / Math.PI;
              if (delta > 180) delta -= 360;
              if (delta < -180) delta += 360;
              cur.onRotate(delta);
            }
            return;
          }
          const nx = Math.max(0.06, Math.min(0.94, start.current.x + gesture.dx / Math.max(1, cur.canvasW)));
          const ny = Math.max(0.06, Math.min(0.94, start.current.y + gesture.dy / Math.max(1, cur.canvasH)));
          cur.onMove(nx, ny);
        },
        onPanResponderRelease: (_event, gesture) => {
          const cur = latest.current;
          if (!start.current.moved && cur.onTap) {
            cur.onTap();
            return;
          }
          if (cur.onRelease) {
            const ny = start.current.y + gesture.dy / Math.max(1, cur.canvasH);
            cur.onRelease(cur.x, ny);
          }
        },
      }),
    [],
  );

  return (
    <View
      {...responder.panHandlers}
      style={[
        styles.layerBox,
        { left: x * canvasW, top: y * canvasH, transform: [{ rotate: `${rotation}deg` }] },
        selected ? styles.layerBoxSelected : null,
      ]}>
      {children}
      {selected ? (
        <Pressable
          style={styles.layerDelete}
          onPress={onDelete}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Delete layer">
          <Ionicons name="close" size={13} color={WHITE} />
        </Pressable>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */
export default function StoryEditor() {
  const insets = useSafeAreaInsets();
  useFocusEffect(useCallback(() => { prefetchTrendingAudiusTracks(); }, []));
  const params = useLocalSearchParams<{
    uri?: string;
    kind?: string;
    duration?: string;
    audience?: string;
  }>();

  const mediaUri = typeof params.uri === 'string' ? params.uri : null;
  const kind: 'photo' | 'video' | 'boomerang' =
    params.kind === 'video' || params.kind === 'boomerang' ? params.kind : 'photo';
  const durationMs = Math.max(
    1000,
    Math.min(
      MAX_SECONDS * 1000,
      Number(params.duration) || (kind === 'photo' ? STORY_DURATION.photo : STORY_DURATION.videoFallback),
    ),
  );
  const initialAudience: 'everyone' | 'close_friends' =
    params.audience === 'close_friends' ? 'close_friends' : 'everyone';

  // story = { mediaUri, texts, stickers, music, filter, audience }
  const [texts, setTexts] = useState<LocalText[]>([]);
  const [stickers, setStickers] = useState<StickerItem[]>([]);
  const [music, setMusic] = useState<MusicData>(null);
  const [filterIndex, setFilterIndex] = useState(0);
  const [filterIntensity, setFilterIntensity] = useState(0);
  const [audience, setAudience] = useState<'everyone' | 'close_friends'>(initialAudience);
  const [strokes, setStrokes] = useState<LocalStroke[]>([]);
  const [selectedLayer, setSelectedLayer] = useState<string | null>(null);
  const [canvasSize, setCanvasSize] = useState({ w: 1, h: 1 });
  const canvasRef = useRef<View>(null);


  const [busy, setBusy] = useState(false);

  const [musicModal, setMusicModal] = useState(false);
  const filter = FILTERS[filterIndex];

  const hasMedia = Boolean(
    mediaUri && (kind === 'photo' || kind === 'video' || kind === 'boomerang'),
  );
  const isVideo = hasMedia && kind !== 'photo';
  const videoPlayer = useVideoPlayer(isVideo && mediaUri ? { uri: mediaUri } : null, (instance) => {
    instance.loop = true;
    instance.muted = Platform.OS === 'web';
  });

  useFocusEffect(
    useCallback(() => {
      if (!isVideo) return;
      try {
        videoPlayer.play();
      } catch {
        // The player may still be loading; expo-video starts it when ready.
      }
      return () => {
        try {
          videoPlayer.pause();
        } catch {
          // The player can already be released while the screen closes.
        }
      };
    }, [isVideo, videoPlayer]),
  );

  /* ---------------- Text ---------------- */
  const openTextTool = () => {
    clearStoryTextDraft();
    router.push('/story/text' as never);
  };

  const openTextEdit = (layer: LocalText) => {
    setStoryTextDraft({
      editingId: layer.id,
      text: layer.text,
      font: layer.font,
      color: layer.color,
      bgColor: layer.bgColor,
      size: layer.size,
      align: layer.align,
      animation: layer.animation,
      x: layer.x,
      y: layer.y,
      rotation: layer.rotation,
    });
    router.push('/story/text' as never);
  };

  // Pick up the text saved by the Story Text tool when coming back.
  useFocusEffect(
    useCallback(() => {
      const draft = peekStoryTextDraft();
      if (!draft) return;
      clearStoryTextDraft();
      const value = draft.text.trim();
      if (!value) return;
      setTexts((prev) => {
        if (draft.editingId && prev.some((item) => item.id === draft.editingId)) {
          return prev.map((item) =>
            item.id === draft.editingId
              ? {
                  ...item,
                  text: value,
                  font: draft.font,
                  color: draft.color,
                  bgColor: draft.bgColor,
                  size: draft.size,
                  align: draft.align,
                  animation: draft.animation,
                  x: draft.x,
                  y: draft.y,
                  rotation: draft.rotation,
                }
              : item,
          );
        }
        const layer: LocalText = {
          id: uid('text'),
          text: value,
          font: draft.font,
          color: draft.color,
          bgColor: draft.bgColor,
          size: draft.size,
          align: draft.align,
          animation: draft.animation,
          x: draft.x,
          y: draft.y,
          rotation: draft.rotation,
        };
        setSelectedLayer(layer.id);
        return [...prev, layer];
      });
    }, []),
  );

  /* ---------------- Stickers ---------------- */
  const openStickerTray = () => {
    router.push('/story/stickers' as never);
  };

  // Pick up stickers placed on the Story Stickers page when coming back.
  useFocusEffect(
    useCallback(() => {
      const draft = peekStoryStickerDraft();
      if (!draft.length) return;
      clearStoryStickerDraft();
      setStickers((prev) => {
        const existing = new Set(prev.map((item) => item.id));
        const next = draft
          .filter((item) => !existing.has(item.id))
          .map((item) => ({
            id: item.id,
            stickerType: item.type,
            emoji: item.emoji,
            label: item.label,
            x: item.x,
            y: item.y,
            scale: item.scale,
            userId: item.userId,
            style: item.style,
            question: item.question,
            option1: item.option1,
            option2: item.option2,
            votes1: item.votes1,
            votes2: item.votes2,
            options: item.options,
            correctIndex: item.correctIndex,
            giphyId: item.giphyId,
            giphyUrl: item.giphyUrl,
            gifType: item.gifType,
            eventName: item.eventName,
            eventDate: item.eventDate,
            eventTime: item.eventTime,
            remind: item.remind,
            url: item.url,
            text: item.text,
            showPreview: item.showPreview,
            time: item.time,
            display: item.display,
            date: item.date,
            city: item.city,
            temp: item.temp,
            condition: item.condition,
          }));
        if (!next.length) return prev;
        setSelectedLayer(next[next.length - 1].id);
        return [...prev, ...next];
      });
    }, []),
  );

  /* ---------------- Music ---------------- */
  const chooseMusic = (track: { id: string; title: string; artist: string; startTime: number; duration: number }) => {
    setMusic(track);
    setMusicModal(false);
    flash(`${track.title} added to your story`);
  };

  /* ---------------- Filter ---------------- */
  const openFilters = () => {
    router.push('/story/filters' as never);
  };

  // Pick up the filter saved by the Story Filters page when coming back.
  useFocusEffect(
    useCallback(() => {
      const draft = peekStoryFilterDraft();
      if (!draft) return;
      clearStoryFilterDraft();
      const index = FILTERS.findIndex((item) => item.id === draft.name);
      if (index < 0) return;
      setFilterIndex(index);
      setFilterIntensity(draft.name === 'normal' ? 0 : Math.max(0, Math.min(100, draft.intensity)));
    }, []),
  );

  /* ---------------- Draw ---------------- */
  const openDraw = () => {
    setSelectedLayer(null);
    setStoryDrawDraft(
      strokes.map((stroke) => ({
        id: stroke.id,
        pen: stroke.pen ?? 'marker',
        color: stroke.color,
        size: stroke.width,
        points: stroke.points,
      })),
    );
    router.push('/story/draw' as never);
  };

  // Pick up the drawing saved by the Story Draw page when coming back.
  useFocusEffect(
    useCallback(() => {
      const draft = peekStoryDrawDraft();
      if (!draft) return;
      clearStoryDrawDraft();
      setStrokes(
        draft.map((stroke) => ({
          id: stroke.id,
          pen: stroke.pen,
          color: stroke.color,
          width: stroke.size,
          points: stroke.points,
        })),
      );
    }, []),
  );

  /* ---------------- Download ---------------- */
  const download = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (Platform.OS !== 'web') {
        const permission = await MediaLibrary.requestPermissionsAsync(true);
        if (!permission.granted) {
          flash('Allow photo access to download');
          return;
        }
      }
      if (!canvasRef.current) return;
      const saved = await captureRef(canvasRef.current, {
        format: 'jpg',
        quality: 0.95,
        result: 'tmpfile',
      });
      if (Platform.OS === 'web') {
        const link = document.createElement('a');
        link.href = saved;
        link.download = 'esogram-story.jpg';
        link.click();
      } else {
        await MediaLibrary.saveToLibraryAsync(saved);
      }
      flash('Saved to your gallery');
    } catch {
      flash('Could not save the story. Try again.');
    } finally {
      setBusy(false);
    }
  };

  /* ---------------- Publish ---------------- */
  const buildStoryInput = (target: 'everyone' | 'close_friends'): NewStoryInput => {
    const publishedStickers: StorySticker[] = stickers.map((item) => {
      const base = { id: item.id, x: item.x, y: item.y, scale: item.scale };
      switch (item.stickerType) {
        case 'location':
          return {
            ...base,
            type: 'location',
            locationId: item.id,
            name: item.label,
            style: item.style === 'white' ? 'minimal' : item.style === 'black' ? 'outline' : 'classic',
          };
        case 'mention':
          return {
            ...base,
            type: 'mention',
            username: item.label.replace(/^@/, ''),
            userId: item.userId,
          };
        case 'hashtag':
          return { ...base, type: 'hashtag', tag: item.label.replace(/^#/, '') };
        case 'poll':
          return {
            ...base,
            type: 'poll',
            question: item.question ?? item.label,
            options: [
              { id: 'a', label: item.option1 ?? 'Yes', votes: item.votes1 ?? 0 },
              { id: 'b', label: item.option2 ?? 'No', votes: item.votes2 ?? 0 },
            ],
          };
        case 'quiz': {
          const labels = item.options && item.options.length ? item.options : ['Option A', 'Option B', 'Option C', 'Option D'];
          return {
            ...base,
            type: 'quiz',
            question: item.question ?? item.label,
            options: labels.map((label, index) => ({ id: `q${index}`, label })),
            correctIndex: item.correctIndex ?? 0,
          };
        }
        case 'question':
          return {
            ...base,
            type: 'question',
            question: item.label,
            color:
              item.style === 'white'
                ? 'white'
                : item.style === 'black'
                  ? 'black'
                  : item.style === 'pink'
                    ? 'gradient'
                    : 'gradient',
          };
        case 'music':
          return { ...base, type: 'music', audioId: item.id, title: item.label, artist: '' };
        case 'countdown': {
          const datePart = item.eventDate ?? '';
          const timePart = item.eventTime ?? '00:00';
          const [y, m, d] = datePart.split('-').map(Number);
          const [hh, mm] = timePart.split(':').map(Number);
          const endsAt =
            y && m && d
              ? new Date(y, m - 1, d, hh || 0, mm || 0).toISOString()
              : new Date(Date.now() + 86_400_000).toISOString();
          return {
            ...base,
            type: 'countdown',
            title: item.eventName ?? item.label,
            endsAt,
            color: item.style === 'white' ? 'white' : item.style === 'black' ? 'black' : item.style === 'pink' ? 'pink' : 'teal',
          };
        }
        case 'link':
          return { ...base, type: 'link', url: item.url ?? item.label, label: item.text ?? item.label };
        case 'time':
          return {
            ...base,
            type: 'time',
            time: item.time ?? '20:00',
            display: item.display ?? item.label,
            date: item.date ?? '',
            style:
              item.style === 'analog_white'
                ? 'analog_white'
                : item.style === 'minimal_black'
                  ? 'minimal_black'
                  : 'digital_navy',
          };
        case 'weather': {
          const style =
            item.style === 'cloudy' ? 'cloudy' : item.style === 'rainy' ? 'rainy' : 'sunny';
          return {
            ...base,
            type: 'weather',
            city: item.city ?? 'Naples',
            temp: typeof item.temp === 'number' ? item.temp : 0,
            condition: item.condition ?? style,
            style,
          };
        }
        default:
          return {
            ...base,
            type: 'gif',
            emoji: item.emoji,
            label: item.label,
            url: item.giphyUrl,
            gifId: item.giphyId,
          };
      }
    });
    if (music) {
      publishedStickers.push({
        id: uid('music-sticker'),
        type: 'music',
        audioId: music.id,
        title: music.title,
        artist: music.artist,
        startTime: music.startTime,
        duration: music.duration,
        x: 0.5,
        y: 0.82,
      });
    }
    const publishedTexts: StoryTextLayer[] = texts.map((item) => ({
      id: item.id,
      text: item.text,
      x: item.x,
      y: item.y,
      color: item.color,
      size: item.size,
      font:
        item.font === 'classic'
          ? 'system'
          : item.font === 'typewriter'
            ? 'mono'
            : item.font,
      background: Boolean(item.bgColor),
      alignment: item.align,
      animated: item.animation !== 'none',
    }));
    const publishedDrawings: StoryDrawing[] = strokes.map((stroke) => ({
      id: stroke.id,
      pen: stroke.pen ?? 'marker',
      color: stroke.color,
      width: stroke.width,
      points: stroke.points,
    }));
    return {
      kind,
      image: kind === 'photo' ? (mediaUri ?? undefined) : undefined,
      video: kind !== 'photo' ? (mediaUri ?? undefined) : undefined,
      durationMs,
      audience: target,
      expiresIn: '24h',
      viewers: [],
      photo: kind === 'photo' ? (mediaUri ?? undefined) : undefined,
      stickers: publishedStickers,
      texts: publishedTexts,
      drawings: publishedDrawings,
      filter: filter.id === 'normal' ? 'original' : filter.id,
      filterIntensity: filter.id === 'normal' ? 0 : filterIntensity / 100,
      music: music ?? undefined,
    };
  };

  // Your Story and Next open the new Your Story page; that page shares.
  const openYourStory = () => {
    if (busy) return;
    if (!mediaUri) {
      flash('Add a photo or a video first');
      return;
    }
    setSelectedLayer(null);
    setStoryYourStoryDraft(
      buildStoryInput('everyone') as NewStoryInput & { audience: 'everyone'; expiresIn: '24h' },
    );
    router.push({
      pathname: '/story/your-story',
      params: kind === 'photo' ? { photoUri: mediaUri } : {},
    } as never);
  };

  const publishCloseFriends = async () => {
    if (busy) return;
    if (!mediaUri) {
      flash('Add a photo or a video first');
      return;
    }
    setBusy(true);
    setAudience('close_friends');
    try {
      const result = await useStoryStore.getState().addStory(buildStoryInput('close_friends'));
      if (result.status === 'failed') {
        setBusy(false);
        flash(result.message);
        return;
      }
      setBusy(false);
      router.replace('/home' as never);
      setTimeout(
        () =>
          flash(
            result.status === 'review'
              ? 'Your story is under review'
              : 'Shared to Close Friends',
          ),
        300,
      );
    } catch (problem) {
      setBusy(false);
      flash(problem instanceof Error ? problem.message : 'Could not share your story. Try again.');
    }
  };

  const fontFamilyFor = (font: StoryTextFont) => {
    if (font === 'modern') return fonts2026.sansMedium;
    if (font === 'neon') return fonts2026.sansBold;
    if (font === 'typewriter') return fonts2026.mono;
    if (font === 'strong') return fonts2026.sansHeadline;
    return fonts2026.sansBold;
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom + 8 }]}>
      {/* Top bar: Back, Aa, Sticker, Music, Download, Next */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.topIcon}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/story/camera' as never))}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={30} color={WHITE} />
        </Pressable>
        <View style={styles.topRight}>
          <Pressable style={styles.topIcon} onPress={openTextTool} accessibilityRole="button" accessibilityLabel="Add text">
            <Text style={styles.aaText}>Aa</Text>
          </Pressable>
          <Pressable
            style={styles.topIcon}
            onPress={openStickerTray}
            accessibilityRole="button"
            accessibilityLabel="Open sticker tray">
            <Ionicons name="happy-outline" size={27} color={WHITE} />
          </Pressable>
          <Pressable
            style={styles.topIcon}
            onPress={() => setMusicModal(true)}
            accessibilityRole="button"
            accessibilityLabel="Add music">
            <Ionicons name="musical-notes-outline" size={26} color={WHITE} />
          </Pressable>
          <Pressable style={styles.topIcon} onPress={() => void download()} accessibilityRole="button" accessibilityLabel="Download story">
            <Ionicons name="download-outline" size={26} color={WHITE} />
          </Pressable>
          <Pressable
            style={[styles.nextBtn, busy ? styles.busy : null]}
            onPress={openYourStory}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Next, share story">
            <Text style={styles.nextText}>Next</Text>
          </Pressable>
        </View>
      </View>

      {/* Big gray story preview box ONLY (tap controls + layers inside) */}
      <View style={styles.previewArea}>
        <View
          ref={canvasRef}
          collapsable={false}
          style={[styles.previewBox, hasMedia ? styles.previewBoxMedia : null]}
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            setCanvasSize({ w: width, h: height });
          }}
>
          {/* The user's selected photo or video fills the story preview */}
          {hasMedia && kind === 'photo' && mediaUri ? (
            <Image
              source={{ uri: mediaUri }}
              style={styles.storyMedia}
              resizeMode="cover"
              accessibilityLabel="Story photo preview"
            />
          ) : null}
          {isVideo && mediaUri ? (
            <VideoView
              player={videoPlayer}
              style={styles.storyMedia}
              nativeControls={false}
              surfaceType="textureView"
              contentFit="cover"
              pointerEvents="none"
            />
          ) : null}

          {/* Dashed top placeholders like the sketch (empty design only) */}
          {!hasMedia && stickers.length === 0 ? (
            <View style={styles.placeholderRow} pointerEvents="none">
              <View style={[styles.placeholderSquare, styles.placeholderBig]}>
                <Text style={styles.placeholderPlus}>+</Text>
              </View>
              <View style={styles.placeholderSquare}>
                <Text style={styles.placeholderPlus}>+</Text>
              </View>
              <View style={styles.placeholderSquare}>
                <Text style={styles.placeholderPlus}>+</Text>
              </View>
            </View>
          ) : null}

          {/* Center placeholder text (empty design only) */}
          {!hasMedia && texts.length === 0 && stickers.length === 0 && strokes.length === 0 ? (
            <View style={styles.centerPlaceholder} pointerEvents="none">
              <Ionicons name="image-outline" size={46} color={GRAY_DASH} />
              <Text style={styles.centerText}>Your Story</Text>
              <Text style={styles.centerText}>Here</Text>
            </View>
          ) : null}

          {/* Filter tint over the gray preview */}
          {filter.tint !== 'transparent' && filterIntensity > 0 ? (
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: filterOverlay(filter.tint, (filter.maxOpacity * filterIntensity) / 100) },
              ]}
              pointerEvents="none"
            />
          ) : null}

          {/* Drawings */}
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            {strokes.map((stroke) => (
              <View key={stroke.id}>
                {stroke.points.map((p, index) => (
                  <View
                    key={index}
                    style={{
                      position: 'absolute',
                      left: p.x * canvasSize.w - stroke.width / 2,
                      top: p.y * canvasSize.h - stroke.width / 2,
                      width: stroke.width,
                      height: stroke.width,
                      borderRadius: stroke.width / 2,
                      backgroundColor: stroke.color,
                      ...(stroke.pen === 'neon'
                        ? {
                            shadowColor: stroke.color,
                            shadowOpacity: 1,
                            shadowRadius: 8,
                            shadowOffset: { width: 0, height: 0 },
                            elevation: 6,
                          }
                        : null),
                    }}
                  />
                ))}
              </View>
            ))}
          </View>

          {/* Text layers */}
          {texts.map((layer) => (
            <LayerBox
              key={layer.id}
              x={layer.x}
              y={layer.y}
              rotation={layer.rotation}
              canvasW={canvasSize.w}
              canvasH={canvasSize.h}
              selected={selectedLayer === layer.id}
              onSelect={() => setSelectedLayer(layer.id)}
              onTap={() => openTextEdit(layer)}
              onMove={(x, y) => setTexts((prev) => prev.map((item) => (item.id === layer.id ? { ...item, x, y } : item)))}
              onPinch={(ratio) =>
                setTexts((prev) =>
                  prev.map((item) =>
                    item.id === layer.id
                      ? { ...item, size: Math.max(14, Math.min(72, Math.round(item.size * ratio))) }
                      : item,
                  ),
                )
              }
              onRotate={(delta) =>
                setTexts((prev) =>
                  prev.map((item) =>
                    item.id === layer.id ? { ...item, rotation: Math.round(item.rotation + delta) } : item,
                  ),
                )
              }
              onRelease={(_x, y) => {
                if (y > 0.84) {
                  setTexts((prev) => prev.filter((item) => item.id !== layer.id));
                  setSelectedLayer(null);
                }
              }}
              onDelete={() => {
                setTexts((prev) => prev.filter((item) => item.id !== layer.id));
                setSelectedLayer(null);
              }}>
              <Text
                style={{
                  color: layer.color,
                  backgroundColor: layer.bgColor ?? 'transparent',
                  fontSize: layer.size,
                  fontFamily: fontFamilyFor(layer.font),
                  textAlign: layer.align,
                  paddingHorizontal: layer.bgColor ? 6 : 0,
                  borderRadius: 4,
                  ...(layer.font === 'neon'
                    ? { textShadowColor: layer.color, textShadowRadius: 12, textShadowOffset: { width: 0, height: 0 } }
                    : null),
                }}>
                {layer.text}
              </Text>
            </LayerBox>
          ))}

          {/* Sticker layers */}
          {stickers.map((item) => (
            <LayerBox
              key={item.id}
              x={item.x}
              y={item.y}
              canvasW={canvasSize.w}
              canvasH={canvasSize.h}
              selected={selectedLayer === item.id}
              onSelect={() => setSelectedLayer(item.id)}
              onTap={
                item.stickerType === 'location'
                  ? () =>
                      setStickers((prev) =>
                        prev.map((s) =>
                          s.id === item.id
                            ? {
                                ...s,
                                style: s.style === 'white' ? 'black' : s.style === 'black' ? 'blue' : 'white',
                              }
                            : s,
                        ),
                      )
                  : item.stickerType === 'mention'
                    ? () =>
                        setStickers((prev) =>
                          prev.map((s) =>
                            s.id === item.id
                              ? {
                                  ...s,
                                  style:
                                    s.style === 'white'
                                      ? 'black'
                                      : s.style === 'black'
                                        ? 'rainbow'
                                        : s.style === 'rainbow'
                                          ? 'purple'
                                          : 'white',
                                }
                              : s,
                          ),
                        )
                    : item.stickerType === 'hashtag'
                      ? () =>
                          setStickers((prev) =>
                            prev.map((s) =>
                              s.id === item.id
                                ? {
                                    ...s,
                                    style:
                                      s.style === 'white'
                                        ? 'black'
                                        : s.style === 'black'
                                          ? 'rainbow'
                                          : s.style === 'rainbow'
                                            ? 'pink'
                                            : 'white',
                                  }
                                : s,
                            ),
                          )
                      : item.stickerType === 'music'
                        ? () =>
                            setStickers((prev) =>
                              prev.map((s) =>
                                s.id === item.id
                                  ? {
                                      ...s,
                                      style:
                                        s.style === 'white'
                                          ? 'black'
                                          : s.style === 'black'
                                            ? 'rainbow'
                                            : s.style === 'rainbow'
                                              ? 'red'
                                              : 'white',
                                    }
                                  : s,
                              ),
                            )
                        : item.stickerType === 'question'
                          ? () =>
                              setStickers((prev) =>
                                prev.map((s) =>
                                  s.id === item.id
                                    ? {
                                        ...s,
                                        style:
                                          s.style === 'pink'
                                            ? 'blue'
                                            : s.style === 'blue'
                                              ? 'black'
                                              : s.style === 'black'
                                                ? 'white'
                                                : 'orange',
                                      }
                                    : s,
                                ),
                              )
                          : item.stickerType === 'time'
                            ? () =>
                                setStickers((prev) =>
                                  prev.map((s) =>
                                    s.id === item.id
                                      ? {
                                          ...s,
                                          style:
                                            s.style === 'digital_navy'
                                              ? 'analog_white'
                                              : s.style === 'analog_white'
                                                ? 'minimal_black'
                                                : 'digital_navy',
                                        }
                                      : s,
                                  ),
                                )
                            : item.stickerType === 'link'
                              ? () =>
                                  setStickers((prev) =>
                                    prev.map((s) =>
                                      s.id === item.id
                                        ? {
                                            ...s,
                                            style:
                                              s.style === 'darkblue'
                                                ? 'white'
                                                : s.style === 'white'
                                                  ? 'black'
                                                  : 'darkblue',
                                          }
                                        : s,
                                    ),
                                  )
                              : item.stickerType === 'weather'
                                ? () =>
                                    setStickers((prev) =>
                                      prev.map((s) =>
                                        s.id === item.id
                                          ? {
                                              ...s,
                                              style:
                                                s.style === 'sunny'
                                                  ? 'cloudy'
                                                  : s.style === 'cloudy'
                                                    ? 'rainy'
                                                    : 'sunny',
                                            }
                                          : s,
                                      ),
                                    )
                                : item.stickerType === 'countdown'
                                ? () =>
                                    setStickers((prev) =>
                                      prev.map((s) =>
                                        s.id === item.id
                                          ? {
                                              ...s,
                                              style:
                                                s.style === 'teal'
                                                  ? 'pink'
                                                  : s.style === 'pink'
                                                    ? 'purple'
                                                    : s.style === 'purple'
                                                      ? 'black'
                                                      : s.style === 'black'
                                                        ? 'white'
                                                        : 'teal',
                                            }
                                          : s,
                                      ),
                                    )
                                : undefined
              }
              onMove={(x, y) => setStickers((prev) => prev.map((s) => (s.id === item.id ? { ...s, x, y } : s)))}
              onPinch={(ratio) =>
                setStickers((prev) =>
                  prev.map((s) =>
                    s.id === item.id ? { ...s, scale: Math.max(0.5, Math.min(3, s.scale * ratio)) } : s,
                  ),
                )
              }
              onDelete={() => {
                setStickers((prev) => prev.filter((s) => s.id !== item.id));
                setSelectedLayer(null);
              }}>
              {item.stickerType === 'weather' ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8 * item.scale,
                    borderRadius: 14,
                    paddingHorizontal: 12 * item.scale,
                    paddingVertical: 9 * item.scale,
                    backgroundColor: item.style === 'sunny' || !item.style ? '#38BDF8' : '#FFFFFF',
                    borderWidth: item.style === 'sunny' || !item.style ? 0 : 1,
                    borderColor: '#E5E7EB',
                  }}>
                  <Ionicons
                    name={item.style === 'rainy' ? 'rainy' : item.style === 'cloudy' ? 'cloud' : 'sunny'}
                    size={30 * item.scale}
                    color={item.style === 'sunny' || !item.style ? '#FFFFFF' : item.style === 'cloudy' ? '#9CA3AF' : '#2196F3'}
                  />
                  <View>
                    <Text
                      numberOfLines={1}
                      style={{
                        color: item.style === 'sunny' || !item.style ? '#FFFFFF' : '#111111',
                        fontSize: 17 * item.scale,
                        fontFamily: fonts2026.sansBold,
                      }}>
                      {typeof item.temp === 'number' ? `${item.temp}°C` : '--°C'}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{
                        color: item.style === 'sunny' || !item.style ? '#FFFFFF' : '#6B7280',
                        fontSize: 10 * item.scale,
                        fontFamily: fonts2026.sans,
                      }}>
                      {(item.style === 'rainy' ? 'Rainy' : item.style === 'cloudy' ? 'Cloudy' : 'Sunny') +
                        ' ' +
                        (item.city ?? 'Naples')}
                    </Text>
                  </View>
                </View>
              ) : item.stickerType === 'time' ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8 * item.scale,
                    borderRadius: 14,
                    paddingHorizontal: 12 * item.scale,
                    paddingVertical: 9 * item.scale,
                    backgroundColor: item.style === 'digital_navy' || !item.style ? '#0F172A' : '#FFFFFF',
                    borderWidth: item.style === 'minimal_black' ? 1 : 0,
                    borderColor: '#9CA3AF',
                  }}>
                  <Ionicons
                    name="time-outline"
                    size={30 * item.scale}
                    color={item.style === 'digital_navy' || !item.style ? '#FFFFFF' : '#111111'}
                  />
                  <View>
                    <Text
                      numberOfLines={1}
                      style={{
                        color: item.style === 'digital_navy' || !item.style ? '#FFFFFF' : '#111111',
                        fontSize: 17 * item.scale,
                        fontFamily: fonts2026.sansBold,
                      }}>
                      {item.display ?? item.label}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{
                        color: item.style === 'digital_navy' || !item.style ? '#E5E7EB' : '#6B7280',
                        fontSize: 10 * item.scale,
                        fontFamily: fonts2026.sans,
                      }}>
                      {item.date ?? ''}
                    </Text>
                  </View>
                </View>
              ) : item.stickerType === 'link' ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    borderRadius: 20,
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    backgroundColor:
                      item.style === 'white'
                        ? '#FFFFFF'
                        : item.style === 'black'
                          ? '#111111'
                          : '#1E3A8A',
                  }}>
                  <Ionicons
                    name="link"
                    size={16 * item.scale}
                    color={item.style === 'white' ? '#1E3A8A' : '#FFFFFF'}
                  />
                  <Text
                    numberOfLines={1}
                    style={{
                      color: item.style === 'white' ? '#111111' : '#FFFFFF',
                      fontSize: 13 * item.scale,
                      fontFamily: fonts2026.sansBold,
                    }}>
                    {item.text ?? item.label}
                  </Text>
                  <Ionicons
                    name="arrow-forward"
                    size={14 * item.scale}
                    color={item.style === 'white' ? '#1E3A8A' : '#FFFFFF'}
                  />
                </View>
              ) : item.stickerType === 'countdown' ? (
                <View
                  style={{
                    width: 190 * item.scale,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    borderRadius: 14,
                    paddingHorizontal: 10,
                    paddingVertical: 9,
                    backgroundColor:
                      item.style === 'white'
                        ? '#FFFFFF'
                        : item.style === 'black'
                          ? '#111111'
                          : item.style === 'pink'
                            ? '#EC4899'
                            : item.style === 'purple'
                              ? '#9333EA'
                              : '#14B8A6',
                  }}>
                  <View
                    style={{
                      width: 28 * item.scale,
                      height: 28 * item.scale,
                      borderRadius: 14 * item.scale,
                      borderWidth: 2,
                      borderColor: item.style === 'white' ? '#14B8A6' : '#FFFFFF',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <Ionicons
                      name="time-outline"
                      size={16 * item.scale}
                      color={item.style === 'white' ? '#14B8A6' : '#FFFFFF'}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      numberOfLines={1}
                      style={{
                        color: item.style === 'white' ? '#111111' : '#FFFFFF',
                        fontSize: 13 * item.scale,
                        fontFamily: fonts2026.sansBold,
                      }}>
                      {item.eventName ?? item.label}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{
                        color: item.style === 'white' ? '#6B7280' : '#99F6E4',
                        fontSize: 10 * item.scale,
                        fontFamily: fonts2026.sans,
                      }}>
                      {(() => {
                        const datePart = item.eventDate ?? '';
                        const timePart = item.eventTime ?? '00:00';
                        const [y, m, d] = datePart.split('-').map(Number);
                        const [hh, mm] = timePart.split(':').map(Number);
                        if (!y || !m || !d) return 'Countdown';
                        const diff = new Date(y, m - 1, d, hh || 0, mm || 0).getTime() - Date.now();
                        if (diff <= 0) return 'Ended';
                        const days = Math.ceil(diff / 86_400_000);
                        if (days >= 1) return `${days} ${days === 1 ? 'Day' : 'Days'} Left`;
                        const hours = Math.max(1, Math.ceil(diff / 3_600_000));
                        return `${hours} ${hours === 1 ? 'Hour' : 'Hours'} Left`;
                      })()}
                    </Text>
                  </View>
                </View>
              ) : item.stickerType === 'gif' && item.giphyUrl ? (
                <View style={{ alignItems: 'center' }}>
                  <Image
                    source={{ uri: item.giphyUrl }}
                    style={{ width: 120 * item.scale, height: 120 * item.scale }}
                    resizeMode="contain"
                  />
                  <View
                    style={{
                      position: 'absolute',
                      left: 4,
                      bottom: 4,
                      backgroundColor: '#FFFFFF',
                      paddingHorizontal: 4,
                      paddingVertical: 1,
                      borderRadius: 3,
                    }}>
                    <Text style={{ color: '#000000', fontSize: 8, fontFamily: fonts2026.sansHeadline }}>GIPHY</Text>
                  </View>
                </View>
              ) : item.stickerType === 'music' ? (
                <View
                  style={{
                    width: 190 * item.scale,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    borderRadius: 14,
                    paddingHorizontal: 10,
                    paddingVertical: 9,
                    backgroundColor:
                      item.style === 'white'
                        ? '#FFFFFF'
                        : item.style === 'black'
                          ? '#111111'
                          : item.style === 'rainbow'
                            ? '#EC4899'
                            : '#EF4444',
                  }}>
                  <Ionicons
                    name="musical-notes"
                    size={22 * item.scale}
                    color={item.style === 'white' ? '#EF4444' : '#FFFFFF'}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      numberOfLines={1}
                      style={{
                        color: item.style === 'white' ? '#111111' : '#FFFFFF',
                        fontSize: 13 * item.scale,
                        fontFamily: fonts2026.sansBold,
                      }}>
                      {item.title ?? item.label}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{
                        color: item.style === 'white' ? '#6B7280' : '#FECACA',
                        fontSize: 10 * item.scale,
                        fontFamily: fonts2026.sans,
                      }}>
                      {item.artist ?? ''}
                    </Text>
                  </View>
                  <View
                    style={{
                      width: 24 * item.scale,
                      height: 24 * item.scale,
                      borderRadius: 12 * item.scale,
                      backgroundColor: '#FFFFFF',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <Ionicons name="play" size={12 * item.scale} color="#EF4444" />
                  </View>
                </View>
              ) : item.stickerType === 'question' ? (
                <View
                  style={{
                    width: 190 * item.scale,
                    borderRadius: 14,
                    backgroundColor: '#FFFFFF',
                    overflow: 'hidden',
                  }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      paddingHorizontal: 10,
                      paddingVertical: 8,
                      backgroundColor:
                        item.style === 'pink'
                          ? '#EC4899'
                          : item.style === 'blue'
                            ? '#3B82F6'
                            : item.style === 'black'
                              ? '#111111'
                              : item.style === 'white'
                                ? '#FFFFFF'
                                : '#F97316',
                    }}>
                    <View
                      style={{
                        width: 16 * item.scale,
                        height: 16 * item.scale,
                        borderRadius: 8 * item.scale,
                        borderWidth: 1.5,
                        borderColor: item.style === 'white' ? '#111111' : '#FFFFFF',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                      <Text
                        style={{
                          color: item.style === 'white' ? '#111111' : '#FFFFFF',
                          fontSize: 10 * item.scale,
                          fontFamily: fonts2026.sansBold,
                        }}>
                        ?
                      </Text>
                    </View>
                    <Text
                      numberOfLines={1}
                      style={{
                        flex: 1,
                        color: item.style === 'white' ? '#111111' : '#FFFFFF',
                        fontSize: 12 * item.scale,
                        fontFamily: fonts2026.sansBold,
                      }}>
                      {item.label}
                    </Text>
                  </View>
                  <View style={{ padding: 8 }}>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                        height: 30 * item.scale,
                        borderRadius: 8,
                        backgroundColor: '#F3F4F6',
                        paddingHorizontal: 8,
                      }}>
                      <Text
                        numberOfLines={1}
                        style={{ flex: 1, color: '#6B7280', fontSize: 11 * item.scale, fontFamily: fonts2026.sans }}>
                        Type your answer...
                      </Text>
                      <Ionicons name="happy-outline" size={14 * item.scale} color="#9CA3AF" />
                    </View>
                  </View>
                </View>
              ) : item.stickerType === 'quiz' ? (
                <View
                  style={{
                    width: 190 * item.scale,
                    borderRadius: 14,
                    backgroundColor: '#FFFFFF',
                    overflow: 'hidden',
                  }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      backgroundColor: '#FACC15',
                      paddingHorizontal: 10,
                      paddingVertical: 8,
                    }}>
                    <Text
                      numberOfLines={1}
                      style={{
                        flex: 1,
                        color: '#111111',
                        fontSize: 12 * item.scale,
                        fontFamily: fonts2026.sansBold,
                      }}>
                      {item.question ?? item.label}
                    </Text>
                    <View
                      style={{
                        width: 16 * item.scale,
                        height: 16 * item.scale,
                        borderRadius: 8 * item.scale,
                        borderWidth: 1.5,
                        borderColor: '#111111',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                      <Text style={{ color: '#111111', fontSize: 10 * item.scale, fontFamily: fonts2026.sansBold }}>?</Text>
                    </View>
                  </View>
                  <View style={{ padding: 8, gap: 5 }}>
                    {['A', 'B', 'C', 'D'].map((letter, index) => {
                      const colors = ['#FACC15', '#F9A8D4', '#7DD3FC', '#C4B5FD'];
                      const correct = (item.correctIndex ?? 0) === index;
                      const label = item.options?.[index] ?? `Option ${letter}`;
                      return (
                        <View
                          key={letter}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 6,
                            height: 26 * item.scale,
                            borderRadius: 8,
                            borderWidth: 1,
                            borderColor: '#E5E7EB',
                            paddingHorizontal: 5,
                          }}>
                          <View
                            style={{
                              width: 16 * item.scale,
                              height: 16 * item.scale,
                              borderRadius: 8 * item.scale,
                              backgroundColor: colors[index],
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}>
                            <Text style={{ color: '#111111', fontSize: 9 * item.scale, fontFamily: fonts2026.sansBold }}>
                              {letter}
                            </Text>
                          </View>
                          <Text
                            numberOfLines={1}
                            style={{ flex: 1, color: '#4B5563', fontSize: 10 * item.scale, fontFamily: fonts2026.sans }}>
                            {label}
                          </Text>
                          {correct ? (
                            <Ionicons name="checkmark-circle" size={14 * item.scale} color="#22C55E" />
                          ) : (
                            <Ionicons name="close-circle-outline" size={14 * item.scale} color="#9CA3AF" />
                          )}
                        </View>
                      );
                    })}
                  </View>
                </View>
              ) : item.stickerType === 'poll' ? (
                <View
                  style={{
                    width: 190 * item.scale,
                    borderRadius: 14,
                    backgroundColor: '#FFFFFF',
                    overflow: 'hidden',
                  }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      backgroundColor: '#22C55E',
                      paddingHorizontal: 10,
                      paddingVertical: 8,
                    }}>
                    <Ionicons name="bar-chart" size={16 * item.scale} color="#FFFFFF" />
                    <Text
                      numberOfLines={1}
                      style={{
                        flex: 1,
                        color: '#111111',
                        fontSize: 12 * item.scale,
                        fontFamily: fonts2026.sansMedium,
                      }}>
                      {item.question ?? item.label}
                    </Text>
                  </View>
                  <View style={{ padding: 8, gap: 6 }}>
                    <View
                      style={{
                        height: 30 * item.scale,
                        borderRadius: 8,
                        backgroundColor: '#22C55E',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                      <Text
                        numberOfLines={1}
                        style={{ color: '#FFFFFF', fontSize: 13 * item.scale, fontFamily: fonts2026.sansBold }}>
                        {item.option1 ?? 'Yes'}
                      </Text>
                    </View>
                    <View
                      style={{
                        height: 30 * item.scale,
                        borderRadius: 8,
                        backgroundColor: '#F3F4F6',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                      <Text
                        numberOfLines={1}
                        style={{ color: '#111111', fontSize: 13 * item.scale, fontFamily: fonts2026.sansBold }}>
                        {item.option2 ?? 'No'}
                      </Text>
                    </View>
                  </View>
                </View>
              ) : item.stickerType === 'hashtag' ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 2,
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 12,
                    backgroundColor:
                      item.style === 'white'
                        ? '#FFFFFF'
                        : item.style === 'black'
                          ? '#111111'
                          : item.style === 'rainbow'
                            ? '#EC4899'
                            : '#EC4899',
                    borderWidth: item.style === 'rainbow' ? 2 : 0,
                    borderColor: item.style === 'rainbow' ? '#22C55E' : 'transparent',
                  }}>
                  <Text
                    style={{
                      color: item.style === 'white' ? '#EC4899' : '#FFFFFF',
                      fontSize: 16 * item.scale,
                      fontFamily: fonts2026.sansBold,
                    }}>
                    #
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: item.style === 'white' ? '#111111' : '#FFFFFF',
                      fontSize: 16 * item.scale,
                      fontFamily: fonts2026.sansBold,
                    }}>
                    {item.label.replace(/^#/, '')}
                  </Text>
                </View>
              ) : item.stickerType === 'mention' ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 3,
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 12,
                    backgroundColor:
                      item.style === 'white'
                        ? '#FFFFFF'
                        : item.style === 'black'
                          ? '#111111'
                          : item.style === 'rainbow'
                            ? '#EC4899'
                            : '#9333EA',
                    borderWidth: item.style === 'rainbow' ? 2 : 0,
                    borderColor: item.style === 'rainbow' ? '#22C55E' : 'transparent',
                  }}>
                  <Text
                    style={{
                      color: item.style === 'white' ? '#9333EA' : '#FFFFFF',
                      fontSize: 16 * item.scale,
                      fontFamily: fonts2026.sansBold,
                    }}>
                    @
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: item.style === 'white' ? '#111111' : '#FFFFFF',
                      fontSize: 16 * item.scale,
                      fontFamily: fonts2026.sansBold,
                    }}>
                    {item.label.replace(/^@/, '')}
                  </Text>
                </View>
              ) : item.stickerType === 'location' ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 12,
                    backgroundColor:
                      item.style === 'white' ? '#FFFFFF' : item.style === 'black' ? '#111111' : '#2196F3',
                  }}>
                  <Ionicons
                    name="location"
                    size={20 * item.scale}
                    color={item.style === 'white' ? '#2196F3' : '#FFFFFF'}
                  />
                  <Text
                    numberOfLines={1}
                    style={{
                      color: item.style === 'white' ? '#111111' : '#FFFFFF',
                      fontSize: 16 * item.scale,
                      fontFamily: fonts2026.sansBold,
                    }}>
                    {item.label}
                  </Text>
                </View>
              ) : (
                <View style={{ alignItems: 'center' }}>
                  <Text style={{ fontSize: 42 * item.scale }}>{item.emoji}</Text>
                  <Text style={{ color: WHITE, fontSize: 11, fontFamily: fonts2026.sansMedium }} numberOfLines={1}>
                    {item.label}
                  </Text>
                </View>
              )}
            </LayerBox>
          ))}

          {/* Music sticker */}
          {music ? (
            <View style={styles.musicPill} pointerEvents="none">
              <Ionicons name="musical-notes" size={14} color={WHITE} />
              <Text style={styles.musicPillText} numberOfLines={1}>
                {music.title} · {music.artist}
              </Text>
            </View>
          ) : null}

          {/* Filter name cap */}
          {filter.id !== 'normal' && filterIntensity > 0 ? (
            <View style={styles.filterBadge} pointerEvents="none">
              <Text style={styles.filterBadgeText}>
                {filter.name} · {filterIntensity}%
              </Text>
            </View>
          ) : null}
        </View>

        {selectedLayer && texts.some((item) => item.id === selectedLayer) ? (
          <View style={styles.trashHint} pointerEvents="none">
            <Ionicons name="trash-outline" size={16} color={WHITE} />
            <Text style={styles.trashHintText}>Drag text to the bottom to delete</Text>
          </View>
        ) : null}
      </View>

      {/* Bottom tools row */}
      <View style={styles.toolsRow}>
        <ToolButton icon="text" label="Text" onPress={openTextTool} />
        <ToolButton icon="happy-outline" label="Sticker" onPress={openStickerTray} />
        <ToolButton icon="musical-notes-outline" label="Music" onPress={() => setMusicModal(true)} />
        <ToolButton icon="aperture-outline" label="Filter" onPress={openFilters} />
        <ToolButton icon="pencil-outline" label="Draw" onPress={openDraw} />
      </View>

      {/* Bottom buttons: Your Story blue, Close Friends gray + green star */}
      <View style={styles.shareRow}>
        <Pressable
          style={[styles.yourStoryBtn, busy ? styles.busy : null]}
          onPress={openYourStory}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Share to Your Story">
          <Ionicons name="person-add-outline" size={20} color={WHITE} />
          <Text style={styles.yourStoryText}>Your Story</Text>
        </Pressable>
        <Pressable
          style={[styles.closeFriendsBtn, audience === 'close_friends' ? styles.closeFriendsBtnActive : null, busy ? styles.busy : null]}
          onPress={() => void publishCloseFriends()}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Share to Close Friends">
          <View style={styles.starCircle}>
            <Ionicons name="star" size={15} color={GREEN} />
          </View>
          <Text style={styles.closeFriendsText}>Close Friends</Text>
        </Pressable>
      </View>

      {/* Music picker (real Audius catalogue) */}
      {musicModal ? (
        <View style={[StyleSheet.absoluteFill, styles.modalOverlay]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setMusicModal(false)} />
          <View style={[styles.sheet, styles.musicSheet]}>
            <View style={styles.musicHead}>
              <Text style={styles.sheetTitle}>Add music</Text>
              <Pressable onPress={() => setMusicModal(false)} accessibilityRole="button" accessibilityLabel="Close music picker" style={styles.musicClose}>
                <Ionicons name="close" size={24} color={WHITE} />
              </Pressable>
            </View>
            <StoryMusicPicker
              selected={music?.id}
              onSelect={chooseMusic}
              onRemove={() => {
                setMusic(null);
                setMusicModal(false);
              }}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function ToolButton({
  icon,
  label,
  onPress,
  active,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  active?: boolean;
}) {
  return (
    <Pressable
      style={styles.toolBtn}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: Boolean(active) }}>
      {label === 'Text' ? <Text style={styles.toolTextIcon}>T</Text> : <Ionicons name={icon} size={27} color={active ? BLUE : WHITE} />}
      <Text style={[styles.toolLabel, active ? styles.toolLabelActive : null]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BLACK },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
  },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  topIcon: {
    width: 40,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aaText: { color: WHITE, fontSize: 24, fontFamily: fonts2026.sansBold },
  nextBtn: {
    marginLeft: 4,
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 19,
    backgroundColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextText: { color: WHITE, fontSize: 16, fontFamily: fonts2026.sansBold },
  busy: { opacity: 0.6 },
  previewArea: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8 },
  previewBox: {
    width: '86%',
    maxWidth: 420,
    aspectRatio: 0.6,
    borderRadius: 18,
    backgroundColor: GRAY_BOX,
    borderWidth: 1,
    borderColor: '#9A9A9A',
    overflow: 'hidden',
  },
  previewBoxMedia: {
    backgroundColor: BLACK,
  },
  storyMedia: {
    ...StyleSheet.absoluteFillObject,
  },
  placeholderRow: {
    position: 'absolute',
    top: 14,
    left: 14,
    flexDirection: 'row',
    gap: 8,
    zIndex: 1,
  },
  placeholderSquare: {
    width: 48,
    height: 48,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: GRAY_DASH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderBig: { width: 68, height: 68, borderRadius: 14 },
  placeholderPlus: { color: GRAY_DASH, fontSize: 20, fontFamily: fonts2026.sans },
  centerPlaceholder: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  centerText: { color: GRAY_DASH, fontSize: 26, textAlign: 'center', fontFamily: fonts2026.sans },
  layerBox: {
    position: 'absolute',
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  layerBoxSelected: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BLUE,
    borderRadius: 8,
  },
  layerDelete: {
    position: 'absolute',
    top: -10,
    right: -10,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#111111',
    borderWidth: 1,
    borderColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  musicPill: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
  },
  musicPillText: { color: WHITE, fontSize: 12, flexShrink: 1, fontFamily: fonts2026.sansMedium },
  filterBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  filterBadgeText: { color: WHITE, fontSize: 11, fontFamily: fonts2026.sansMedium },
  filterHint: { color: MUTED, fontSize: 12, marginTop: 8, paddingHorizontal: 16, textAlign: 'center' },
  trashHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: '#1C1C1E',
  },
  trashHintText: { color: WHITE, fontSize: 12, fontFamily: fonts2026.sansMedium },
  drawBar: { paddingHorizontal: 14, paddingBottom: 6, gap: 8 },
  drawRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, flexWrap: 'wrap' },
  colorDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: '#555555' },
  colorDotActive: { borderColor: WHITE, transform: [{ scale: 1.12 }] },
  sizeChip: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#555555',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: { borderColor: BLUE, backgroundColor: 'rgba(59,110,246,0.25)' },
  drawDone: { marginLeft: 6, height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center' },
  drawDoneText: { color: WHITE, fontSize: 14, fontFamily: fonts2026.sansBold },
  filterChips: { gap: 8, paddingHorizontal: 14, paddingBottom: 6 },
  filterChip: { paddingHorizontal: 12, height: 32, borderRadius: 16, borderWidth: 1, borderColor: '#555555', alignItems: 'center', justifyContent: 'center' },
  filterChipActive: { borderColor: WHITE, backgroundColor: '#222222' },
  filterChipText: { color: WHITE, fontSize: 13, fontFamily: fonts2026.sansMedium },
  toolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  toolBtn: { width: 62, alignItems: 'center', justifyContent: 'center', gap: 4 },
  toolTextIcon: { color: WHITE, fontSize: 24, fontFamily: fonts2026.mono },
  toolLabel: { color: WHITE, fontSize: 12, fontFamily: fonts2026.sans },
  toolLabelActive: { color: BLUE },
  shareRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 4 },
  yourStoryBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    backgroundColor: BLUE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  yourStoryText: { color: WHITE, fontSize: 16, fontFamily: fonts2026.sansBold },
  closeFriendsBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#1C1C1E',
    borderWidth: 1,
    borderColor: '#3A3A3C',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  closeFriendsBtnActive: { borderColor: GREEN },
  starCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeFriendsText: { color: WHITE, fontSize: 15, fontFamily: fonts2026.sansMedium },
  modalOverlay: { backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#141414',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    paddingBottom: 28,
    gap: 10,
    maxHeight: '85%',
  },
  sheetTitle: { color: WHITE, fontSize: 18, fontFamily: fonts2026.sansBold },
  sheetLabel: { color: MUTED, fontSize: 12, fontFamily: fonts2026.sans, marginTop: 4 },
  sheetHint: { color: MUTED, fontSize: 12, fontFamily: fonts2026.sans, marginTop: 4 },
  textInput: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: '#222222',
    color: WHITE,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    fontFamily: fonts2026.sans,
  },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  fontChip: {
    width: 44,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#555555',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizeStep: {
    width: 38,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#222222',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizeStepText: { color: WHITE, fontSize: 20, fontFamily: fonts2026.sansBold },
  sizeValue: { color: WHITE, fontSize: 14, minWidth: 46, textAlign: 'center', fontFamily: fonts2026.sansMedium },
  sheetActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12, marginTop: 8 },
  cancelBtn: { height: 42, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: WHITE, fontSize: 15, fontFamily: fonts2026.sans },
  confirmBtn: { height: 42, paddingHorizontal: 20, borderRadius: 21, backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center' },
  confirmText: { color: WHITE, fontSize: 15, fontFamily: fonts2026.sansBold },
  stickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stickerCell: {
    width: 58,
    height: 58,
    borderRadius: 12,
    backgroundColor: '#222222',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickerEmoji: { fontSize: 28 },
  musicSheet: { height: '78%' },
  musicHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  musicClose: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
