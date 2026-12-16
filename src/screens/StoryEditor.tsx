/**
 * Story editor — /story/editor?uri=…&kind=…&duration=…
 *
 * The camera and the library both land here. Tools:
 *   Text     add, colour, font, background, drag, pinch to resize
 *   Draw     brush colours, eraser, undo
 *   Sticker  11 types (location, mention, hashtag, poll, quiz, question,
 *            slider, music, countdown, link, GIF), each with its own form
 *   Music    pick a track for the story
 *   Filter   Original, Clarendon, Juno, Gingham, Lark, Moon, Reyes
 *   Effect   the camera's tint list
 * Bottom: Your Story, Close Friends, Send to…, Save Draft, Download.
 *
 * Publish calls `addStory()` (POST /stories) and opens the new story at
 * /story/:username.
 */
import { Ionicons } from '@expo/vector-icons';
import * as MediaLibrary from 'expo-media-library';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { StoryMusicPicker, StorySoundtrack } from '@/components/story/StoryMusic';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Dimensions,
  Keyboard,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { StoryMedia } from '@/components/story/StoryMedia';
import { StoryText } from '@/components/story/StoryText';
import { StoryTextComposer, type TextDraft } from '@/components/story/StoryTextComposer';
import { StoryTagPicker } from '@/components/story/StoryTagPicker';
import { StoryEffectCarousel } from '@/components/story/StoryEffectCarousel';
import { GifSticker } from '@/components/giphy/GifSticker';
import { PollSticker } from '@/components/PollSticker';
import { QuestionSticker } from '@/components/QuestionSticker';
import { takePollDraft } from '@/lib/pollDraft';
import { takeQuestionDraft } from '@/lib/questionDraft';
import {
  takeCountdownDraft,
  takeLinkDraft,
  takeMusicDraft,
  takeQuizDraft,
  takeSliderDraft,
} from '@/lib/stickerDrafts';
import { QuizSticker } from '@/components/QuizSticker';
import { EmojiSliderSticker } from '@/components/EmojiSliderSticker';
import { MusicSticker } from '@/components/MusicSticker';
import { CountdownSticker } from '@/components/CountdownSticker';
import { LinkSticker } from '@/components/LinkSticker';
import { GiphyPickerSheet } from '@/components/giphy/GiphyPickerSheet';
import { gifPreview, type GiphyGif } from '@/lib/giphy';
import { FilterOverlay } from '@/components/filters/FilteredLayer';
import { FilterTray } from '@/components/filters/FilterTray';
import { IntensitySlider } from '@/components/filters/IntensitySlider';
import { FILTER_SAMPLE_MEDIA } from '@/config/filters';
import { filterStyle, scaleParams } from '@/lib/filters';
import { useFilterStore } from '@/store/filterStore';
import { STORY } from '@/lib/storyTheme';
import { isApiConfigured } from '@/lib/config';
import { searchAll } from '@/lib/api';
import type { MediaSource } from '@/lib/feed';
import { openThread, postThreadMedia, supportsMessageBlocks } from '@/lib/dmApi';
import { uploadMessageFile } from '@/lib/uploads';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { sendStoryPhotoMessage } from '@/lib/storyPhotoMessage';
import { captureStory } from '@/lib/media/captureStory';
import { copyDraftMedia } from '@/lib/media/copyDraftMedia';
import { getAudiusStreamUrl } from '@/lib/audius';
import {
  STICKER_LABELS,
  STICKER_TYPES,
  STORY_EFFECTS,
  type Story,
  type StoryDrawing,
  type StorySticker,
  type StoryTextLayer,
} from '@/lib/storyData';
import { useProfileStore } from '@/store/profileStore';
import { useLocationStore } from '@/store/locationStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useStoryStore } from '@/store/storyStore';
import { useDmStore } from '@/store/dmStore';
import { useNotificationStore } from '@/store/notificationStore';
import { go, goBack, goReplace } from '@/utils/navigation';
import { generateReelLink } from '@/utils/deepLink';

const BRUSHES = ['#FFFFFF', '#FF3040', '#FFD166', '#5BC0EB', '#9B5DE5', '#1DB954'];
// The sticker sheet: Question and Poll first, then the five stickers with their
// own screen, then Location, Mention and Hashtag.
const STICKER_SHEET_TYPES = [
  'question',
  'poll',
  'quiz',
  'slider',
  'music',
  'gif',
  'countdown',
  'link',
  'location',
  'mention',
  'hashtag',
] as const;

type Tool = 'text' | 'draw' | 'sticker' | 'music' | 'filter' | 'effect' | null;
type ConfigType = (typeof STICKER_TYPES)[number] | null;
type SharePerson = { id: string; username: string; displayName: string; avatar: MediaSource };

function flash(text: string) {
  useNotificationStore.getState().flash(text);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function newId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

type StickerDefaults = {
  a: string;
  b: string;
  c: string;
  emoji: string;
  correct: number;
};

const DEFAULTS: Record<string, StickerDefaults> = {
  location: { a: 'Kyoto, Japan', b: 'kyoto', c: '', emoji: '📍', correct: 0 },
  mention: { a: 'alex_travels', b: '', c: '', emoji: '@', correct: 0 },
  hashtag: { a: 'travel', b: '', c: '', emoji: '#', correct: 0 },
  poll: { a: 'Coffee or tea?', b: 'Coffee', c: 'Tea', emoji: '📊', correct: 0 },
  quiz: { a: 'Where is this?', b: 'Kyoto', c: 'Lisbon', emoji: '❓', correct: 0 },
  question: { a: 'Ask me anything', b: '', c: '', emoji: '❓', correct: 0 },
  slider: { a: '🔥', b: '', c: '', emoji: '🔥', correct: 0 },
  countdown: { a: 'Sunrise hike', b: '', c: '', emoji: '⏳', correct: 0 },
  link: { a: 'https://esogram.app', b: 'Open link', c: '', emoji: '🔗', correct: 0 },
  gif: { a: '✨', b: 'GIF', c: '', emoji: '✨', correct: 0 },
};

export default function StoryEditorScreen() {
  const params = useLocalSearchParams<{
    uri?: string;
    kind?: string;
    duration?: string;
    caption?: string;
    sticker?: string;
    effect?: string;
    musicId?: string;
    photoScale?: string;
    filter?: string;
    intensity?: string;
    musicTitle?: string;
    musicArtist?: string;
    /** A reel reshare: the poster arrives as `uri`, this adds its link sticker. */
    reelId?: string;
    /** `close_friends` publishes the story to that list. */
    audience?: string;
    draftId?: string;
  }>();
  const initialDraft = useRef(useStoryStore.getState().drafts.find((draft) => draft.id === params.draftId)).current;
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  // Android resizes the window for the keyboard. Keep the photo at its full
  // size while restricting the text controls to the space above the keyboard.
  const canvasWindowHeight = Platform.OS === 'android' && keyboardHeight > 0
    ? Dimensions.get('screen').height
    : window.height;
  const height = Math.max(1, Math.min(canvasWindowHeight - insets.top - insets.bottom, window.width * 16 / 9));
  const width = Math.min(window.width, height * 9 / 16);
  const [photoScale, setPhotoScale] = useState(() =>
    initialDraft?.photoScale ?? (Number.isFinite(Number(params.photoScale)) ? clamp(Number(params.photoScale), 0.5, 4) : 1));
  const [photoPosition, setPhotoPosition] = useState(() => ({ x: initialDraft?.photoX ?? 0, y: initialDraft?.photoY ?? 0 }));


  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const blocked = useProfileStore((state) => state.blocked);
  const closeFriends = useSettingsStore((state) => state.closeFriends);
  const settings = useStoryStore((state) => state.settings);
  const addStory = useStoryStore((state) => state.addStory);
  const addDraft = useStoryStore((state) => state.addDraft);

  const uri = initialDraft?.uri ?? (typeof params.uri === 'string' ? params.uri : '');
  const reelId = typeof params.reelId === 'string' ? params.reelId : '';
  const kind: 'photo' | 'video' | 'boomerang' =
    params.kind === 'video' || params.kind === 'boomerang' ? params.kind : 'photo';
  const isVideo = kind === 'video' || kind === 'boomerang';
  const durationMs = Number(params.duration) > 0 ? Number(params.duration) : 5000;
  const initialEffect = initialDraft?.effect ?? (typeof params.effect === 'string' ? params.effect : 'None');
  const initialMusic =
    initialDraft?.music ?? (typeof params.musicId === 'string'
      ? {
          id: params.musicId,
          title: params.musicTitle ?? 'Original audio',
          artist: params.musicArtist ?? me,
        }
      : null);

  const [tool, setTool] = useState<Tool>(null);

  // The story tools use a transparent Modal with its own Android window.
  // Track the keyboard and resize the editor sheet independently.
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onShow = Keyboard.addListener(showEvent, (event) =>
      setKeyboardHeight(Math.max(0, event.endCoordinates?.height ?? 0))
    );
    const onHide = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));
    return () => {
      onShow.remove();
      onHide.remove();
    };
  }, []);
  const [texts, setTexts] = useState<StoryTextLayer[]>(() =>
    initialDraft?.texts ?? (params.caption
      ? [
          {
            id: newId('text'),
            text: String(params.caption),
            x: 0.5,
            y: 0.3,
            color: '#FFFFFF',
            size: 26,
            font: 'system',
            background: false,
          },
        ]
      : [])
  );
  const [stickers, setStickers] = useState<StorySticker[]>(() => {
    if (initialDraft?.stickers) return initialDraft.stickers;
    const initial: StorySticker[] = params.sticker
      ? [
          {
            id: newId('gif'),
            type: 'gif',
            x: 0.5,
            y: 0.5,
            emoji: String(params.sticker),
            label: 'STICKER',
          },
        ]
      : [];
    // A reel reshare starts with the reel link already on the photo.
    if (reelId) {
      initial.push({
        id: `link-reel-${reelId}`,
        type: 'link',
        x: 0.5,
        y: 0.82,
        url: generateReelLink(reelId),
        label: 'View reel',
      });
    }
    return initial;
  });
  const [drawings, setDrawings] = useState<StoryDrawing[]>(() => initialDraft?.drawings ?? []);
  const [currentStroke, setCurrentStroke] = useState<{ x: number; y: number }[]>([]);
  const [brush, setBrush] = useState(BRUSHES[0]);
  const [brushWidth, setBrushWidth] = useState(6);
  const [eraser, setEraser] = useState(false);
  // Filters: the tray, the intensity and the live params for this photo.
  const filterList = useFilterStore((state) => state.storyFilters);
  const selectedFilterId = useFilterStore((state) => state.selectedFilter);
  const filterIntensity = useFilterStore((state) => state.intensity);
  const applyFilter = useFilterStore((state) => state.applyFilter);
  const setFilterIntensity = useFilterStore((state) => state.setIntensity);
  const activeFilter = useMemo(
    () => filterList.find((item) => item.id === selectedFilterId) ?? filterList[0],
    [filterList, selectedFilterId]
  );
  const filterParams = useMemo(
    () => scaleParams(activeFilter?.params ?? { brightness: 1, contrast: 1, saturation: 1, warmth: 0, vignette: 0, grain: 0, fade: 0, sepia: 0, grayscale: 0, tintColor: '#FFFFFF', tintIntensity: 0 }, filterIntensity),
    [activeFilter, filterIntensity]
  );
  // The tint is chosen on the camera screen and arrives in `effect`; the
  // editor only draws it.
  const [effectIndex] = useState(() =>
    Math.max(0, STORY_EFFECTS.findIndex((effect) => effect === initialEffect))
  );
  const scaleAtStart = useRef(1);
  const liveScale = useRef(photoScale);
  const [music, setMusic] = useState<{ id: string; title: string; artist: string } | null>(initialMusic);
  // The preview's mix: the video's own sound and the music attached to it.
  const [videoVolume, setVideoVolume] = useState(initialDraft?.videoVolume ?? 1);
  const [musicVolume, setMusicVolume] = useState(initialDraft?.musicVolume ?? 0.8);
  const [audience, setAudience] = useState<'everyone' | 'close_friends'>(
    initialDraft?.audience ?? (params.audience === 'close_friends' ? 'close_friends' : 'everyone')
  );
  const [busy, setBusy] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const canvasRef = useRef<View>(null);
  const [sendOpen, setSendOpen] = useState(false);
  const [sendQuery, setSendQuery] = useState('');
  const [searchPeople, setSearchPeople] = useState<SharePerson[]>([]);
  const [searchFailed, setSearchFailed] = useState(false);
  const sendingRef = useRef(false);
  const shareRequestIds = useRef<Record<string, string>>({});
  useEffect(() => {
    let alive = true;
    const query = sendQuery.trim();
    if (!sendOpen || !query) {
      setSearchPeople([]);
      setSearchFailed(false);
      return () => { alive = false; };
    }
    setSearchPeople([]);
    setSearchFailed(false);
    const timer = setTimeout(() => {
      void searchAll(query).then((result) => {
        if (alive) setSearchPeople(result.users);
      }).catch(() => { if (alive) setSearchFailed(true); });
    }, 300);
    return () => { alive = false; clearTimeout(timer); };
  }, [sendOpen, sendQuery]);
  // The "…" circle: draw, save, download, discard — the tools that do not fit
  // in the screenshot's five icons.
  const [moreOpen, setMoreOpen] = useState(false);
  // Effects: the filter strip that slides along the bottom of the story.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [controlsHidden, setControlsHidden] = useState(false);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const livePosition = useRef(photoPosition);
  livePosition.current = photoPosition;
  const positionAtStart = useRef(photoPosition);
  const photoGesture = useMemo(() => Gesture.Simultaneous(
    Gesture.Pinch().enabled(!isVideo && tool === null && !filtersOpen).runOnJS(true)
      .onStart(() => { scaleAtStart.current = liveScale.current; })
      .onUpdate(({ scale }) => {
        liveScale.current = clamp(scaleAtStart.current * scale, 0.5, 4);
        setPhotoScale(liveScale.current);
      }),
    Gesture.Pan().enabled(!isVideo && tool === null && !filtersOpen).maxPointers(1).minDistance(5).runOnJS(true)
      .onStart(() => { positionAtStart.current = livePosition.current; })
      .onUpdate(({ translationX, translationY }) => setPhotoPosition({
        x: clamp(positionAtStart.current.x + translationX / width, -1, 1),
        y: clamp(positionAtStart.current.y + translationY / height, -1, 1),
      })),
    Gesture.Tap().enabled(tool === null && !filtersOpen).runOnJS(true).onEnd((_event, success) => {
      if (!success) return;
      setControlsHidden(true);
      if (previewTimer.current) clearTimeout(previewTimer.current);
      previewTimer.current = setTimeout(() => setControlsHidden(false), 2000);
    }),
  ), [filtersOpen, height, isVideo, tool, width]);
  useEffect(() => () => { if (previewTimer.current) clearTimeout(previewTimer.current); }, []);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  // Move a text layer or a sticker and this control appears, so the item can go
  // without leaving the editor.
  const [armed, setArmed] = useState<{ kind: 'text' | 'sticker'; id: string; name: string } | null>(null);
  // Close Friends: the audience sheet, wired to the list in settingsStore.
  const [closeSheet, setCloseSheet] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);

  const [textDraft, setTextDraft] = useState<TextDraft>({
    text: '', color: '#FFFFFF', font: 'system', size: 26, background: false, alignment: 'center', animated: false,
  });
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [tagPicker, setTagPicker] = useState<'mention' | 'location' | null>(null);

  useEffect(() => {
    if (tool !== 'text') return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      Keyboard.dismiss();
      setTool(null);
      return true;
    });
    return () => back.remove();
  }, [tool]);

  // Sticker sheet.
  const [configType, setConfigType] = useState<ConfigType>(null);
  const showLocationSticker = useLocationStore((state) => state.showInStory);
  const [config, setConfig] = useState<StickerDefaults>(DEFAULTS.poll);
  // GIPHY: the sheet, and which GIF sticker on the canvas has its handles.
  const [gifSheet, setGifSheet] = useState(false);
  const [selectedGifId, setSelectedGifId] = useState<string | null>(null);

  const strokeRef = useRef<{ x: number; y: number }[]>([]);

  // A deep link or "Use in story" opens on that filter at that intensity.
  useEffect(() => {
    if (initialDraft?.filterId) {
      applyFilter(initialDraft.filterId, initialDraft.filterIntensity ?? 1);
      return;
    }
    if (typeof params.filter !== 'string' || !params.filter) return;
    const value = Number(params.intensity);
    applyFilter(params.filter, Number.isFinite(value) ? value : 1);
  }, [applyFilter, initialDraft, params.filter, params.intensity]);

  const previewStory: Story = useMemo(
    () => ({
      id: 'editor-preview',
      username: me,
      kind,
      image: isVideo ? undefined : uri,
      video: isVideo ? uri : undefined,
      durationMs,
      createdAt: new Date().toISOString(),
      audience,
      stickers,
      likes: 0,
      replies: 0,
      viewers: [],
    }),
    [audience, durationMs, isVideo, kind, me, stickers, uri]
  );

  const openText = (layer?: StoryTextLayer) => {
    setEditingTextId(layer?.id ?? null);
    setTextDraft({
      text: layer?.text ?? '', color: layer?.color ?? '#FFFFFF', font: layer?.font ?? 'system',
      size: layer?.size ?? 26, background: layer?.background ?? false,
      alignment: layer?.alignment ?? 'center', animated: layer?.animated ?? false,
    });
    setTool('text');
  };

  const addText = () => {
    const clean = textDraft.text.trim();
    if (editingTextId) {
      setTexts((list) => clean
        ? list.map((item) => item.id === editingTextId ? { ...item, ...textDraft, text: clean } : item)
        : list.filter((item) => item.id !== editingTextId));
    } else if (clean) {
      setTexts((list) => [...list, {
        id: newId('text'), x: 0.5, y: 0.35 + (list.length % 4) * 0.08,
        ...textDraft, text: clean,
      }]);
    }
    Keyboard.dismiss();
    setTool(null);
    setEditingTextId(null);
  };

  /** The delete control that a moved text layer or sticker shows. */
  const deleteArmed = () => {
    if (!armed) return;
    if (armed.kind === 'text') {
      setTexts((list) => list.filter((item) => item.id !== armed.id));
      setSelectedTextId((current) => (current === armed.id ? null : current));
    } else {
      setStickers((list) => list.filter((item) => item.id !== armed.id));
      setSelectedGifId((current) => (current === armed.id ? null : current));
    }
    setArmed(null);
    flash(armed.kind === 'text' ? 'Text deleted' : 'Sticker deleted');
  };

  const dropLayer = (kind: 'text' | 'sticker', id: string, x: number, y: number) => {
    if (x >= 0.27 && x <= 0.73 && y >= 0.76) {
      if (kind === 'text') {
        setTexts((list) => list.filter((item) => item.id !== id));
        setSelectedTextId(null);
      } else {
        setStickers((list) => list.filter((item) => item.id !== id));
        setSelectedGifId(null);
      }
    }
    setArmed(null);
  };

  /**
   * A poll is built on its own screen (Create Poll), not in this sheet. One
   * poll per story: a second tap explains the limit instead of opening it.
   */
  const openPoll = () => {
    if (stickers.some((sticker) => sticker.type === 'poll')) {
      // Close the sheet first: the toast sits under the sheet's modal.
      setTool(null);
      setConfigType(null);
      flash('You can add only 1 poll per Story');
      return;
    }
    setTool(null);
    setConfigType(null);
    go(`/create/story/poll?uri=${encodeURIComponent(uri)}&kind=${kind}`);
  };

  /** Create Question has its own screen; one per story, as with the poll. */
  const openQuestion = () => {
    if (stickers.some((sticker) => sticker.type === 'question')) {
      setTool(null);
      setConfigType(null);
      flash('You can add only 1 question per Story');
      return;
    }
    setTool(null);
    setConfigType(null);
    go(`/create/story/question?uri=${encodeURIComponent(uri)}&kind=${kind}`);
  };

  /**
   * Each of these five stickers has a create screen and a one-per-story rule,
   * the same shape as the poll. `key` is the sticker type on the canvas.
   */
  const openStickerScreen = (
    key: 'quiz' | 'slider' | 'music' | 'countdown' | 'link',
    path: string,
    name: string
  ) => {
    if (stickers.some((sticker) => sticker.type === key)) {
      setTool(null);
      setConfigType(null);
      flash(`You can add only 1 ${name} per Story`);
      return;
    }
    setTool(null);
    setConfigType(null);
    go(`/create/story/${path}?uri=${encodeURIComponent(uri)}&kind=${kind}`);
  };

  const openQuiz = () => openStickerScreen('quiz', 'quiz', 'Quiz');
  const openSlider = () => openStickerScreen('slider', 'slider', 'Emoji Slider');
  const openMusicSticker = () => openStickerScreen('music', 'music', 'Music');
  const openCountdown = () => openStickerScreen('countdown', 'countdown', 'Countdown');
  const openLink = () => openStickerScreen('link', 'link', 'Link');

  // The five create screens hand their sticker back through the draft slots.
  useFocusEffect(
    useCallback(() => {
      const quiz = takeQuizDraft(uri);
      const slider = takeSliderDraft(uri);
      const musicSticker = takeMusicDraft(uri);
      const countdown = takeCountdownDraft(uri);
      const link = takeLinkDraft(uri);
      if (!quiz && !slider && !musicSticker && !countdown && !link) return;

      setStickers((list) => {
        let next = list;
        const place = (type: StorySticker['type'], y: number) => {
          const existing = next.find((sticker) => sticker.type === type);
          return { x: existing?.x ?? 0.5, y: existing?.y ?? y };
        };
        const upsert = (sticker: StorySticker) => {
          const existing = next.find((item) => item.type === sticker.type);
          next = existing
            ? next.map((item) => (item.id === existing.id ? sticker : item))
            : [...next, sticker];
        };

        if (quiz) {
          upsert({
            id: quiz.quizId,
            type: 'quiz',
            ...place('quiz', 0.5),
            question: quiz.question,
            options: quiz.options,
            correctIndex: quiz.correctIndex,
          });
        }
        if (slider) {
          upsert({
            id: slider.sliderId,
            type: 'slider',
            ...place('slider', 0.62),
            emoji: slider.emoji,
            question: slider.question,
            value: 50,
          });
        }
        if (musicSticker) {
          upsert({
            id: musicSticker.musicId,
            type: 'music',
            ...place('music', 0.4),
            audioId: musicSticker.songId,
            title: musicSticker.title,
            artist: musicSticker.artist,
            cover: musicSticker.cover,
            audioUrl: musicSticker.audioUrl,
            lyrics: musicSticker.lyrics,
            startTime: musicSticker.startTime,
            duration: musicSticker.duration,
            style: musicSticker.style,
          });
        }
        if (countdown) {
          upsert({
            id: countdown.countdownId,
            type: 'countdown',
            ...place('countdown', 0.55),
            title: countdown.title,
            endsAt: countdown.targetDate,
            color: countdown.color,
          });
        }
        if (link) {
          upsert({
            id: link.linkId,
            type: 'link',
            ...place('link', 0.7),
            url: link.url,
            label: link.text,
            linkId: link.linkId,
          });
        }
        return next;
      });
      flash('Sticker added. Drag it to move, pinch to resize.');
    }, [uri])
  );

  // Create Question puts its result in the draft slot; take it on the way back.
  useFocusEffect(
    useCallback(() => {
      const draft = takeQuestionDraft(uri);
      if (!draft) return;
      setStickers((list) => {
        const existing = list.find((sticker) => sticker.type === 'question');
        const next: StorySticker = {
          id: draft.questionId,
          type: 'question',
          x: existing?.x ?? 0.5,
          y: existing?.y ?? 0.55,
          scale: existing?.type === 'question' ? existing.scale : 1,
          question: draft.questionText,
          color: draft.stickerColor,
        };
        return existing
          ? list.map((sticker) => (sticker.id === existing.id ? next : sticker))
          : [...list, next];
      });
      flash('Question added. Drag it to move, pinch to resize.');
    }, [uri])
  );

  // Create Poll puts its result in the draft slot; take it on the way back.
  useFocusEffect(
    useCallback(() => {
      const draft = takePollDraft(uri);
      if (!draft) return;
      setStickers((list) => {
        const existing = list.find((sticker) => sticker.type === 'poll');
        const next: StorySticker = {
          id: draft.pollId,
          type: 'poll',
          x: existing?.x ?? 0.5,
          y: existing?.y ?? 0.65,
          scale: existing?.type === 'poll' ? existing.scale : 1,
          question: draft.question,
          options: [
            { id: 'yes', label: draft.option1, votes: 0 },
            { id: 'no', label: draft.option2, votes: 0 },
          ],
        };
        return existing
          ? list.map((sticker) => (sticker.id === existing.id ? next : sticker))
          : [...list, next];
      });
      flash('Poll added. Drag it to move, pinch to resize.');
    }, [uri])
  );

  const openSticker = (type: ConfigType) => {
    if (type === 'question') {
      openQuestion();
      return;
    }
    if (type === 'poll') {
      openPoll();
      return;
    }
    if (type === 'quiz') {
      openQuiz();
      return;
    }
    if (type === 'slider') {
      openSlider();
      return;
    }
    if (type === 'music') {
      openMusicSticker();
      return;
    }
    if (type === 'countdown') {
      openCountdown();
      return;
    }
    if (type === 'link') {
      openLink();
      return;
    }
    // A GIF is not an emoji tile: the picker brings a real GIPHY loop.
    if (type === 'gif') {
      setGifSheet(true);
      return;
    }
    setConfigType(type);
    if (type) setConfig(DEFAULTS[type]);
  };

  const addGifSticker = (gif: GiphyGif) => {
    const width = Number(gif.images.fixed_width.width) || 0;
    const height = Number(gif.images.fixed_width.height) || 0;
    setStickers((list) => [
      ...list,
      {
        id: newId('gif'),
        type: 'gif',
        x: 0.5,
        y: 0.5,
        emoji: '',
        label: gif.title || 'GIF',
        url: gifPreview(gif),
        gifId: gif.id,
        scale: 1,
        rotation: 0,
        aspect: width > 0 && height > 0 ? width / height : 1.2,
      },
    ]);
    setGifSheet(false);
    flash('GIF added');
  };

  const addConfiguredSticker = () => {
    if (!configType) return;
    const id = newId(configType);
    const base = { id, x: 0.5, y: 0.6 + (stickers.length % 3) * 0.06 };
    let sticker: StorySticker;
    switch (configType) {
      case 'poll':
        sticker = {
          ...base,
          type: 'poll',
          question: config.a,
          options: [
            { id: 'yes', label: config.b || 'Yes', votes: 0 },
            { id: 'no', label: config.c || 'No', votes: 0 },
          ],
        };
        break;
      case 'quiz':
        sticker = {
          ...base,
          type: 'quiz',
          question: config.a,
          options: [
            { id: 'q0', label: config.b || 'Option 1' },
            { id: 'q1', label: config.c || 'Option 2' },
          ],
          answerId: config.correct === 1 ? 'q1' : 'q0',
        };
        break;
      case 'question':
        sticker = { ...base, type: 'question', question: config.a };
        break;
      case 'slider':
        sticker = { ...base, type: 'slider', emoji: config.a || '🔥', value: 50 };
        break;
      case 'mention':
        sticker = { ...base, type: 'mention', username: config.a.replace(/^@/, '') };
        break;
      case 'location':
        sticker = {
          ...base,
          type: 'location',
          name: config.a,
          locationId: (config.b || config.a).toLowerCase().replace(/\s+/g, '-'),
        };
        break;
      case 'hashtag':
        sticker = { ...base, type: 'hashtag', tag: config.a.replace(/^#/, '') };
        break;
      case 'link':
        sticker = { ...base, type: 'link', url: config.a || 'https://esogram.app', label: config.b || 'Open link' };
        break;
      case 'music':
        if (!config.c) {
          flash('Choose a track from the live music catalogue first');
          return;
        }
        sticker = {
          ...base,
          type: 'music',
          audioId: config.c,
          title: config.a,
          artist: config.b,
          audioUrl: getAudiusStreamUrl(config.c),
          startTime: 0,
          duration: 15,
        };
        break;
      case 'countdown':
        sticker = {
          ...base,
          type: 'countdown',
          title: config.a,
          endsAt: new Date(Date.now() + 6 * 3_600_000).toISOString(),
        };
        break;
      case 'gif':
      default:
        sticker = { ...base, type: 'gif', emoji: config.a || '✨', label: config.b || 'GIF' };
        break;
    }
    setStickers((list) => [...list, sticker]);
    setConfigType(null);
    setTool(null);
    flash('Sticker added');
  };

  const eraseDrawingAt = useCallback((point: { x: number; y: number }) => {
    setDrawings((list) => list.filter((stroke) => !stroke.points.some((item) =>
      Math.abs(item.x - point.x) * width < 18 && Math.abs(item.y - point.y) * height < 18)));
  }, [height, width]);

  const drawPan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onPanResponderGrant: ({ nativeEvent }) => {
          const point = {
            x: clamp(nativeEvent.locationX / width, 0, 1),
            y: clamp(nativeEvent.locationY / height, 0, 1),
          };
          if (eraser) {
            // The eraser removes whole strokes near the finger.
            eraseDrawingAt(point);
            strokeRef.current = [];
            setCurrentStroke([]);
            return;
          }
          strokeRef.current = [point];
          setCurrentStroke([point]);
        },
        onPanResponderMove: ({ nativeEvent }) => {
          const point = {
            x: clamp(nativeEvent.locationX / width, 0, 1),
            y: clamp(nativeEvent.locationY / height, 0, 1),
          };
          if (eraser) { eraseDrawingAt(point); return; }
          strokeRef.current = [...strokeRef.current, point];
          setCurrentStroke(strokeRef.current);
        },
        onPanResponderRelease: () => {
          if (eraser || strokeRef.current.length < 2) {
            strokeRef.current = [];
            setCurrentStroke([]);
            return;
          }
          const stroke: StoryDrawing = {
            id: newId('draw'),
            color: brush,
            width: brushWidth,
            points: strokeRef.current,
          };
          setDrawings((list) => [...list, stroke]);
          strokeRef.current = [];
          setCurrentStroke([]);
        },
      }),
    [brush, brushWidth, eraseDrawingAt, eraser, height, width]
  );

  const capturePhoto = async () => {
    if (!uri || isVideo || !canvasRef.current) throw new Error('Saving video stories is not available yet.');
    setCapturing(true);
    try {
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      return await captureStory(canvasRef.current);
    } finally {
      setCapturing(false);
    }
  };

  const saveGallery = async () => {
    if (!uri) return false;
    try {
      if (Platform.OS !== 'web') {
        const permission = await MediaLibrary.requestPermissionsAsync(true);
        if (!permission.granted) {
          flash('Allow photo access to download');
          return false;
        }
      }
      const photo = await capturePhoto();
      if (Platform.OS === 'web') {
        const link = document.createElement('a');
        link.href = photo;
        link.download = 'esogram-story.jpg';
        link.click();
      } else {
        await MediaLibrary.saveToLibraryAsync(photo);
      }
      flash('Saved to your gallery');
      return true;
    } catch {
      flash('Could not save the story. Try again.');
      return false;
    }
  };

  /**
   * Posts the story. `target` is the pill that was tapped: the photo pill posts
   * to everyone, the green star pill posts to Close Friends only.
   */
  const publish = async (mode: 'story' | 'send', target: 'everyone' | 'close_friends' = audience) => {
    if (!uri || busy) {
      flash('Add a photo or a video first');
      return;
    }
    setBusy(true);
    setAudience(target);
    let result: Awaited<ReturnType<typeof addStory>>;
    try {
      result = await addStory({
        kind,
        image: isVideo ? undefined : uri,
        video: isVideo ? uri : undefined,
        durationMs,
        audience: target,
        stickers,
        texts,
        drawings,
        filter: activeFilter?.name ?? 'Original',
        filterIntensity,
        effect: STORY_EFFECTS[effectIndex] ?? 'None',
        music: music ?? undefined,
        photoScale: !isVideo && photoScale !== 1 ? photoScale : undefined,
        photoX: !isVideo ? photoPosition.x : undefined,
        photoY: !isVideo ? photoPosition.y : undefined,
        // The viewer plays the story at the mix set here.
        videoVolume,
        musicVolume,
      });
    } catch (problem) {
      // A failed share must never close the editor: keep the canvas and say why.
      setBusy(false);
      flash(problem instanceof Error ? problem.message : 'Could not share your story. Try again.');
      return;
    }
    if (result.status === 'failed') {
      setBusy(false);
      flash(result.message);
      return;
    }
    if (settings?.saveToGallery && !isVideo) await saveGallery();
    setBusy(false);

    if (mode === 'send') {
      setSendOpen(true);
      return;
    }
    // Home first, then the toast, so the new red-yellow ring is on screen.
    goReplace('/home');
    setTimeout(() => flash(result.status === 'review' ? 'Your story is under review' : result.status === 'local' ? 'Story saved on this device' : target === 'close_friends' ? 'Shared to Close Friends' : 'Your story was shared'), 300);
  };

  const shareWithCloseFriends = () => {
    if (busy) return;
    if (closeFriends.length === 0) { go('/settings/close-friends/add'); return; }
    void publish('story', 'close_friends');
  };

  const hasStoryEdits = Boolean(texts.length || stickers.length || drawings.length || music || effectIndex || photoScale !== 1 || photoPosition.x || photoPosition.y || (activeFilter && activeFilter.id !== 'original'));
  const sendTo = async (person: SharePerson) => {
    if (busy || sendingRef.current || !guardRestrictedAction('dm')) return;
    if (!isApiConfigured) { flash('Connect to send a photo.'); return; }
    if (isVideo) { flash('Sending video stories in messages is not available yet.'); return; }
    if (!person.id || person.username === me || blocked.includes(person.username)) return;
    sendingRef.current = true;
    setBusy(true);
    const requestId = shareRequestIds.current[person.id] ?? `storyphoto-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    shareRequestIds.current[person.id] = requestId;
    try {
      const threadId = await sendStoryPhotoMessage({ uri, recipientId: person.id, requestId }, {
        supportsBlocks: supportsMessageBlocks,
        openThread,
        prepare: async () => capturePhoto(),
        upload: (image) => uploadMessageFile(image, 'story-photo.jpg', 'image/jpeg'),
        send: (thread, key, id) => postThreadMedia(thread, key, 'photo', undefined, undefined, id),
      });
      delete shareRequestIds.current[person.id];
      setSendOpen(false);
      flash('Photo sent');
      void useDmStore.getState().syncThreads()
        .then(() => useDmStore.getState().loadMessages(threadId)).catch(() => {});
    } catch (problem) {
      flash(problem instanceof Error ? problem.message : 'Could not send the photo. Try again.');
    } finally {
      sendingRef.current = false;
      setBusy(false);
    }
  };
  const recipientQuery = sendQuery.trim().toLowerCase();
  const recipients = [...Object.values(users), ...searchPeople].filter((person, index, list) =>
    person.username !== me && !blocked.includes(person.username) &&
    (!recipientQuery || person.username.toLowerCase().includes(recipientQuery) || person.displayName.toLowerCase().includes(recipientQuery)) &&
    list.findIndex((item) => item.username === person.username) === index
  );

  const saveDraft = async (destination: 'drafts' | 'back' = 'drafts') => {
    if (!uri) {
      flash('Nothing to save yet');
      return;
    }
    if (busy) return;
    setSavingDraft(true);
    setBusy(true);
    try {
    const savedUri = await copyDraftMedia(uri, kind);
    await addDraft({
      uri: savedUri,
      kind,
      durationMs,
      caption: texts[0]?.text,
      texts, stickers, drawings,
      filterId: activeFilter?.id,
      filterIntensity,
      effect: STORY_EFFECTS[effectIndex] ?? 'None',
      music: music ?? undefined,
      videoVolume, musicVolume, audience,
      photoScale: !isVideo && photoScale !== 1 ? photoScale : undefined,
      photoX: !isVideo ? photoPosition.x : undefined,
      photoY: !isVideo ? photoPosition.y : undefined,
      itemCount: texts.length + stickers.length + drawings.length,
    });
    flash('Draft saved');
    if (destination === 'back') goBack('/story/camera');
    else go('/story/drafts');
    } catch {
      flash('Could not save the draft. Check your storage and try again.');
    } finally {
      setSavingDraft(false);
      setBusy(false);
    }
  };

  const requestClose = () => {
    if (busy) return;
    if (hasStoryEdits) setDiscardOpen(true);
    else goBack('/story/camera');
  };

  useFocusEffect(useCallback(() => {
    if (tool !== null || filtersOpen || moreOpen || sendOpen || closeSheet || discardOpen) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy) return true;
      if (hasStoryEdits) setDiscardOpen(true);
      else goBack('/story/camera');
      return true;
    });
    return () => back.remove();
  }, [tool, filtersOpen, moreOpen, sendOpen, closeSheet, discardOpen, busy, hasStoryEdits]));

  const drawDot = (point: { x: number; y: number }, color: string, size: number, key: string) => (
    <View
      key={key}
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: point.x * width - size / 2,
        top: point.y * height - size / 2,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
      }}
    />
  );

  return (
    <View style={styles.screen}>
      <View style={[styles.canvas, { width, height, marginTop: insets.top }]}>
      <View ref={canvasRef} collapsable={false} style={StyleSheet.absoluteFill}>
      {/* Media, with the live filter on it. */}
      {uri ? (
        <GestureDetector gesture={photoGesture}>
          <View style={[StyleSheet.absoluteFill, filterStyle(filterParams)]} collapsable={false}>
            <StoryMedia
              story={{ ...previewStory, photoScale, photoX: photoPosition.x, photoY: photoPosition.y }}
              paused={tool === 'text' || tool === 'draw'}
              volume={videoVolume}
              muted={videoVolume <= 0}
              loop
            />
          </View>
        </GestureDetector>
      ) : (
        <View style={styles.mediaEmpty}>
          <Ionicons name="image-outline" size={44} color={STORY.muted} />
          <Text style={styles.mediaEmptyText}>No photo yet. Go back and take one.</Text>
        </View>
      )}

      {/* Filter layers and the effect tint. */}
      <FilterOverlay params={filterParams} />
      {effectIndex > 0 ? (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: effectColor(effectIndex), opacity: 0.14 }]}
        />
      ) : null}

      {/* Draw layer. */}
      {drawings.map((stroke) =>
        stroke.points.map((point, index) => drawDot(point, stroke.color, stroke.width, `${stroke.id}-${index}`))
      )}
      {currentStroke.map((point, index) => drawDot(point, brush, brushWidth, `current-${index}`))}

      {/* Text layers: drag to move, pinch to resize. */}
      {texts.map((layer) => (
        <DraggableText
          key={layer.id}
          layer={layer}
          width={width}
          height={height}
          selected={!capturing && selectedTextId === layer.id}
          onSelect={() => setSelectedTextId(layer.id)}
          onArm={() => setArmed({ kind: 'text', id: layer.id, name: 'text' })}
          onDrop={(x, y) => dropLayer('text', layer.id, x, y)}
          onEdit={() => openText(layer)}
          onChange={(patch) =>
            setTexts((list) => list.map((item) => (item.id === layer.id ? { ...item, ...patch } : item)))
          }
        />
      ))}

      {/* Sticker previews: drag to place. They become live in the viewer. */}
      {stickers.map((sticker) =>
        sticker.type === 'question' ? (
          <DraggableQuestionSticker
            capturing={capturing}
            key={sticker.id}
            sticker={sticker}
            width={width}
            height={height}
            onMove={(x, y) =>
              setStickers((list) => list.map((item) => (item.id === sticker.id ? { ...item, x, y } : item)))
            }
            onScale={(scale) =>
              setStickers((list) =>
                list.map((item) => (item.id === sticker.id && item.type === 'question' ? { ...item, scale } : item))
              )
            }
            onArm={() => setArmed({ kind: 'sticker', id: sticker.id, name: 'Question sticker' })}
            onDrop={(x, y) => dropLayer('sticker', sticker.id, x, y)}
            onEdit={() =>
              go(
                `/create/story/question?uri=${encodeURIComponent(uri)}` +
                  `&questionId=${encodeURIComponent(sticker.id)}` +
                  `&questionText=${encodeURIComponent(sticker.question)}` +
                  `&stickerColor=${encodeURIComponent(sticker.color ?? 'gradient')}`
              )
            }
          />
        ) : sticker.type === 'poll' ? (
          <DraggablePollSticker
            capturing={capturing}
            key={sticker.id}
            sticker={sticker}
            width={width}
            height={height}
            onMove={(x, y) =>
              setStickers((list) => list.map((item) => (item.id === sticker.id ? { ...item, x, y } : item)))
            }
            onScale={(scale) =>
              setStickers((list) =>
                list.map((item) => (item.id === sticker.id && item.type === 'poll' ? { ...item, scale } : item))
              )
            }
            onArm={() => setArmed({ kind: 'sticker', id: sticker.id, name: 'Poll sticker' })}
            onDrop={(x, y) => dropLayer('sticker', sticker.id, x, y)}
            onEdit={() =>
              go(
                `/create/story/poll?uri=${encodeURIComponent(uri)}&pollId=${encodeURIComponent(sticker.id)}` +
                  `&question=${encodeURIComponent(sticker.question)}` +
                  `&option1=${encodeURIComponent(sticker.options[0]?.label ?? 'Yes')}` +
                  `&option2=${encodeURIComponent(sticker.options[1]?.label ?? 'No')}`
              )
            }
          />
        ) : sticker.type === 'quiz' ? (
          <DraggableStickerCard
            capturing={capturing}
            key={sticker.id}
            sticker={sticker}
            width={width}
            height={height}
            label={`Quiz sticker: ${sticker.question}`}
            onMove={(x, y) => setStickers((list) => list.map((item) => (item.id === sticker.id ? { ...item, x, y } : item)))}
            onScale={(scale) =>
              setStickers((list) =>
                list.map((item) => (item.id === sticker.id && item.type === 'quiz' ? { ...item, scale } : item))
              )
            }
            onArm={() => setArmed({ kind: 'sticker', id: sticker.id, name: 'Quiz sticker' })}
            onDrop={(x, y) => dropLayer('sticker', sticker.id, x, y)}
            onEdit={() => openQuiz()}
          >
            <QuizSticker
              question={sticker.question}
              options={sticker.options.map((option) => option.label)}
              correctIndex={
                sticker.correctIndex ??
                Math.max(0, sticker.options.findIndex((option) => option.id === sticker.answerId))
              }
              preview
            />
          </DraggableStickerCard>
        ) : sticker.type === 'slider' ? (
          <DraggableStickerCard
            capturing={capturing}
            key={sticker.id}
            sticker={sticker}
            width={width}
            height={height}
            label={`Emoji slider: ${sticker.question ?? 'How do you like this'}`}
            onMove={(x, y) => setStickers((list) => list.map((item) => (item.id === sticker.id ? { ...item, x, y } : item)))}
            onScale={(scale) =>
              setStickers((list) =>
                list.map((item) => (item.id === sticker.id && item.type === 'slider' ? { ...item, scale } : item))
              )
            }
            onArm={() => setArmed({ kind: 'sticker', id: sticker.id, name: 'Emoji Slider sticker' })}
            onDrop={(x, y) => dropLayer('sticker', sticker.id, x, y)}
            onEdit={() => openSlider()}
          >
            <EmojiSliderSticker
              question={sticker.question ?? 'How do you like this'}
              emoji={sticker.emoji}
              preview
            />
          </DraggableStickerCard>
        ) : sticker.type === 'music' ? (
          <DraggableStickerCard
            capturing={capturing}
            key={sticker.id}
            sticker={sticker}
            width={width}
            height={height}
            label={`Music sticker: ${sticker.title}`}
            onMove={(x, y) => setStickers((list) => list.map((item) => (item.id === sticker.id ? { ...item, x, y } : item)))}
            onScale={(scale) =>
              setStickers((list) =>
                list.map((item) => (item.id === sticker.id && item.type === 'music' ? { ...item, scale } : item))
              )
            }
            onArm={() => setArmed({ kind: 'sticker', id: sticker.id, name: 'Music sticker' })}
            onDrop={(x, y) => dropLayer('sticker', sticker.id, x, y)}
            onEdit={() => openMusicSticker()}
          >
            <MusicSticker
              title={sticker.title}
              artist={sticker.artist}
              cover={sticker.cover}
              lyrics={sticker.lyrics}
              startTime={sticker.startTime}
              duration={sticker.duration}
              preview
            />
          </DraggableStickerCard>
        ) : sticker.type === 'countdown' ? (
          <DraggableStickerCard
            capturing={capturing}
            key={sticker.id}
            sticker={sticker}
            width={width}
            height={height}
            label={`Countdown sticker: ${sticker.title}`}
            onMove={(x, y) => setStickers((list) => list.map((item) => (item.id === sticker.id ? { ...item, x, y } : item)))}
            onScale={(scale) =>
              setStickers((list) =>
                list.map((item) => (item.id === sticker.id && item.type === 'countdown' ? { ...item, scale } : item))
              )
            }
            onArm={() => setArmed({ kind: 'sticker', id: sticker.id, name: 'Countdown sticker' })}
            onDrop={(x, y) => dropLayer('sticker', sticker.id, x, y)}
            onEdit={() => openCountdown()}
          >
            <CountdownSticker
              title={sticker.title}
              targetDate={sticker.endsAt}
              color={sticker.color}
              preview
            />
          </DraggableStickerCard>
        ) : sticker.type === 'link' ? (
          <DraggableStickerCard
            capturing={capturing}
            key={sticker.id}
            sticker={sticker}
            width={width}
            height={height}
            label={`Link sticker: ${sticker.label}`}
            onMove={(x, y) => setStickers((list) => list.map((item) => (item.id === sticker.id ? { ...item, x, y } : item)))}
            onScale={(scale) =>
              setStickers((list) =>
                list.map((item) => (item.id === sticker.id && item.type === 'link' ? { ...item, scale } : item))
              )
            }
            onArm={() => setArmed({ kind: 'sticker', id: sticker.id, name: 'Link sticker' })}
            onDrop={(x, y) => dropLayer('sticker', sticker.id, x, y)}
            onEdit={() => openLink()}
          >
            <LinkSticker text={sticker.label} url={sticker.url} preview compact />
          </DraggableStickerCard>
        ) : sticker.type === 'gif' && sticker.url ? (
          <GifSticker
            key={sticker.id}
            gif={{
              id: sticker.gifId ?? sticker.id,
              title: sticker.label,
              username: '',
              rating: 'g',
              isSticker: true,
              isFavorite: false,
              isRecent: false,
              images: {
                fixed_width: { url: sticker.url },
                original: { url: sticker.url },
                preview_gif: { url: sticker.url },
                downsized: { url: sticker.url },
              },
            }}
            x={sticker.x}
            y={sticker.y}
            scale={sticker.scale ?? 1}
            rotation={sticker.rotation ?? 0}
            width={width}
            height={height}
            selected={!capturing && selectedGifId === sticker.id}
            onSelect={() => setSelectedGifId(sticker.id)}
            onDragStart={() => setArmed({ kind: 'sticker', id: sticker.id, name: 'GIF sticker' })}
            onDragEnd={(x, y) => dropLayer('sticker', sticker.id, x, y)}
            onDragCancel={() => setArmed(null)}
            onChange={(next) =>
              setStickers((list) =>
                list.map((item) => (item.id === sticker.id ? { ...item, ...next } : item))
              )
            }
            onRemove={() => {
              setStickers((list) => list.filter((item) => item.id !== sticker.id));
              setSelectedGifId(null);
            }}
          />
        ) : (
          <DraggableSticker
            capturing={capturing}
            key={sticker.id}
            sticker={sticker}
            width={width}
            height={height}
            onArm={() => setArmed({ kind: 'sticker', id: sticker.id, name: `${sticker.type} sticker` })}
            onDrop={(x, y) => dropLayer('sticker', sticker.id, x, y)}
            onScale={(scale) => setStickers((list) => list.map((item) => item.id === sticker.id ? { ...item, scale } : item))}
            onMove={(x, y) =>
              setStickers((list) => list.map((item) => (item.id === sticker.id ? { ...item, x, y } : item)))
            }
          />
        )
      )}

      </View>
      {/* GIPHY picker: a 70% sheet, so the story stays behind it. */}
      <GiphyPickerSheet
        visible={gifSheet}
        mode="story"
        initialTab="stickers"
        onClose={() => setGifSheet(false)}
        onPick={addGifSticker}
      />

      {/* Draw mode overlay captures the gestures above the rest. */}
      {tool === 'draw' ? (
        <View style={styles.drawLayer} pointerEvents="box-none">
          <View style={StyleSheet.absoluteFill} {...drawPan.panHandlers} />
          <View style={[styles.drawToolbar, { top: 62 }]}>
            {BRUSHES.map((color) => (
              <Pressable
                key={color}
                onPress={() => {
                  setBrush(color);
                  setEraser(false);
                }}
                style={[
                  styles.brushDot,
                  { backgroundColor: color },
                  brush === color && !eraser && styles.brushActive,
                ]}
                accessibilityLabel={`Brush ${color}`}
              />
            ))}
            <Pressable
              onPress={() => setBrushWidth((value) => (value === 6 ? 12 : value === 12 ? 20 : 6))}
              style={styles.drawChip}
              accessibilityLabel="Brush size"
            >
              <Text style={styles.drawChipText}>{brushWidth}px</Text>
            </Pressable>
            <Pressable
              onPress={() => setEraser((value) => !value)}
              style={[styles.drawChip, eraser && styles.drawChipActive]}
              accessibilityLabel="Eraser"
            >
              <Ionicons name="backspace-outline" size={16} color={eraser ? '#000000' : '#FFFFFF'} />
            </Pressable>
            <Pressable
              onPress={() => setDrawings((list) => list.slice(0, -1))}
              style={styles.drawChip}
              accessibilityLabel="Undo stroke"
            >
              <Ionicons name="arrow-undo" size={16} color="#FFFFFF" />
            </Pressable>
            <Pressable onPress={() => setTool(null)} style={[styles.drawChip, styles.drawDone]}>
              <Text style={styles.drawChipText}>Done</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Back and editing tools sit above the story. */}
      {!controlsHidden && tool !== 'text' && !filtersOpen ? (
        <View style={[styles.top, { paddingTop: 8 }]}>
          <TopButton icon="chevron-back" label="Close story editor" onPress={requestClose} />
          <View style={styles.topSpacer} />
          {tool === null ? <>
            <TopButton symbol="Aa" label="Text" onPress={() => openText()} />
            <TopButton icon="happy-outline" label="Stickers" onPress={() => setTool('sticker')} />
            <TopButton icon="sparkles" label="Effects" onPress={() => setFiltersOpen(true)} />
          </> : null}
          <TopButton icon="ellipsis-horizontal" label="More tools" onPress={() => setMoreOpen(true)} />
        </View>
      ) : null}
      {tool !== 'text' && filtersOpen ? (
        <View style={styles.effectsTop}>
          <Pressable onPress={() => { applyFilter('original', 1); setFiltersOpen(false); }} style={styles.effectsDone}
            accessibilityRole="button" accessibilityLabel="Remove effect">
            <Ionicons name="close" size={24} color={STORY.text} />
          </Pressable>
          <Pressable onPress={() => setFiltersOpen(false)} style={styles.effectsDone}
            accessibilityRole="button" accessibilityLabel="Done selecting effects">
            <Text style={styles.effectsDoneText}>Done</Text>
          </Pressable>
        </View>
      ) : null}
      {/* Music chip. */}
      {music && !filtersOpen && tool !== 'text' ? (
        <Pressable onPress={() => setTool('music')} style={[styles.musicChip, { top: 62 }]}>
          <Ionicons name="musical-note" size={14} color="#FFFFFF" />
          <Text style={styles.musicChipText} numberOfLines={1}>
            {music.title} · {music.artist}
          </Text>
        </Pressable>
      ) : null}

      {/* Drag a layer onto the trash, or tap it for accessibility. */}
      {armed && tool !== 'text' && !filtersOpen ? (
        <View style={styles.deleteBar} pointerEvents="box-none">
          <Pressable
            onPress={deleteArmed}
            style={styles.deleteChip}
            accessibilityRole="button"
            accessibilityLabel={`Delete the ${armed.name}`}>
            <Ionicons name="trash-outline" size={15} color="#FFFFFF" />
            <Text style={styles.deleteChipText} numberOfLines={1}>Drop to delete</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Effects: the filters as a strip along the bottom, over the story. */}
      {filtersOpen ? (
        <View style={styles.filtersBar}>
          {activeFilter && activeFilter.id !== 'original' ? (
            <IntensitySlider value={filterIntensity} onChange={setFilterIntensity} surface="story" />
          ) : null}
          <StoryEffectCarousel
            filters={filterList}
            selectedId={activeFilter?.id ?? 'original'}
            intensity={filterIntensity}
            thumbUri={uri || FILTER_SAMPLE_MEDIA}
            onSelect={(filter) => applyFilter(filter.id)}
            onLongPress={(filter) => void useFilterStore.getState().toggleFavorite(filter.id)}
            onCreate={() => {
              setTool(null);
              go(`/filters/create?uri=${encodeURIComponent(uri || FILTER_SAMPLE_MEDIA)}`);
            }}
          />
        </View>
      ) : null}

      {/* Bottom bar: Your story, Close Friends, and the white Send circle. */}
      {!controlsHidden && !filtersOpen && tool !== 'text' ? <View style={[styles.bottom, { paddingBottom: 16 }]}>
        {audience === 'close_friends' ? (
          <View style={styles.closeBanner}>
            <Ionicons name="star" size={16} color="#FFFFFF" />
            <View style={styles.closeBannerText}>
              <Text style={styles.closeBannerTitle}>{"You're sharing this story with Close Friends only"}</Text>
              <Text style={styles.closeBannerNote}>Stories disappear after 24 hours</Text>
            </View>
          </View>
        ) : null}
        <View style={styles.bottomRow}>
          <Pressable
            onPress={() => {
              setAudience('everyone');
              // The left pill posts the story (video or photo) straight to the
              // story board; the upload then shows "Sharing…" until it lands.
              void publish('story', 'everyone');
            }}
            disabled={busy}
            style={[styles.storyPill, busy ? styles.storyPillBusy : null]}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy, busy }}
            accessibilityLabel={busy ? 'Sharing your story' : 'Post to your story'}>
            {/* The photo when there is one, else a neutral person icon. */}
            {busy ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <View style={styles.storyAvatar}><Avatar source={users[me]?.avatar} name={me || 'You'} size={24} /></View>
            )}
            <Text style={styles.pillText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {busy ? 'Sharing…' : 'Your story'}
            </Text>
          </Pressable>

          <Pressable
            onPress={shareWithCloseFriends}
            disabled={busy}
            style={[styles.storyPill, audience === 'close_friends' ? styles.storyPillClose : null]}
            accessibilityRole="button"
            accessibilityState={{ selected: audience === 'close_friends', disabled: busy }}
            accessibilityLabel="Post to Close Friends only">
            <View style={styles.closeStar}><Ionicons name="star" size={16} color={STORY.text} /></View>
            <Text style={[styles.pillText, audience === 'close_friends' ? styles.pillTextClose : null]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              Close Friends
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setSendOpen(true)}
            disabled={busy}
            style={styles.sendCircle}
            accessibilityRole="button"
            accessibilityLabel="Send to">
            <Ionicons name="chevron-forward" size={22} color="#000000" />
          </Pressable>
        </View>
      </View> : null}

      {/* The upload runs before the story is on the board. Say so, so a tap on
          "Your story" never looks like it did nothing. */}
      {busy ? (
        <View style={styles.busyOverlay} pointerEvents="auto">
          <View style={styles.busyCard}>
            <ActivityIndicator color="#FFFFFF" />
            <Text style={styles.busyText}>
              {savingDraft ? 'Saving draft…' : sendingRef.current ? 'Sending photo…' : isVideo ? 'Sharing your video to your story…' : 'Sharing your story…'}
            </Text>
          </View>
        </View>
      ) : null}

      {tool === 'text' ? <StoryTextComposer draft={textDraft} onChange={(patch) => setTextDraft((current) => ({ ...current, ...patch }))}
        onDone={addText} onCancel={() => { Keyboard.dismiss(); setTool(null); setEditingTextId(null); }}
        onTag={(type) => { addText(); setTagPicker(type); }} showLocation={showLocationSticker}
        visibleHeight={Platform.OS === 'android' ? Math.min(height, Math.max(1, window.height - insets.top)) : undefined} /> : null}
      </View>
      {music ? (
        <StorySoundtrack
          trackId={music.id}
          playing={tool === null && !busy && !moreOpen && !sendOpen}
          volume={musicVolume}
        />
      ) : null}
      {tagPicker ? <StoryTagPicker type={tagPicker} onClose={() => setTagPicker(null)} onPick={(result) => {
        setStickers((list) => [...list, tagPicker === 'mention'
          ? { id: newId('mention'), type: 'mention', x: 0.5, y: 0.6, username: result.id }
          : { id: newId('location'), type: 'location', x: 0.5, y: 0.6, locationId: result.id, name: result.name }]);
        setTagPicker(null);
        flash('Sticker added');
      }} /> : null}
      {/* The one sheet, switched by `tool`. */}
      <Modal
        visible={tool !== null && tool !== 'draw' && tool !== 'effect' && tool !== 'text'}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setTool(null);
          setConfigType(null);
        }}
      >
        <Pressable
          style={styles.sheetBackdrop}
          onPress={() => {
            setTool(null);
            setConfigType(null);
          }}
        />
        <View
          style={[
            styles.sheet,
            {
              paddingBottom: keyboardHeight > 0 ? 12 : insets.bottom + 16,
              maxHeight: Math.max(220, Math.min(height * 0.72, height - keyboardHeight - insets.top - 16)),
              marginBottom: keyboardHeight,
            },
          ]}>
          <View style={styles.handle} />

          {tool === 'sticker' && !configType ? (
            <ScrollView contentContainerStyle={styles.sheetContent}>
              <Text style={styles.sheetTitle}>Stickers</Text>
              <View style={styles.stickerGrid}>
                {STICKER_SHEET_TYPES.filter((type) => type !== 'location' || showLocationSticker).map((type) => (
                  <Pressable
                    key={type}
                    onPress={() => openSticker(type)}
                    style={styles.stickerCell}
                    accessibilityRole="button"
                    accessibilityLabel={`Add a ${STICKER_LABELS[type]} sticker`}
                  >
                    <Text style={styles.stickerEmoji}>{stickerEmoji(type)}</Text>
                    <Text style={styles.stickerName}>{STICKER_LABELS[type]}</Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
          ) : null}

          {tool === 'sticker' && configType ? (
            <ScrollView contentContainerStyle={styles.sheetContent}>
              <Pressable onPress={() => setConfigType(null)} style={styles.backRow}>
                <Ionicons name="chevron-back" size={18} color={STORY.text} />
                <Text style={styles.backText}>All stickers</Text>
              </Pressable>
              <Text style={styles.sheetTitle}>{STICKER_LABELS[configType]}</Text>
              <ConfigForm
                type={configType}
                config={config}
                users={Object.keys(users)}
                onChange={(patch) => setConfig((value) => ({ ...value, ...patch }))}
              />
              <Pressable onPress={addConfiguredSticker} style={styles.primary}>
                <Text style={styles.primaryText}>Add sticker</Text>
              </Pressable>
            </ScrollView>
          ) : null}

          {tool === 'music' ? (
            <View style={styles.volumeBlock}>
              <Text style={styles.volumeTitle}>Volume</Text>
              {isVideo ? (
                <IntensitySlider
                  label="Video volume"
                  value={videoVolume}
                  onChange={setVideoVolume}
                  surface="story"
                />
              ) : null}
              <IntensitySlider
                label="Music volume"
                value={musicVolume}
                onChange={setMusicVolume}
                surface="story"
              />
              <Text style={styles.volumeHint}>
                {isVideo ? 'Drag to lower the video sound and raise the music.' : 'Drag to set the music level.'}
              </Text>
            </View>
          ) : null}

          {tool === 'music' ? (
            <StoryMusicPicker selected={music?.id} onSelect={(track) => {
              setMusic(track);
              setTool(null);
              setConfigType(null);
            }} onRemove={() => setMusic(null)} />
          ) : null}

          {tool === 'filter' ? (
            <View style={styles.filterPanel}>
              <Text style={styles.sheetTitle}>Filter</Text>
              {activeFilter && activeFilter.id !== 'original' ? (
                <IntensitySlider
                  value={filterIntensity}
                  onChange={setFilterIntensity}
                  surface="story"
                />
              ) : null}
              <FilterTray
                filters={filterList}
                selectedId={activeFilter?.id ?? 'original'}
                intensity={filterIntensity}
                thumbUri={uri || FILTER_SAMPLE_MEDIA}
                surface="story"
                onSelect={(filter) => applyFilter(filter.id)}
                onLongPress={(filter) => void useFilterStore.getState().toggleFavorite(filter.id)}
                onCreate={() => {
                  setTool(null);
                  go(`/filters/create?uri=${encodeURIComponent(uri || FILTER_SAMPLE_MEDIA)}`);
                }}
              />
            </View>
          ) : null}

          {tool !== 'draw' ? (
            <Pressable
              onPress={() => {
                setTool(null);
                setConfigType(null);
              }}
              style={styles.cancel}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          ) : null}
        </View>
      </Modal>

      <Modal visible={discardOpen} transparent animationType="fade" onRequestClose={() => setDiscardOpen(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setDiscardOpen(false)} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <Text style={styles.sheetTitle}>Save your changes?</Text>
          <Pressable style={styles.personRow} accessibilityRole="button" onPress={() => { setDiscardOpen(false); goBack('/story/camera'); }}><Text style={styles.personName}>Discard</Text></Pressable>
          <Pressable style={styles.personRow} accessibilityRole="button" onPress={() => { setDiscardOpen(false); saveDraft('back'); }}><Text style={styles.personName}>Save draft</Text></Pressable>
          <Pressable style={styles.cancel} accessibilityRole="button" onPress={() => setDiscardOpen(false)}><Text style={styles.cancelText}>Cancel</Text></Pressable>
        </View>
      </Modal>

      {/* Send a flattened copy privately, or publish to a story audience. */}
      <Modal visible={sendOpen} transparent animationType="slide" onRequestClose={() => { if (!busy) setSendOpen(false); }}>
        <Pressable style={styles.sheetBackdrop} onPress={() => { if (!busy) setSendOpen(false); }} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>Send to</Text>
          <Pressable style={styles.personRow} disabled={busy} accessibilityRole="button" accessibilityLabel="Share to your story"
            onPress={() => { setSendOpen(false); void publish('story', 'everyone'); }}>
            <Avatar source={users[me]?.avatar} name={me || 'You'} size={36} /><Text style={styles.personName}>Your story</Text>
          </Pressable>
          <Pressable style={styles.personRow} disabled={busy} accessibilityRole="button" accessibilityLabel="Share to Close Friends"
            onPress={() => { setSendOpen(false); shareWithCloseFriends(); }}>
            <View style={styles.closeStar}><Ionicons name="star" size={16} color={STORY.text} /></View><Text style={styles.personName}>Close Friends</Text>
          </Pressable>
          <Text style={styles.shareNote}>{isVideo
            ? 'Sending video stories in messages is not available yet.'
            : 'Send an image of this story in a chat. Music and interactive stickers will not play.'}</Text>
          <TextInput value={sendQuery} onChangeText={setSendQuery} placeholder="Search people"
            placeholderTextColor={STORY.muted} style={styles.inputSmall} accessibilityLabel="Search people" autoCapitalize="none" />
          {searchFailed ? <Text style={styles.shareNote}>Could not search people. Try again.</Text> : null}
          <ScrollView style={styles.shareList} keyboardShouldPersistTaps="handled">
            {recipients.map((person) => (
              <Pressable
                key={person.username}
                onPress={() => void sendTo(person)}
                disabled={busy}
                style={styles.personRow}
                accessibilityRole="button"
                accessibilityLabel={`Send photo to ${person.username}`}
              >
                <Avatar source={person.avatar} name={person.username} size={40} />
                <Text style={styles.personName}>{person.username}</Text>
                <Ionicons name="paper-plane-outline" size={18} color={STORY.text} />
              </Pressable>
            ))}
            {!recipients.length ? <Text style={styles.shareNote}>Search for someone to send to.</Text> : null}
          </ScrollView>
          <Pressable disabled={busy} onPress={() => setSendOpen(false)} style={styles.cancel}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      </Modal>

      {/* Close Friends: the list from settings, the banner, and the share. */}
      <Modal visible={closeSheet} transparent animationType="slide" onRequestClose={() => setCloseSheet(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setCloseSheet(false)} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.handle} />
          <View style={styles.closeSheetHead}>
            <Ionicons name="star" size={18} color="#1DB954" />
            <Text style={styles.sheetTitle}>Close Friends</Text>
          </View>
          <Text style={styles.closeSheetNote}>
            {closeFriends.length === 0
              ? 'Your Close Friends list is empty. Add people, then only they see this story. It stays out of your public tray and disappears after 24 hours.'
              : `${closeFriends.length} ${closeFriends.length === 1 ? 'person sees' : 'people see'} this story. It stays out of your public tray and disappears after 24 hours.`}
          </Text>
          {closeFriends.length > 0 ? (
            <ScrollView style={styles.closeSheetList} keyboardShouldPersistTaps="handled">
              {closeFriends.map((handle) => (
                <View key={handle} style={styles.personRow}>
                  <Avatar source={users[handle]?.avatar} name={handle} size={36} />
                  <Text style={styles.personName}>@{handle}</Text>
                  <Ionicons name="star" size={14} color="#1DB954" />
                </View>
              ))}
            </ScrollView>
          ) : null}
          <Pressable
            onPress={() => {
              setCloseSheet(false);
              go('/settings/close-friends');
            }}
            style={styles.outline}
            accessibilityRole="button"
            accessibilityLabel="Edit your Close Friends list">
            <Text style={styles.outlineText}>Edit Close Friends</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setCloseSheet(false);
              void publish('story', 'close_friends');
            }}
            style={styles.closeShareButton}
            accessibilityRole="button"
            accessibilityLabel="Share with Close Friends only">
            <Ionicons name="star" size={16} color="#FFFFFF" />
            <Text style={styles.closeShareText}>Share with Close Friends only</Text>
          </Pressable>
          <Pressable onPress={() => setCloseSheet(false)} style={styles.cancel}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      </Modal>

      {/* The "…" circle: draw, save, download, discard. */}
      <Modal visible={moreOpen} transparent animationType="slide" onRequestClose={() => setMoreOpen(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setMoreOpen(false)} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>More</Text>
          <Pressable onPress={() => { setMoreOpen(false); setTool('music'); }} style={styles.personRow}
            accessibilityRole="button" accessibilityLabel="Add music">
            <Ionicons name="musical-notes" size={18} color={STORY.text} />
            <Text style={styles.personName}>Music</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setMoreOpen(false);
              setTool('draw');
            }}
            style={styles.personRow}
            accessibilityRole="button"
            accessibilityLabel="Draw on the story">
            <Ionicons name="brush-outline" size={18} color={STORY.text} />
            <Text style={styles.personName}>Draw</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setMoreOpen(false);
              saveDraft();
            }}
            style={styles.personRow}
            accessibilityRole="button"
            accessibilityLabel="Save this story as a draft">
            <Ionicons name="save-outline" size={18} color={STORY.text} />
            <Text style={styles.personName}>Save draft</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setMoreOpen(false);
              void saveGallery();
            }}
            style={styles.personRow}
            accessibilityRole="button"
            accessibilityLabel="Save to device">
            <Ionicons name="download-outline" size={18} color={STORY.text} />
            <Text style={styles.personName}>Save to device</Text>
          </Pressable>
          <Pressable onPress={() => { setMoreOpen(false); go('/story/privacy-settings'); }} style={styles.personRow}
            accessibilityRole="button" accessibilityLabel="Story settings">
            <Ionicons name="settings-outline" size={18} color={STORY.text} />
            <Text style={styles.personName}>Story settings</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setMoreOpen(false);
              goBack('/story/camera');
            }}
            style={styles.personRow}
            accessibilityRole="button"
            accessibilityLabel="Discard this story">
            <Ionicons name="trash-outline" size={18} color="#FF3040" />
            <Text style={[styles.personName, { color: '#FF3040' }]}>Discard</Text>
          </Pressable>
          <Pressable onPress={() => setMoreOpen(false)} style={styles.cancel}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

/**
 * One circle in the top bar: 44 x 44, black at 35 %, white icon.
 * `symbol` draws a short word (Aa) where an icon is not as clear.
 */
function TopButton({
  icon,
  symbol,
  label,
  active,
  onPress,
}: {
  icon?: ComponentProps<typeof Ionicons>['name'];
  symbol?: string;
  label: string;
  active?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.topButton, active && styles.topButtonActive]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: Boolean(active) }}>
      {symbol ? (
        <Text style={styles.aaText}>{symbol}</Text>
      ) : (
        <Ionicons name={icon ?? 'ellipse'} size={20} color="#FFFFFF" />
      )}
    </Pressable>
  );
}

/* A text layer: drag with one finger, pinch with two. */
function DraggableText({
  layer,
  width,
  height,
  selected,
  onSelect,
  onArm,
  onDrop,
  onEdit,
  onChange,
}: {
  layer: StoryTextLayer;
  width: number;
  height: number;
  selected: boolean;
  onSelect: () => void;
  onArm: () => void;
  onDrop: (x: number, y: number) => void;
  onEdit: () => void;
  onChange: (patch: Partial<StoryTextLayer>) => void;
}) {
  const current = useRef({ layer, width, height, selected, onSelect, onArm, onDrop, onEdit, onChange });
  current.current = { layer, width, height, selected, onSelect, onArm, onDrop, onEdit, onChange };
  const origin = useRef({ x: layer.x, y: layer.y, size: layer.size });
  const touchStart = useRef({ x: 0, y: 0 });
  const gesture = useMemo(() => Gesture.Race(
    Gesture.Pinch().runOnJS(true)
      .onStart(() => { origin.current = current.current.layer; current.current.onSelect(); })
      .onUpdate(({ scale }) => current.current.onChange({ size: Math.round(clamp(origin.current.size * scale, 14, 64)) })),
    Gesture.Pan().maxPointers(1).minDistance(3).runOnJS(true)
      .onBegin(({ absoluteX, absoluteY }) => {
        origin.current = current.current.layer;
        touchStart.current = { x: absoluteX, y: absoluteY };
      })
      .onStart(() => {
        current.current.onSelect();
        current.current.onArm();
      })
      .onUpdate(({ absoluteX, absoluteY }) => {
        const { width, height, onChange } = current.current;
        onChange({
          x: clamp(origin.current.x + (absoluteX - touchStart.current.x) / width, 0.04, 0.96),
          y: clamp(origin.current.y + (absoluteY - touchStart.current.y) / height, 0.04, 0.96),
        });
      }).onEnd(({ absoluteX, absoluteY }) => {
        const { width, height, onDrop } = current.current;
        onDrop(clamp(origin.current.x + (absoluteX - touchStart.current.x) / width, 0.04, 0.96),
          clamp(origin.current.y + (absoluteY - touchStart.current.y) / height, 0.04, 0.96));
      }).onFinalize((_event, success) => { if (!success) current.current.onDrop(-1, -1); }),
    Gesture.Tap().runOnJS(true).onEnd((_event, success) => { if (success) { if (current.current.selected) current.current.onEdit(); else current.current.onSelect(); } }),
  ), []);

  return (
    <GestureDetector gesture={gesture}>
    <View accessibilityLabel={`Story text: ${layer.text}`} collapsable={false}
      style={[
        styles.textLayer,
        {
          left: `${layer.x * 100}%` as `${number}%`,
          top: `${layer.y * 100}%` as `${number}%`,
        },
      ]}
    >
      <StoryText layer={layer} />
      {selected ? <View style={styles.textSelected} pointerEvents="none" /> : null}
    </View>
    </GestureDetector>
  );
}

/*
 * The question card on the editor canvas: drag, pinch to resize, tap to edit.
 * It shares the gesture code of the poll card.
 */
function DraggableQuestionSticker({
  capturing,
  sticker,
  width,
  height,
  onMove,
  onScale,
  onEdit,
  onArm,
  onDrop,
}: {
  capturing: boolean;
  sticker: Extract<StorySticker, { type: 'question' }>;
  width: number;
  height: number;
  onMove: (x: number, y: number) => void;
  onScale: (scale: number) => void;
  onEdit: () => void;
  onArm?: () => void;
  onDrop: (x: number, y: number) => void;
}) {
  const [position, setPosition] = useState({ x: sticker.x, y: sticker.y });
  const [scale, setScale] = useState(sticker.scale ?? 1);
  const live = useRef({ x: sticker.x, y: sticker.y, scale: sticker.scale ?? 1 });
  const origin = useRef({ x: sticker.x, y: sticker.y });
  const pinch = useRef<{ distance: number; scale: number } | null>(null);
  const moved = useRef(false);
  const dragged = useRef(false);
  const wasPinching = useRef(false);
  const startedAt = useRef(0);
  const callbacks = useRef({ onMove, onScale, onEdit, onArm, onDrop, width, height });
  callbacks.current = { onMove, onScale, onEdit, onArm, onDrop, width, height };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          origin.current = { x: live.current.x, y: live.current.y };
          moved.current = false;
          dragged.current = false;
          wasPinching.current = false;
          startedAt.current = Date.now();
          const touches = event.nativeEvent.touches;
          pinch.current = touches.length >= 2
            ? { distance: touchDistance(touches), scale: live.current.scale }
            : null;
        },
        onPanResponderMove: (event, gesture) => {
          const touches = event.nativeEvent.touches;
          if (touches.length >= 2) {
            if (dragged.current) callbacks.current.onDrop(-1, -1);
            dragged.current = false;
            wasPinching.current = true;
            const distance = touchDistance(touches);
            if (!pinch.current) pinch.current = { distance, scale: live.current.scale };
            const next = clamp(pinch.current.scale * (distance / Math.max(1, pinch.current.distance)), 0.6, 2);
            live.current.scale = next;
            setScale(next);
            moved.current = true;
            return;
          }
          if (wasPinching.current) return;
          pinch.current = null;
          if (Math.abs(gesture.dx) + Math.abs(gesture.dy) > 3) {
            moved.current = true;
            dragged.current = true;
            callbacks.current.onArm?.();
          }
          const x = clamp(origin.current.x + gesture.dx / Math.max(1, callbacks.current.width), 0.15, 0.85);
          const y = clamp(origin.current.y + gesture.dy / Math.max(1, callbacks.current.height), 0.12, 0.88);
          live.current.x = x;
          live.current.y = y;
          setPosition({ x, y });
        },
        onPanResponderRelease: (_event, gesture) => {
          const tapped =
            !moved.current &&
            Date.now() - startedAt.current < 400 &&
            Math.abs(gesture.dx) < 6 &&
            Math.abs(gesture.dy) < 6;
          callbacks.current.onMove(live.current.x, live.current.y);
          callbacks.current.onScale(live.current.scale);
          if (dragged.current) callbacks.current.onDrop(live.current.x, live.current.y);
          pinch.current = null;
          if (tapped) callbacks.current.onEdit();
        },
        onPanResponderTerminate: () => { if (dragged.current) callbacks.current.onDrop(-1, -1); },
      }),
    []
  );

  return (
    <View
      style={[
        styles.pollAnchor,
        {
          left: `${position.x * 100}%` as `${number}%`,
          top: `${position.y * 100}%` as `${number}%`,
          transform: [{ translateX: '-50%' }, { translateY: '-50%' }, { scale }],
        },
      ]}
      {...pan.panHandlers}
      accessibilityLabel={`Question sticker: ${sticker.question}`}
    >
      <QuestionSticker
        title="Ask me anything"
        question={sticker.question}
        color={sticker.color}
        preview
      />
      {!capturing ? <View style={styles.pollEdit} pointerEvents="none">
        <Ionicons name="create-outline" size={12} color="#000000" />
        <Text style={styles.pollEditText}>Tap to edit</Text>
      </View> : null}
    </View>
  );
}

/*
 * The quiz, emoji slider, music, countdown and link cards share this wrapper:
 * drag with one finger, pinch with two to resize, tap to open its screen again.
 */
function DraggableStickerCard({
  capturing,
  sticker,
  width,
  height,
  label,
  onMove,
  onScale,
  onEdit,
  onArm,
  onDrop,
  children,
}: {
  capturing: boolean;
  sticker: Extract<StorySticker, { type: 'quiz' | 'slider' | 'music' | 'countdown' | 'link' }>;
  width: number;
  height: number;
  label: string;
  onMove: (x: number, y: number) => void;
  onScale: (scale: number) => void;
  onEdit: () => void;
  onArm?: () => void;
  onDrop: (x: number, y: number) => void;
  children: ReactNode;
}) {
  const [position, setPosition] = useState({ x: sticker.x, y: sticker.y });
  const [scale, setScale] = useState(sticker.scale ?? 1);
  const live = useRef({ x: sticker.x, y: sticker.y, scale: sticker.scale ?? 1 });
  const origin = useRef({ x: sticker.x, y: sticker.y });
  const pinch = useRef<{ distance: number; scale: number } | null>(null);
  const moved = useRef(false);
  const dragged = useRef(false);
  const wasPinching = useRef(false);
  const startedAt = useRef(0);
  const callbacks = useRef({ onMove, onScale, onEdit, onArm, onDrop, width, height });
  callbacks.current = { onMove, onScale, onEdit, onArm, onDrop, width, height };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          origin.current = { x: live.current.x, y: live.current.y };
          moved.current = false;
          dragged.current = false;
          wasPinching.current = false;
          startedAt.current = Date.now();
          const touches = event.nativeEvent.touches;
          pinch.current = touches.length >= 2
            ? { distance: touchDistance(touches), scale: live.current.scale }
            : null;
        },
        onPanResponderMove: (event, gesture) => {
          const touches = event.nativeEvent.touches;
          if (touches.length >= 2) {
            if (dragged.current) callbacks.current.onDrop(-1, -1);
            dragged.current = false;
            wasPinching.current = true;
            const distance = touchDistance(touches);
            if (!pinch.current) pinch.current = { distance, scale: live.current.scale };
            const next = clamp(pinch.current.scale * (distance / Math.max(1, pinch.current.distance)), 0.6, 2);
            live.current.scale = next;
            setScale(next);
            moved.current = true;
            return;
          }
          if (wasPinching.current) return;
          pinch.current = null;
          if (Math.abs(gesture.dx) + Math.abs(gesture.dy) > 3) {
            moved.current = true;
            dragged.current = true;
            callbacks.current.onArm?.();
          }
          const x = clamp(origin.current.x + gesture.dx / Math.max(1, callbacks.current.width), 0.15, 0.85);
          const y = clamp(origin.current.y + gesture.dy / Math.max(1, callbacks.current.height), 0.12, 0.88);
          live.current.x = x;
          live.current.y = y;
          setPosition({ x, y });
        },
        onPanResponderRelease: (_event, gesture) => {
          const tapped =
            !moved.current &&
            Date.now() - startedAt.current < 400 &&
            Math.abs(gesture.dx) < 6 &&
            Math.abs(gesture.dy) < 6;
          callbacks.current.onMove(live.current.x, live.current.y);
          callbacks.current.onScale(live.current.scale);
          if (dragged.current) callbacks.current.onDrop(live.current.x, live.current.y);
          pinch.current = null;
          if (tapped) callbacks.current.onEdit();
        },
        onPanResponderTerminate: () => { if (dragged.current) callbacks.current.onDrop(-1, -1); },
      }),
    []
  );

  return (
    <View
      style={[
        styles.pollAnchor,
        {
          left: `${position.x * 100}%` as `${number}%`,
          top: `${position.y * 100}%` as `${number}%`,
          transform: [{ translateX: '-50%' }, { translateY: '-50%' }, { scale }],
        },
      ]}
      {...pan.panHandlers}
      accessibilityLabel={label}
    >
      {children}
      {!capturing ? <View style={styles.pollEdit} pointerEvents="none">
        <Ionicons name="create-outline" size={12} color="#000000" />
        <Text style={styles.pollEditText}>Tap to edit</Text>
      </View> : null}
    </View>
  );
}

/*
 * The poll card on the editor canvas: drag with one finger, pinch with two to
 * resize, tap to open Create Poll again.
 */
function DraggablePollSticker({
  capturing,
  sticker,
  width,
  height,
  onMove,
  onScale,
  onEdit,
  onArm,
  onDrop,
}: {
  capturing: boolean;
  sticker: Extract<StorySticker, { type: 'poll' }>;
  width: number;
  height: number;
  onMove: (x: number, y: number) => void;
  onScale: (scale: number) => void;
  onEdit: () => void;
  onArm?: () => void;
  onDrop: (x: number, y: number) => void;
}) {
  const [position, setPosition] = useState({ x: sticker.x, y: sticker.y });
  const [scale, setScale] = useState(sticker.scale ?? 1);
  const live = useRef({ x: sticker.x, y: sticker.y, scale: sticker.scale ?? 1 });
  const origin = useRef({ x: sticker.x, y: sticker.y });
  const pinch = useRef<{ distance: number; scale: number } | null>(null);
  const moved = useRef(false);
  const dragged = useRef(false);
  const wasPinching = useRef(false);
  const startedAt = useRef(0);
  const callbacks = useRef({ onMove, onScale, onEdit, onArm, onDrop, width, height });
  callbacks.current = { onMove, onScale, onEdit, onArm, onDrop, width, height };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          origin.current = { x: live.current.x, y: live.current.y };
          moved.current = false;
          dragged.current = false;
          wasPinching.current = false;
          startedAt.current = Date.now();
          const touches = event.nativeEvent.touches;
          pinch.current = touches.length >= 2
            ? { distance: touchDistance(touches), scale: live.current.scale }
            : null;
        },
        onPanResponderMove: (event, gesture) => {
          const touches = event.nativeEvent.touches;
          // Two fingers: the distance between them sets the size.
          if (touches.length >= 2) {
            if (dragged.current) callbacks.current.onDrop(-1, -1);
            dragged.current = false;
            wasPinching.current = true;
            const distance = touchDistance(touches);
            if (!pinch.current) pinch.current = { distance, scale: live.current.scale };
            const next = clamp(pinch.current.scale * (distance / Math.max(1, pinch.current.distance)), 0.6, 2);
            live.current.scale = next;
            setScale(next);
            moved.current = true;
            return;
          }
          if (wasPinching.current) return;
          pinch.current = null;
          if (Math.abs(gesture.dx) + Math.abs(gesture.dy) > 3) {
            moved.current = true;
            dragged.current = true;
            callbacks.current.onArm?.();
          }
          const x = clamp(origin.current.x + gesture.dx / Math.max(1, callbacks.current.width), 0.15, 0.85);
          const y = clamp(origin.current.y + gesture.dy / Math.max(1, callbacks.current.height), 0.12, 0.88);
          live.current.x = x;
          live.current.y = y;
          setPosition({ x, y });
        },
        onPanResponderRelease: (_event, gesture) => {
          const tapped =
            !moved.current &&
            Date.now() - startedAt.current < 400 &&
            Math.abs(gesture.dx) < 6 &&
            Math.abs(gesture.dy) < 6;
          callbacks.current.onMove(live.current.x, live.current.y);
          callbacks.current.onScale(live.current.scale);
          if (dragged.current) callbacks.current.onDrop(live.current.x, live.current.y);
          pinch.current = null;
          if (tapped) callbacks.current.onEdit();
        },
        onPanResponderTerminate: () => { if (dragged.current) callbacks.current.onDrop(-1, -1); },
      }),
    []
  );

  return (
    <View
      style={[
        styles.pollAnchor,
        {
          left: `${position.x * 100}%` as `${number}%`,
          top: `${position.y * 100}%` as `${number}%`,
          transform: [{ translateX: '-50%' }, { translateY: '-50%' }, { scale }],
        },
      ]}
      {...pan.panHandlers}
      accessibilityLabel={`Poll sticker: ${sticker.question}`}
    >
      <PollSticker
        question={sticker.question}
        option1={sticker.options[0]?.label ?? 'Yes'}
        option2={sticker.options[1]?.label ?? 'No'}
        preview
      />
      {!capturing ? <View style={styles.pollEdit} pointerEvents="none">
        <Ionicons name="create-outline" size={12} color="#000000" />
        <Text style={styles.pollEditText}>Tap to edit</Text>
      </View> : null}
    </View>
  );
}

/** Distance between the first two fingers, for the pinch. */
function touchDistance(touches: { pageX: number; pageY: number }[]): number {
  if (touches.length < 2) return 0;
  return Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
}

/* A sticker placeholder in the editor; the viewer owns the live version. */
function DraggableSticker({
  capturing,
  sticker,
  width,
  height,
  onMove,
  onArm,
  onDrop,
  onScale,
}: {
  capturing: boolean;
  sticker: StorySticker;
  width: number;
  height: number;
  onMove: (x: number, y: number) => void;
  onArm?: () => void;
  onDrop: (x: number, y: number) => void;
  onScale: (scale: number) => void;
}) {
  const [position, setPosition] = useState({ x: sticker.x, y: sticker.y });
  const [scale, setScale] = useState(sticker.scale ?? 1);
  const live = useRef({ x: sticker.x, y: sticker.y, scale: sticker.scale ?? 1 });
  const origin = useRef({ x: sticker.x, y: sticker.y, scale: sticker.scale ?? 1 });
  const pinch = useRef<number | null>(null);
  const dragged = useRef(false);
  const wasPinching = useRef(false);
  const callbacks = useRef({ onMove, onArm, onDrop, onScale, width, height });
  callbacks.current = { onMove, onArm, onDrop, onScale, width, height };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          origin.current = { ...live.current };
          pinch.current = null;
          dragged.current = false;
          wasPinching.current = false;
        },
        onPanResponderMove: (event, gesture) => {
          const touches = event.nativeEvent.touches;
          if (touches.length >= 2) {
            if (dragged.current) callbacks.current.onDrop(-1, -1);
            dragged.current = false;
            wasPinching.current = true;
            const distance = touchDistance(touches);
            if (pinch.current === null) pinch.current = distance;
            live.current.scale = clamp(origin.current.scale * distance / Math.max(1, pinch.current), 0.6, 2);
            setScale(live.current.scale);
            return;
          }
          if (wasPinching.current) return;
          if (Math.abs(gesture.dx) + Math.abs(gesture.dy) > 3) {
            dragged.current = true;
            callbacks.current.onArm?.();
          }
          live.current.x = clamp(origin.current.x + gesture.dx / callbacks.current.width, 0.04, 0.96);
          live.current.y = clamp(origin.current.y + gesture.dy / callbacks.current.height, 0.04, 0.96);
          setPosition({ x: live.current.x, y: live.current.y });
        },
        onPanResponderRelease: () => {
          callbacks.current.onMove(live.current.x, live.current.y);
          callbacks.current.onScale(live.current.scale);
          if (dragged.current) callbacks.current.onDrop(live.current.x, live.current.y);
        },
        onPanResponderTerminate: () => { if (dragged.current) callbacks.current.onDrop(-1, -1); },
      }),
    []
  );

  return (
    <View
      style={[
        styles.stickerPreview,
        {
          left: `${position.x * 100}%` as `${number}%`,
          top: `${position.y * 100}%` as `${number}%`,
          transform: [{ translateX: '-50%' }, { translateY: '-50%' }, { scale }],
        },
      ]}
      {...pan.panHandlers}
    >
      <Text style={styles.stickerPreviewText} numberOfLines={2}>
        {stickerPreview(sticker)}
      </Text>
      {!capturing ? <View style={styles.stickerHandle} pointerEvents="none">
        <Ionicons name="move" size={11} color="#000000" />
      </View> : null}
    </View>
  );
}

function stickerEmoji(type: string) {
  return DEFAULTS[type]?.emoji ?? '✨';
}

function stickerPreview(sticker: StorySticker): string {
  switch (sticker.type) {
    case 'poll':
      return `📊 ${sticker.question}`;
    case 'quiz':
      return `❓ ${sticker.question}`;
    case 'question':
      return `💬 ${sticker.question}`;
    case 'slider':
      return `${sticker.emoji} slider`;
    case 'mention':
      return `@${sticker.username}`;
    case 'location':
      return `📍 ${sticker.name}`;
    case 'hashtag':
      return `#${sticker.tag}`;
    case 'link':
      return `🔗 ${sticker.label}`;
    case 'music':
      return `🎧 ${sticker.title}`;
    case 'countdown':
      return `⏳ ${sticker.title}`;
    default:
      return `${sticker.emoji} ${sticker.label}`;
  }
}

function effectColor(index: number) {
  const colors = ['transparent', '#FFC478', '#FFFFFF', '#508CFF', '#FFA050', '#78B4FF'];
  return colors[index % colors.length];
}

function ConfigForm({
  type,
  config,
  users,
  onChange,
}: {
  type: (typeof STICKER_TYPES)[number];
  config: StickerDefaults;
  users: string[];
  onChange: (patch: Partial<StickerDefaults>) => void;
}) {
  if (type === 'mention') {
    return (
      <>
        <Text style={styles.fieldLabel}>Choose an account</Text>
        <View style={styles.chipRow}>
          {users.map((username) => (
            <Pressable
              key={username}
              onPress={() => onChange({ a: username })}
              style={[styles.choiceChip, config.a === username && styles.choiceActive]}
            >
              <Text style={[styles.choiceText, config.a === username && styles.choiceTextActive]}>@{username}</Text>
            </Pressable>
          ))}
        </View>
      </>
    );
  }

  if (type === 'quiz') {
    return (
      <>
        <Text style={styles.fieldLabel}>Question</Text>
        <TextInput value={config.a} onChangeText={(a) => onChange({ a })} style={styles.inputSmall} placeholderTextColor={STORY.muted} />
        <Text style={styles.fieldLabel}>Options</Text>
        <TextInput value={config.b} onChangeText={(b) => onChange({ b })} style={styles.inputSmall} placeholder="Option 1" placeholderTextColor={STORY.muted} />
        <TextInput value={config.c} onChangeText={(c) => onChange({ c })} style={styles.inputSmall} placeholder="Option 2" placeholderTextColor={STORY.muted} />
        <Text style={styles.fieldLabel}>Correct answer</Text>
        <View style={styles.chipRow}>
          {[0, 1].map((index) => (
            <Pressable
              key={index}
              onPress={() => onChange({ correct: index })}
              style={[styles.choiceChip, config.correct === index && styles.choiceActive]}
            >
              <Text style={[styles.choiceText, config.correct === index && styles.choiceTextActive]}>
                Option {index + 1}
              </Text>
            </Pressable>
          ))}
        </View>
      </>
    );
  }

  if (type === 'poll') {
    return (
      <>
        <Text style={styles.fieldLabel}>Question</Text>
        <TextInput value={config.a} onChangeText={(a) => onChange({ a })} style={styles.inputSmall} placeholderTextColor={STORY.muted} />
        <Text style={styles.fieldLabel}>Options</Text>
        <TextInput value={config.b} onChangeText={(b) => onChange({ b })} style={styles.inputSmall} placeholder="Yes" placeholderTextColor={STORY.muted} />
        <TextInput value={config.c} onChangeText={(c) => onChange({ c })} style={styles.inputSmall} placeholder="No" placeholderTextColor={STORY.muted} />
      </>
    );
  }

  if (type === 'slider' || type === 'gif') {
    return (
      <>
        <Text style={styles.fieldLabel}>{type === 'slider' ? 'Emoji' : 'Sticker emoji'}</Text>
        <View style={styles.chipRow}>
          {['🔥', '😍', '😂', '🌮', '✨', '💛', '🎉', '🍕'].map((emoji) => (
            <Pressable
              key={emoji}
              onPress={() => onChange({ a: emoji })}
              style={[styles.choiceChip, config.a === emoji && styles.choiceActive]}
            >
              <Text style={styles.emojiChip}>{emoji}</Text>
            </Pressable>
          ))}
        </View>
        {type === 'gif' ? (
          <>
            <Text style={styles.fieldLabel}>Label</Text>
            <TextInput value={config.b} onChangeText={(b) => onChange({ b })} style={styles.inputSmall} placeholder="GIF" placeholderTextColor={STORY.muted} />
          </>
        ) : null}
      </>
    );
  }

  if (type === 'link') {
    return (
      <>
        <Text style={styles.fieldLabel}>URL</Text>
        <TextInput
          value={config.a}
          onChangeText={(a) => onChange({ a })}
          style={styles.inputSmall}
          autoCapitalize="none"
          keyboardType="url"
          placeholder="https://…"
          placeholderTextColor={STORY.muted}
        />
        <Text style={styles.fieldLabel}>Label</Text>
        <TextInput value={config.b} onChangeText={(b) => onChange({ b })} style={styles.inputSmall} placeholder="Open link" placeholderTextColor={STORY.muted} />
      </>
    );
  }

  return (
    <>
      <Text style={styles.fieldLabel}>
        {type === 'location' ? 'Place name' : type === 'hashtag' ? 'Hashtag' : type === 'countdown' ? 'Title' : 'Text'}
      </Text>
      <TextInput
        value={config.a}
        onChangeText={(a) => onChange({ a })}
        style={styles.inputSmall}
        placeholder={type === 'hashtag' ? 'travel' : 'Type here'}
        placeholderTextColor={STORY.muted}
        autoCapitalize={type === 'hashtag' ? 'none' : 'sentences'}
      />
      {type === 'location' ? (
        <>
          <Text style={styles.fieldLabel}>Location id</Text>
          <TextInput
            value={config.b}
            onChangeText={(b) => onChange({ b })}
            style={styles.inputSmall}
            autoCapitalize="none"
            placeholder="kyoto"
            placeholderTextColor={STORY.muted}
          />
        </>
      ) : null}
    </>
  );
}


const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', backgroundColor: '#000000' },
  canvas: { overflow: 'hidden', borderRadius: 18, backgroundColor: '#000000' },
  mediaEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  mediaEmptyText: { color: STORY.muted, fontSize: 14 },
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  topSpacer: { flex: 1 },
  topButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(18,18,18,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topButtonActive: { backgroundColor: 'rgba(255,255,255,0.22)', borderColor: 'rgba(255,255,255,0.35)' },
  aaText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  effectsTop: { position: 'absolute', top: 4, right: 8, flexDirection: 'row' },
  effectsDone: { minWidth: 64, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  effectsDoneText: { color: STORY.text, fontSize: 16, fontWeight: '700' },
  filtersBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 12,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  storyPillBusy: { opacity: 0.85 },
  busyOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  busyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.82)',
  },
  busyText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  storyPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minWidth: 0,
    minHeight: 48,
    paddingHorizontal: 7,
    borderRadius: 24,
    backgroundColor: STORY.sheet,
  },
  storyAvatar: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: STORY.text, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  closeStar: { width: 26, height: 26, borderRadius: 13, backgroundColor: STORY.green, alignItems: 'center', justifyContent: 'center' },
  pillText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  sendCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolRow: { gap: 6, paddingRight: 10 },
  editorTool: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.4)',
    minWidth: 58,
  },
  editorToolText: { color: '#FFFFFF', fontSize: 10, fontWeight: '600' },
  editorToolTextActive: { color: '#000000' },
  musicChip: {
    position: 'absolute',
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: '70%',
  },
  musicChipText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  textLayer: {
    position: 'absolute',
    maxWidth: '80%',
    transform: [{ translateX: '-50%' }, { translateY: '-50%' }],
  },
  textSelected: {
    position: 'absolute',
    top: -6,
    left: '-6%',
    right: '-6%',
    bottom: -6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.8)',
    borderRadius: 6,
  },
  pollAnchor: {
    position: 'absolute',
    alignItems: 'center',
  },
  pollEdit: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pollEditText: { color: '#000000', fontSize: 10, fontWeight: '600' },
  stickerPreview: {
    position: 'absolute',
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.5)',
    paddingHorizontal: 10,
    paddingVertical: 7,
    maxWidth: 230,
    transform: [{ translateX: '-50%' }, { translateY: '-50%' }],
  },
  stickerPreviewText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  stickerHandle: {
    position: 'absolute',
    right: -7,
    top: -7,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawLayer: { ...StyleSheet.absoluteFillObject },
  drawToolbar: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  brushDot: { width: 22, height: 22, borderRadius: 11 },
  brushActive: { borderWidth: 3, borderColor: '#0095F6' },
  drawChip: {
    height: 28,
    minWidth: 28,
    paddingHorizontal: 8,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawChipActive: { backgroundColor: '#FFFFFF' },
  drawDone: { backgroundColor: '#FFFFFF' },
  drawChipText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 14,
    gap: 9,
  },
  storyPillClose: { backgroundColor: '#1DB954' },
  pillTextClose: { color: '#FFFFFF' },
  closeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#1DB954',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
  },
  closeBannerText: { flex: 1 },
  closeBannerTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  closeBannerNote: { color: 'rgba(255,255,255,0.85)', fontSize: 12 },
  closeSheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  closeSheetNote: { color: 'rgba(255,255,255,0.75)', fontSize: 12, lineHeight: 17, textAlign: 'center' },
  closeSheetList: { maxHeight: 200 },
  closeShareButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: '#1DB954',
    marginTop: 8,
  },
  closeShareText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  deleteBar: { position: 'absolute', bottom: 80, left: 0, right: 0, alignItems: 'center' },
  deleteChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    maxWidth: '80%',
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255,48,64,0.92)',
  },
  deleteChipText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  audienceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  audience: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  audienceActive: { backgroundColor: '#FFFFFF' },
  audienceText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  audienceTextActive: { color: '#000000' },
  audienceHint: { color: 'rgba(255,255,255,0.7)', fontSize: 11 },
  quickRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  quickAction: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  quickText: { color: '#FFFFFF', fontSize: 9, fontWeight: '600', textAlign: 'center' },
  publish: {
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 2,
  },
  publishBusy: { opacity: 0.6 },
  publishText: { color: '#000000', fontSize: 15, fontWeight: '800' },
  publishHint: { color: 'rgba(255,255,255,0.55)', fontSize: 10, textAlign: 'center' },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    backgroundColor: STORY.sheet,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 8,
    paddingHorizontal: 16,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#5A5A5A',
  },
  sheetContent: { gap: 10, paddingBottom: 6 },
  sheetTitle: { color: STORY.text, fontSize: 16, fontWeight: '700', textAlign: 'center', paddingVertical: 8 },
  shareNote: { color: STORY.text, fontSize: 13, textAlign: 'center', paddingVertical: 8 },
  shareList: { maxHeight: 280 },
  input: {
    minHeight: 76,
    backgroundColor: STORY.input,
    borderRadius: 10,
    color: '#FFFFFF',
    padding: 12,
    fontSize: 15,
    textAlignVertical: 'top',
  },
  inputSmall: {
    backgroundColor: STORY.input,
    borderRadius: 9,
    color: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  fieldLabel: { color: '#B0B0B0', fontSize: 12, fontWeight: '600' },
  swatchRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: '#4A4A4A' },
  swatchActive: { borderWidth: 3, borderColor: '#FFFFFF' },
  chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  choiceChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: STORY.input,
  },
  choiceActive: { backgroundColor: '#FFFFFF' },
  choiceText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  choiceTextActive: { color: '#000000' },
  emojiChip: { fontSize: 18 },
  primary: { backgroundColor: STORY.blue, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  primaryText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  outline: { borderWidth: 1, borderColor: '#4A4A4A', borderRadius: 10, paddingVertical: 10, alignItems: 'center' },
  outlineText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  stickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
  stickerCell: {
    width: '31%',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: STORY.input,
  },
  stickerEmoji: { fontSize: 22 },
  stickerName: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  backText: { color: '#FFFFFF', fontSize: 13 },
  filterPanel: { paddingTop: 4, paddingBottom: 2 },
  volumeBlock: { gap: 2, paddingTop: 6, paddingBottom: 8 },
  volumeTitle: { color: STORY.text, fontSize: 13, fontWeight: '700', paddingHorizontal: 4 },
  volumeHint: { color: STORY.muted, fontSize: 11, paddingHorizontal: 4 },
  filterRow: { gap: 12, paddingVertical: 6 },
  filterCell: { alignItems: 'center', gap: 5 },
  filterSwatch: { width: 64, height: 64, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  filterName: { color: STORY.muted, fontSize: 11 },
  filterNameActive: { color: '#FFFFFF', fontWeight: '700' },
  effectCell: { width: '47%', paddingVertical: 12, borderRadius: 10, backgroundColor: STORY.input, alignItems: 'center' },
  effectActive: { backgroundColor: '#FFFFFF' },
  effectText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  cancel: { alignItems: 'center', paddingVertical: 12, borderRadius: 10, backgroundColor: STORY.input, marginTop: 8 },
  cancelText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  personName: { flex: 1, color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
});
