/**
 * Create reel — /create/reel (esogram://create/reel)
 *
 * Record (15/30/60/90s) -> edit with music, text, filter effects and a
 * voiceover -> caption (reused /create/caption) -> POST /reels -> /reel/:id.
 */
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useEvent } from 'expo';
import * as ImagePicker from 'expo-image-picker';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useEffect, useMemo, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { GifSticker, type GifStickerTransform } from '@/components/giphy/GifSticker';
import { GiphyPickerSheet } from '@/components/giphy/GiphyPickerSheet';
import { FilterOverlay } from '@/components/filters/FilteredLayer';
import { FilterThumbnail } from '@/components/filters/FilterThumbnail';
import { IntensitySlider } from '@/components/filters/IntensitySlider';
import { TikTokPickerSheet, type PickerAction, type PickerGridItem, type PickerTab } from '@/components/camera/TikTokPickerSheet';
import { FILTER_CATEGORIES, FILTER_SAMPLE_MEDIA } from '@/config/filters';
import { NEUTRAL_PARAMS, filterStyle, scaleParams } from '@/lib/filters';
import { useFilterStore } from '@/store/filterStore';
import { gifPreview, type GiphyGif } from '@/lib/giphy';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { effectById } from '@/lib/reels';
import { useCreateStore } from '@/store/createStore';
import { findPost, useFeedStore } from '@/store/feedStore';
import { useReelsStore } from '@/store/reelsStore';
import { CameraCapture } from '@/components/create/CameraCapture';
import { CreateHeader, PermissionScreen } from '@/components/create/ui';
import { Notice, PrimaryButton, Sheet, useNotice } from '@/components/profile/ui';
import { TrimSlider } from '@/components/TrimSlider';
import { ReelTextLayer } from '@/components/create/ReelTextLayer';
import { VolumeControls } from '@/components/create/VolumeControls';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { getTrackStreamUrl } from '@/lib/audioPlayback';
import {
  REEL_TEXT_COLORS,
  REEL_TEXT_SIZES,
  REEL_TEXT_STYLES,
  createReelText,
  type ReelTextOverlay,
  type ReelTextStyle,
} from '@/lib/reelText';
import { go, goBack } from '@/utils/navigation';

const DURATIONS = [15, 30, 60, 90] as const;

export default function CreateReelScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // An effect page, the audio page or a post's menu can open the camera with
  // part of the reel already chosen.
  const params = useLocalSearchParams<{
    effectId?: string;
    audioId?: string;
    audioName?: string;
    postId?: string;
  }>();
  const effectId = typeof params.effectId === 'string' ? params.effectId : undefined;
  const audioId = typeof params.audioId === 'string' ? params.audioId : undefined;
  const postId = typeof params.postId === 'string' ? params.postId : undefined;
  const effect = effectById(effectId);
  const reels = useReelsStore((state) => state.reels);
  const reelsStatus = useReelsStore((state) => state.status);
  const loadReels = useReelsStore((state) => state.load);
  const audioName = useMemo(() => {
    if (!audioId) return undefined;
    const match = reels.find((item) => item.audio.id === audioId);
    if (match) {
      return match.audio.isOriginal
        ? `Original audio · ${match.audio.artist}`
        : match.audio.name;
    }
    return typeof params.audioName === 'string' ? params.audioName : `Track · ${audioId}`;
  }, [audioId, reels, params.audioName]);

  const setKind = useCreateStore((state) => state.setKind);
  const media = useCreateStore((state) => state.media);
  const setMedia = useCreateStore((state) => state.setMedia);
  const setFilter = useCreateStore((state) => state.setFilter);
  const setCaption = useCreateStore((state) => state.setCaption);
  const clearCreate = useCreateStore((state) => state.clearCreate);
  const music = useCreateStore((state) => state.music);
  const videoVolume = useCreateStore((state) => state.videoVolume);
  const musicVolume = useCreateStore((state) => state.musicVolume);
  const setVideoVolume = useCreateStore((state) => state.setVideoVolume);
  const setMusicVolume = useCreateStore((state) => state.setMusicVolume);

  const [duration, setDuration] = useState<number>(15);
  const [recording, setRecording] = useState(true);
  const [texts, setTexts] = useState<ReelTextOverlay[]>([]);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [textSheet, setTextSheet] = useState(false);
  const [textTarget, setTextTarget] = useState<ReelTextOverlay | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [textStyle, setTextStyle] = useState<ReelTextStyle>('classic');
  const [textColor, setTextColor] = useState('#FFFFFF');
  const [textSize, setTextSize] = useState(32);
  const [trimSheet, setTrimSheet] = useState(false);
  const [volumeSheet, setVolumeSheet] = useState(false);
  const [trim, setTrim] = useState({ start: 0, end: 0 });
  const [coverSheet, setCoverSheet] = useState(false);
  const [coverFrames, setCoverFrames] = useState<{ uri: string; time: number }[]>([]);
  const [coverBusy, setCoverBusy] = useState(false);
  const [muted, setMuted] = useState(true);
  const [paused, setPaused] = useState(false);
  const [previewSize, setPreviewSize] = useState({ width: 0, height: 300 });
  const reelCover = useCreateStore((state) => state.reelCover);
  const setReelCover = useCreateStore((state) => state.setReelCover);
  // GIPHY stickers on the reel preview: drag, pinch, twist.
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const [gifSheet, setGifSheet] = useState(false);
  // The same tray as the story editor, over the reel preview.
  const [filterSheet, setFilterSheet] = useState(false);
  const [reelFilterTab, setReelFilterTab] = useState('trending');
  const [reelFilterQuery, setReelFilterQuery] = useState('');
  const reelFilters = useFilterStore((state) => state.storyFilters);
  const reelSelectedId = useFilterStore((state) => state.selectedFilter);
  const reelIntensity = useFilterStore((state) => state.intensity);
  const reelFilterFavorites = useFilterStore((state) => state.favorites);
  const applyReelFilter = useFilterStore((state) => state.applyFilter);
  const setReelIntensity = useFilterStore((state) => state.setIntensity);
  const toggleReelFilterFavorite = useFilterStore((state) => state.toggleFavorite);
  const activeReelFilter = reelFilters.find((item) => item.id === reelSelectedId) ?? reelFilters[0];
  const reelParams = scaleParams(activeReelFilter?.params ?? NEUTRAL_PARAMS, reelIntensity);
  const [selectedGifId, setSelectedGifId] = useState<string | null>(null);
  const [gifStickers, setGifStickers] = useState<
    ({ gif: GiphyGif; id: string } & GifStickerTransform)[]
  >([]);
  const [voiceSheet, setVoiceSheet] = useState(false);
  const [voiceUri, setVoiceUri] = useState<string | null>(null);
  const [voiceDenied, setVoiceDenied] = useState(false);
  const { notice, show } = useNotice();

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [voiceRecording, setVoiceRecording] = useState(false);

  const preview = media[0];
  const isVideo = preview?.type === 'video';
  const clipDuration = Math.max(1, Number(preview?.duration) || duration);

  // The preview plays the real clip, so a reel is edited against the video and
  // not a still frame. Like Instagram and TikTok it starts muted.
  const player = useVideoPlayer((isVideo ? preview?.uri : null) as VideoSource, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });
  const musicPlayer = useVideoPlayer(null, (instance) => {
    instance.loop = true;
    instance.volume = musicVolume;
  });
  const { status: musicStatus } = useEvent(musicPlayer, 'statusChange', {
    status: musicPlayer.status,
  });
  const focused = useIsFocused();
  const brandFontReady = useBrandFont();
  const musicUrl = music ? getTrackStreamUrl(music) : null;
  const soundtrackLabel = music?.title ?? audioName;

  useEffect(() => {
    player.muted = muted || videoVolume <= 0;
    player.volume = Math.max(0, Math.min(1, videoVolume));
  }, [muted, player, videoVolume]);

  // Load the chosen soundtrack once; a release on unmount is owned by expo-video.
  useEffect(() => {
    if (!musicUrl) {
      try {
        musicPlayer.pause();
      } catch {
        // The track was removed while the editor was closing.
      }
      return;
    }
    try {
      musicPlayer.replace({ uri: musicUrl });
    } catch {
      // A track that cannot load keeps the video silent instead of crashing.
    }
  }, [musicPlayer, musicUrl]);

  useEffect(() => {
    musicPlayer.volume = Math.max(0, Math.min(1, musicVolume));
    musicPlayer.muted = muted || !musicUrl || musicVolume <= 0;
  }, [musicPlayer, musicVolume, muted, musicUrl]);

  // The added music follows the preview: it plays only while this editor is on
  // screen and the preview is not paused. Muted still starts it silently, so
  // unmuting later stays in step with the clip.
  useEffect(() => {
    if (!musicUrl) return;
    try {
      if (focused && !paused) musicPlayer.play();
      else musicPlayer.pause();
    } catch {
      // The player can be gone during a route change; nothing to stop.
    }
  }, [focused, musicPlayer, musicStatus, musicUrl, paused]);

  // Choosing a track returns here: play it at once so the user hears the mix.
  useEffect(() => {
    if (!music?.id) return;
    setMuted(false);
    setPaused(false);
  }, [music?.id]);

  useEffect(() => {
    setTrim((current) =>
      current.end > 0
        ? { start: Math.min(current.start, clipDuration - 1), end: Math.min(current.end, clipDuration) }
        : { start: 0, end: clipDuration }
    );
  }, [clipDuration]);

  // The trim window is the part the editor plays.
  useEffect(() => {
    if (!isVideo) return;
    player.currentTime = trim.start;
  }, [isVideo, player, trim.start]);

  useEffect(() => {
    if (!isVideo) return;
    try {
      if (focused && !paused) player.play();
      else player.pause();
    } catch {
      // The hidden screen or a closing editor may already own the release.
    }
  }, [focused, isVideo, paused, player]);

  useEffect(() => {
    if (!isVideo) return;
    const timer = setInterval(() => {
      const end = trim.end || clipDuration;
      if (focused && !paused && player.currentTime >= end - 0.05) {
        player.currentTime = trim.start;
      }
    }, 250);
    return () => clearInterval(timer);
  }, [clipDuration, focused, isVideo, paused, player, trim]);

  const selectedText = texts.find((item) => item.id === selectedTextId) ?? null;

  const openTextSheet = (overlay: ReelTextOverlay | null) => {
    setTextTarget(overlay);
    setTextDraft(overlay?.text ?? '');
    setTextStyle(overlay?.style ?? 'classic');
    setTextColor(overlay?.color ?? '#FFFFFF');
    setTextSize(overlay?.size ?? 32);
    setTextSheet(true);
  };

  const saveText = () => {
    const value = textDraft.trim();
    if (!value) return;
    if (textTarget) {
      setTexts((list) =>
        list.map((item) =>
          item.id === textTarget.id
            ? { ...item, text: value, style: textStyle, color: textColor, size: textSize }
            : item
        )
      );
    } else {
      const overlay = { ...createReelText(value), style: textStyle, color: textColor, size: textSize };
      setTexts((list) => [...list, overlay]);
      setSelectedTextId(overlay.id);
    }
    setTextSheet(false);
  };

  const removeText = (id: string) => {
    setTexts((list) => list.filter((item) => item.id !== id));
    setSelectedTextId(null);
  };

  const cycleTextStyle = () => {
    if (!selectedText) return;
    const index = REEL_TEXT_STYLES.findIndex((item) => item.id === selectedText.style);
    const next = REEL_TEXT_STYLES[(index + 1) % REEL_TEXT_STYLES.length].id;
    setTexts((list) =>
      list.map((item) => (item.id === selectedText.id ? { ...item, style: next } : item))
    );
  };

  const changeTextSize = (delta: number) => {
    if (!selectedText) return;
    setTexts((list) =>
      list.map((item) =>
        item.id === selectedText.id
          ? { ...item, size: Math.max(REEL_TEXT_SIZES[0], Math.min(REEL_TEXT_SIZES[REEL_TEXT_SIZES.length - 1], item.size + delta)) }
          : item
      )
    );
  };

  // Frames for the cover sheet: six stills across the part of the clip in use.
  const openCoverSheet = async () => {
    setCoverSheet(true);
    if (!isVideo || !preview) return;
    setCoverBusy(true);
    const from = trim.start;
    const to = trim.end || clipDuration;
    const frames: { uri: string; time: number }[] = [];
    for (let index = 0; index < 6; index += 1) {
      const time = from + ((to - from) * index) / 5;
      try {
        const frame = await VideoThumbnails.getThumbnailAsync(preview.uri, {
          time: Math.round(time * 1000),
          quality: 0.6,
        });
        frames.push({ uri: frame.uri, time });
      } catch {
        // A file the platform cannot decode shows the frames it can.
      }
    }
    setCoverFrames(frames);
    setCoverBusy(false);
  };

  useEffect(() => {
    if (media.length) setRecording(false);
  }, [media.length]);

  // The audio page link carries an id; the store holds its display name.
  useEffect(() => {
    if (audioId && reelsStatus === 'idle') void loadReels();
  }, [audioId, reelsStatus, loadReels]);

  // "Create reel from post": the post photo is the first frame. It searches the
  // loaded feed first (a D1 post) and the device's posts second.
  useEffect(() => {
    if (!postId) return;
    const feed = useFeedStore.getState();
    if (feed.status === 'idle') void feed.load();
    const post = findPost(feed.posts, postId);
    const source = post?.image;
    const uri = typeof source === 'string' ? source : (source as { uri?: string } | undefined)?.uri;
    if (!post || !uri) return;
    setKind('reel');
    setMedia([{ uri, type: 'image', width: 1080, height: 1080 }]);
    setCaption(post.caption);
    setRecording(false);
  }, [postId, setKind, setMedia, setCaption]);

  // The effect page's filter is applied after the media, so `setMedia` resetting
  // the filter cannot drop it.
  useEffect(() => {
    const selected = effectById(effectId);
    if (selected) setFilter(selected.createFilter);
  }, [effectId, media.length, setFilter]);

  // The camera is not available on the web build and can be denied on a
  // phone, so a reel can also start from the library.
  const pickFromLibrary = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos', 'images'],
        quality: 0.9,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      setKind('reel');
      setMedia([
        {
          uri: asset.uri,
          type: asset.type === 'video' ? 'video' : 'image',
          width: asset.width ?? 1080,
          height: asset.height ?? 1920,
          duration,
        },
      ]);
      if (audioId && music?.id === audioId) useCreateStore.getState().setMusic(music);
      setRecording(false);
    } catch {
      show('Could not open your photos.');
    }
  };

  const nextHref = useMemo(() => {
    const query = [
      'kind=reel',
      effectId ? `effectId=${encodeURIComponent(effectId)}` : '',
      audioId ? `audioId=${encodeURIComponent(audioId)}` : '',
      audioName ? `audioName=${encodeURIComponent(audioName)}` : '',
    ]
      .filter(Boolean)
      .join('&');
    return `/create/reel/caption?${query}`;
  }, [effectId, audioId, audioName]);

  const startVoice = async () => {
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setVoiceDenied(true);
        return;
      }
      setVoiceDenied(false);
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setVoiceRecording(true);
    } catch {
      show('Could not start the microphone.');
    }
  };

  const stopVoice = async () => {
    try {
      await recorder.stop();
      setVoiceUri(recorder.uri ?? null);
      setVoiceRecording(false);
      setVoiceSheet(false);
      show('Voiceover added');
    } catch {
      setVoiceRecording(false);
    }
  };

  if (recording || !media.length) {
    return (
      <SafeAreaView style={styles.black} edges={['top']}>
        <CreateHeader title="New Reel" onClose={() => goBack('/profile')} />
        <View style={styles.durationRow}>
          {DURATIONS.map((value) => (
            <Pressable
              key={value}
              onPress={() => setDuration(value)}
              style={[styles.durationChip, duration === value ? styles.durationChipActive : null]}
              accessibilityRole="button"
              accessibilityLabel={`Record up to ${value} seconds`}>
              <Text style={[styles.durationText, duration === value ? styles.durationTextActive : null]}>
                {value}s
              </Text>
            </Pressable>
          ))}
        </View>
        <CameraCapture
          mode="video"
          maxDuration={duration}
          onCapture={(captured) => {
            setKind('reel');
            setMedia([{ ...captured, duration }]);
            if (audioId && music?.id === audioId) useCreateStore.getState().setMusic(music);
            setRecording(false);
          }}
        />

        {/* What the effect page or the audio page brought with it. */}
        {effect || soundtrackLabel ? (
          <View style={styles.recordPresets} pointerEvents="none">
            {effect ? (
              <View style={styles.presetChip}>
                <Ionicons name="sparkles" size={11} color="#FFFFFF" />
                <Text style={styles.presetChipText}>{effect.name}</Text>
              </View>
            ) : null}
            {soundtrackLabel ? (
              <View style={styles.presetChip}>
                <Ionicons name="musical-note" size={11} color="#FFFFFF" />
                <Text style={styles.presetChipText} numberOfLines={1}>
                  {soundtrackLabel}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        <Pressable
          onPress={() => void pickFromLibrary()}
          // Above the shutter and its hint, clear of the phone's bottom bar.
          style={[styles.libraryButton, { bottom: 164 + insets.bottom }]}
          accessibilityRole="button"
          accessibilityLabel="Choose a video from photos">
          <Ionicons name="images-outline" size={16} color="#FFFFFF" />
          <Text style={styles.libraryText}>Choose from photos</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const reelFilterThumbSize = Math.max(56, Math.floor((screenWidth - 24 - 18) / 4) - 8);
  const reelFilterCategoryTabs = FILTER_CATEGORIES
    .filter((category) => category.id !== 'ALL' && reelFilters.some((item) => item.category === category.id))
    .map((category) => ({ key: `cat:${category.id}`, label: category.label }));
  const reelFilterTabs: PickerTab[] = [
    { key: 'none', icon: 'ban', accessibilityLabel: 'No filter' },
    { key: 'search', icon: 'search', accessibilityLabel: 'Search filters' },
    { key: 'saved', icon: 'bookmark', accessibilityLabel: 'Saved filters' },
    { key: 'trending', label: 'Trending' },
    ...reelFilterCategoryTabs,
  ];
  const reelFilterNeedle = reelFilterTab === 'search' ? reelFilterQuery.trim().toLowerCase() : '';
  const reelShownFilters = reelFilters.filter((item) => {
    if (reelFilterTab === 'saved') return item.id !== 'original' && reelFilterFavorites.includes(item.id);
    if (reelFilterTab === 'search') {
      if (item.id === 'original') return false;
      return !reelFilterNeedle || item.name.toLowerCase().includes(reelFilterNeedle);
    }
    if (reelFilterTab.startsWith('cat:')) {
      return item.id !== 'original' && item.category === reelFilterTab.slice(4);
    }
    return item.id !== 'original';
  });
  const showReelNoFilter = reelFilterTab !== 'saved' && (reelFilterTab !== 'search' || !reelFilterNeedle
    || 'no filter'.includes(reelFilterNeedle) || 'original'.includes(reelFilterNeedle));
  const reelFilterItems: PickerGridItem[] = [];
  if (showReelNoFilter) {
    reelFilterItems.push({
      key: 'no-effect',
      label: 'No filter',
      selected: (activeReelFilter?.id ?? 'original') === 'original',
      onPress: () => {
        const original = reelFilters.find((item) => item.id === 'original');
        if (original) { applyReelFilter(original.id); setFilter(original.name); }
      },
      thumbnail: (
        <View style={[StyleSheet.absoluteFill, styles.reelFilterThumbCenter]}>
          <FilterThumbnail size={reelFilterThumbSize} borderRadius={10} selectedBorderWidth={0} noFilter />
        </View>
      ),
    });
  }
  for (const item of reelShownFilters) {
    reelFilterItems.push({
      key: `filter:${item.id}`,
      label: item.name,
      selected: activeReelFilter?.id === item.id,
      onPress: () => { applyReelFilter(item.id); setFilter(item.name); },
      thumbnail: (
        <View style={[StyleSheet.absoluteFill, styles.reelFilterThumbCenter]}>
          <FilterThumbnail size={reelFilterThumbSize} borderRadius={10} selectedBorderWidth={0}
            filterParams={scaleParams(item.params, 1)} />
        </View>
      ),
    });
  }
  if (reelFilterTab === 'trending' && (!reelFilterNeedle || 'create filter'.includes(reelFilterNeedle))) {
    reelFilterItems.push({
      key: 'create-filter',
      label: 'Create filter',
      onPress: () => {
        setFilterSheet(false);
        go(`/filters/create?uri=${encodeURIComponent(preview.uri || FILTER_SAMPLE_MEDIA)}`);
      },
      thumbnail: (
        <View style={[StyleSheet.absoluteFill, styles.reelFilterCreate]}>
          <Ionicons name="add" size={28} color="#FFFFFF" />
        </View>
      ),
    });
  }
  const getReelFilterActions = (item: PickerGridItem): PickerAction[] => {
    if (!item.key.startsWith('filter:')) return [];
    const id = item.key.slice('filter:'.length);
    const saved = reelFilterFavorites.includes(id);
    return [{
      key: 'save',
      label: saved ? 'Remove from Saved' : 'Save',
      icon: 'bookmark-outline',
      onPress: () => { void toggleReelFilterFavorite(id); },
    }];
  };
  const reelFilterTopOverlay = activeReelFilter && activeReelFilter.id !== 'original' ? (
    <View style={styles.reelFilterTop}>
      <Text style={styles.reelFilterTopName} numberOfLines={1}>{activeReelFilter.name}</Text>
      <IntensitySlider value={reelIntensity} onChange={setReelIntensity} surface="story" />
    </View>
  ) : null;
  const changeReelFilterTab = (key: string) => {
    if (key === 'none') {
      const original = reelFilters.find((item) => item.id === 'original');
      if (original) { applyReelFilter(original.id); setFilter(original.name); }
      setReelFilterTab('none');
      return;
    }
    if (key !== 'search') setReelFilterQuery('');
    setReelFilterTab(key);
  };

  return (
    <SafeAreaView style={styles.editScreen} edges={['top', 'bottom']}>
      {/* The editor is dark and the clip fills the page, like the reel player. */}
      <View style={styles.editHeader}>
        <Pressable
          onPress={() => {
            clearCreate();
            setRecording(true);
          }}
          style={styles.editHeaderSide}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color="#FFFFFF" />
        </Pressable>
        <Text
          style={[styles.editHeaderTitle, brandFontReady ? { fontFamily: BRAND_FONT } : null]}
          numberOfLines={1}>
          Edit
        </Text>
        <Pressable
          onPress={() => go(nextHref)}
          style={[styles.editHeaderSide, styles.editHeaderRight]}
          accessibilityRole="button"
          accessibilityLabel="Next">
          <Text style={styles.editHeaderNext}>Next</Text>
        </Pressable>
      </View>

      <View
        style={styles.preview}
        onLayout={(event) =>
          setPreviewSize({
            width: event.nativeEvent.layout.width,
            height: event.nativeEvent.layout.height,
          })
        }>
        <View style={[StyleSheet.absoluteFill, filterStyle(reelParams)]}>
          {isVideo ? (
            <VideoView
              player={player}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              nativeControls={false}
              accessibilityLabel="Reel preview"
            />
          ) : (
            <Image source={{ uri: preview.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          )}
        </View>
        <FilterOverlay params={reelParams} />
        {/* A tap on the video clears the selected text, like the other editors. */}
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => setSelectedTextId(null)}
          accessibilityLabel="Clear selection"
        />
        {texts.map((item) => (
          <ReelTextLayer
            key={item.id}
            overlay={item}
            width={previewSize.width || Math.max(1, screenWidth - 32)}
            height={previewSize.height || 300}
            selected={selectedTextId === item.id}
            onSelect={() => setSelectedTextId(item.id)}
            onChange={(position) =>
              setTexts((list) =>
                list.map((text) =>
                  text.id === item.id ? { ...text, ...position } : text
                )
              )
            }
          />
        ))}
        {gifStickers.map((item) => (
          <GifSticker
            key={item.id}
            gif={item.gif}
            x={item.x}
            y={item.y}
            scale={item.scale}
            rotation={item.rotation}
            width={screenWidth}
            height={screenHeight * 0.42}
            selected={selectedGifId === item.id}
            onSelect={() => setSelectedGifId(item.id)}
            onChange={(next) =>
              setGifStickers((list) =>
                list.map((sticker) => (sticker.id === item.id ? { ...sticker, ...next } : sticker))
              )
            }
            onRemove={() => {
              setGifStickers((list) => list.filter((sticker) => sticker.id !== item.id));
              setSelectedGifId(null);
            }}
          />
        ))}
        <View style={styles.reelBadge}>
          <Ionicons name="videocam" size={12} color="#FFFFFF" />
          <Text style={styles.reelBadgeText}>{duration}s</Text>
        </View>
        {effect || soundtrackLabel ? (
          <View style={styles.chipRow}>
            {effect ? (
              <View style={styles.presetChip}>
                <Ionicons name="sparkles" size={11} color="#FFFFFF" />
                <Text style={styles.presetChipText}>{effect.name}</Text>
              </View>
            ) : null}
            {soundtrackLabel ? (
              <View style={styles.presetChip}>
                <Ionicons name="musical-note" size={11} color="#FFFFFF" />
                <Text style={styles.presetChipText} numberOfLines={1}>
                  {soundtrackLabel}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
        {voiceUri ? (
          <View style={styles.voiceBadge}>
            <Ionicons name="mic" size={12} color="#FFFFFF" />
            <Text style={styles.reelBadgeText}>Voiceover</Text>
          </View>
        ) : null}
        {isVideo ? (
          <>
            <Pressable
              onPress={() => {
                setPaused((value) => {
                  if (value) {
                    player.currentTime = trim.start;
                    player.play();
                  } else {
                    player.pause();
                  }
                  return !value;
                });
              }}
              style={styles.playButton}
              accessibilityRole="button"
              accessibilityLabel={paused ? 'Play preview' : 'Pause preview'}>
              <Ionicons name={paused ? 'play' : 'pause'} size={18} color="#FFFFFF" />
            </Pressable>
            <Pressable
              onPress={() => setMuted((value) => !value)}
              style={styles.muteButton}
              accessibilityRole="button"
              accessibilityLabel={muted ? 'Turn the sound on' : 'Turn the sound off'}>
              <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={15} color="#FFFFFF" />
            </Pressable>
          </>
        ) : null}
      </View>

      <View style={[styles.editFooter, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {selectedText ? (
          <View style={styles.textToolbar}>
            <TextTool dark icon="pencil" label="Edit" onPress={() => openTextSheet(selectedText)} />
            <TextTool dark icon="color-palette-outline" label="Style" onPress={cycleTextStyle} />
            <TextTool dark icon="add" label="Bigger" onPress={() => changeTextSize(4)} />
            <TextTool dark icon="remove" label="Smaller" onPress={() => changeTextSize(-4)} />
            <TextTool dark icon="trash-outline" label="Delete" danger onPress={() => removeText(selectedText.id)} />
          </View>
        ) : null}

        {/* The editor tools, in the order a quick edit needs them. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.toolScroll}
          contentContainerStyle={styles.toolRow}>
          <TextTool dark icon="musical-notes-outline" label="Music" onPress={() => go('/create/add-music')} />
          <TextTool dark icon="options-outline" label="Volume" onPress={() => setVolumeSheet(true)} />
          <TextTool dark icon="text-outline" label="Text" onPress={() => openTextSheet(null)} />
          <TextTool dark icon="image-outline" label="Cover" onPress={() => void openCoverSheet()} />
          <TextTool dark icon="cut-outline" label="Trim" onPress={() => setTrimSheet(true)} />
          <TextTool dark icon="images-outline" label="GIF" onPress={() => setGifSheet(true)} />
          <TextTool dark icon="color-filter-outline" label="Effects" onPress={() => setFilterSheet(true)} />
          <TextTool dark icon="mic-outline" label="Voice" onPress={() => setVoiceSheet(true)} />
        </ScrollView>

      </View>

      <Modal visible={textSheet} transparent animationType="slide" onRequestClose={() => setTextSheet(false)}>
        {/* The keyboard must not cover the field: the sheet rides above it. */}
        <KeyboardAvoidingView
          style={styles.modalRoot}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setTextSheet(false)} accessibilityLabel="Close" />
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: theme.background,
                borderColor: theme.border,
                paddingBottom: 16 + insets.bottom,
              },
            ]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>
              {textTarget ? 'Edit text' : 'Add text'}
            </Text>
            <View style={styles.textSample}>
              <Text
                style={[
                  styles.textSampleValue,
                  brandFontReady ? { fontFamily: BRAND_FONT, fontWeight: 'normal' } : null,
                  { color: textColor, fontSize: Math.min(28, textSize) },
                  textStyle === 'box'
                    ? styles.textSampleBox
                    : textStyle === 'glow'
                      ? { textShadowColor: textColor, textShadowRadius: 12 }
                      : textStyle === 'shadow'
                        ? { textShadowColor: '#000000', textShadowOffset: { width: 2, height: 2 }, textShadowRadius: 1 }
                        : { textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 6 },
                ]}>
                {textDraft || 'Your text'}
              </Text>
            </View>
            <TextInput
              value={textDraft}
              onChangeText={setTextDraft}
              placeholder="Type something…"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
              autoFocus
            />
            <Text style={[styles.sheetLabel, { color: theme.textMuted }]}>Style</Text>
            <View style={styles.optionRow}>
              {REEL_TEXT_STYLES.map((option) => (
                <Pressable
                  key={option.id}
                  onPress={() => setTextStyle(option.id)}
                  style={[
                    styles.optionChip,
                    {
                      borderColor: textStyle === option.id ? theme.accent : theme.border,
                      backgroundColor: textStyle === option.id ? theme.accent : 'transparent',
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${option.name} text style`}>
                  <Text
                    style={{
                      color: textStyle === option.id ? '#FFFFFF' : theme.text,
                      fontSize: 12,
                      fontWeight: '600',
                    }}>
                    {option.name}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={[styles.sheetLabel, { color: theme.textMuted }]}>Colour</Text>
            <View style={styles.optionRow}>
              {REEL_TEXT_COLORS.map((color) => (
                <Pressable
                  key={color}
                  onPress={() => setTextColor(color)}
                  style={[
                    styles.colorDot,
                    {
                      backgroundColor: color,
                      borderColor: textColor === color ? theme.accent : theme.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Text colour ${color}`}
                />
              ))}
            </View>
            <View style={styles.sizeRow}>
              <Text style={[styles.sheetLabel, { color: theme.textMuted }]}>Size</Text>
              <Pressable
                onPress={() => setTextSize((value) => Math.max(REEL_TEXT_SIZES[0], value - 4))}
                style={[styles.sizeButton, { borderColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel="Smaller text">
                <Text style={{ color: theme.text, fontWeight: '700' }}>A-</Text>
              </Pressable>
              <Text style={{ color: theme.text, fontSize: 12, minWidth: 26, textAlign: 'center' }}>
                {textSize}
              </Text>
              <Pressable
                onPress={() => setTextSize((value) => Math.min(REEL_TEXT_SIZES[REEL_TEXT_SIZES.length - 1], value + 4))}
                style={[styles.sizeButton, { borderColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel="Bigger text">
                <Text style={{ color: theme.text, fontWeight: '700' }}>A+</Text>
              </Pressable>
            </View>
            <PrimaryButton label={textTarget ? 'Save text' : 'Add text'} onPress={saveText} />
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={volumeSheet} transparent animationType="slide" onRequestClose={() => setVolumeSheet(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setVolumeSheet(false)} accessibilityLabel="Close" />
          <View
            style={[
              styles.modalSheet,
              { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: 16 + insets.bottom },
            ]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Volume</Text>
            <VolumeControls
              isVideo={Boolean(isVideo)}
              hasMusic={Boolean(music)}
              videoVolume={videoVolume}
              musicVolume={musicVolume}
              onVideoVolume={setVideoVolume}
              onMusicVolume={setMusicVolume}
              hintColor={theme.textMuted}
            />
            <PrimaryButton label="Done" onPress={() => setVolumeSheet(false)} />
          </View>
        </View>
      </Modal>

      <Modal visible={trimSheet} transparent animationType="slide" onRequestClose={() => setTrimSheet(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setTrimSheet(false)} accessibilityLabel="Close" />
          <View
            style={[
              styles.modalSheet,
              { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: 16 + insets.bottom },
            ]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Trim clip</Text>
            <TrimSlider
              duration={clipDuration}
              start={trim.start}
              end={trim.end || clipDuration}
              tokens={{ text: theme.text, muted: theme.textMuted }}
              onChange={(start, end) => setTrim({ start, end })}
            />
            <Text style={[styles.sheetHint, { color: theme.textMuted }]}>
              The editor plays only this part. The uploaded video keeps its full length.
            </Text>
            <PrimaryButton label="Done" onPress={() => setTrimSheet(false)} />
          </View>
        </View>
      </Modal>

      <Modal visible={coverSheet} transparent animationType="slide" onRequestClose={() => setCoverSheet(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setCoverSheet(false)} accessibilityLabel="Close" />
          <View
            style={[
              styles.modalSheet,
              { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: 16 + insets.bottom },
            ]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Choose cover</Text>
            <ScrollView style={styles.coverScroll} contentContainerStyle={{ gap: 10 }}>
            {coverBusy ? (
              <Text style={[styles.sheetHint, { color: theme.textMuted }]}>Reading frames…</Text>
            ) : null}
            {!coverBusy && !coverFrames.length && isVideo ? (
              <Text style={[styles.sheetHint, { color: theme.textMuted }]}>
                This phone cannot show frames from this video.
              </Text>
            ) : null}
            <View style={styles.coverGrid}>
              {!isVideo && preview ? (
                <Pressable
                  onPress={() => {
                    setReelCover(preview.uri);
                    setCoverSheet(false);
                  }}
                  style={styles.coverCell}
                  accessibilityRole="button"
                  accessibilityLabel="Use this picture as the cover">
                  <Image source={{ uri: preview.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                  {reelCover === preview.uri ? (
                    <View style={styles.coverCheck}>
                      <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                    </View>
                  ) : null}
                </Pressable>
              ) : null}
              {coverFrames.map((frame) => (
                <Pressable
                  key={frame.uri}
                  onPress={() => {
                    setReelCover(frame.uri);
                    setCoverSheet(false);
                  }}
                  style={styles.coverCell}
                  accessibilityRole="button"
                  accessibilityLabel={`Cover at ${Math.round(frame.time)} seconds`}>
                  <Image source={{ uri: frame.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                  {reelCover === frame.uri ? (
                    <View style={styles.coverCheck}>
                      <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                    </View>
                  ) : null}
                </Pressable>
              ))}
            </View>
            </ScrollView>
            {reelCover ? (
              <Pressable
                onPress={() => setReelCover(null)}
                accessibilityRole="button"
                accessibilityLabel="Use the first frame">
                <Text style={{ color: theme.danger, fontSize: 13, fontWeight: '600', textAlign: 'center' }}>
                  Use the first frame
                </Text>
              </Pressable>
            ) : null}
            <PrimaryButton label="Done" onPress={() => setCoverSheet(false)} />
          </View>
        </View>
      </Modal>

      <GiphyPickerSheet
        visible={gifSheet}
        mode="reel"
        initialTab="stickers"
        onClose={() => setGifSheet(false)}
        onPick={(gif) => {
          setGifStickers((list) => [
            ...list,
            {
              id: `gif-${Date.now()}`,
              gif: { ...gif, images: { ...gif.images, fixed_width: { ...gif.images.fixed_width, url: gifPreview(gif) } } },
              x: 0.5,
              y: 0.4,
              scale: 1,
              rotation: 0,
            },
          ]);
          setGifSheet(false);
        }}
      />

      <Modal
        visible={filterSheet}
        transparent
        animationType="slide"
        onRequestClose={() => setFilterSheet(false)}>
        <View style={styles.filterSheetWrap}>
          <TikTokPickerSheet
            visible={filterSheet}
            onClose={() => setFilterSheet(false)}
            tabs={reelFilterTabs}
            activeTab={reelFilterTab}
            onTabChange={changeReelFilterTab}
            items={reelFilterItems}
            searchOpen={reelFilterTab === 'search'}
            searchValue={reelFilterQuery}
            onSearchChange={setReelFilterQuery}
            searchPlaceholder="Search filters"
            emptyMessage={reelFilterTab === 'saved' ? 'No saved filters yet. Long-press any filter to save it.' : 'No filters found.'}
            topOverlay={reelFilterTopOverlay}
            getActions={getReelFilterActions}
            testID="reel-filter-sheet"
          />
        </View>
      </Modal>

      <Sheet visible={voiceSheet} onClose={() => setVoiceSheet(false)} title="Voiceover">
        {voiceDenied ? (
          <PermissionScreen
            title="Microphone is off"
            body="Allow microphone access to record a voiceover."
            onRequest={() => void startVoice()}
          />
        ) : (
          <>
            <Text style={[styles.sheetBody, { color: theme.textMuted }]}>
              Your voice plays over the reel. Recording stops when you tap stop.
            </Text>
            <View style={{ height: 12 }} />
            <PrimaryButton
              label={voiceRecording ? 'Stop recording' : 'Start recording'}
              onPress={() => void (voiceRecording ? stopVoice() : startVoice())}
            />
            {voiceUri ? (
              <Text style={[styles.sheetBody, { color: theme.textMuted }]}>Voiceover saved: {voiceUri.split('/').pop()}</Text>
            ) : null}
          </>
        )}
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

function TextTool({
  icon,
  label,
  onPress,
  danger,
  dark = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
  /** White icons and labels, for the dark reel editor. */
  dark?: boolean;
}) {
  const theme = useTheme();
  const brandFontReady = useBrandFont();
  const color = danger ? theme.danger : dark ? '#FFFFFF' : theme.text;
  return (
    <Pressable onPress={onPress} style={styles.tool} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={20} color={color} />
      <Text style={[styles.toolLabel, brandFontReady ? { fontFamily: BRAND_FONT } : null, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  black: { flex: 1, backgroundColor: '#000000' },
  editScreen: { flex: 1, backgroundColor: '#000000' },
  editHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 52 },
  editHeaderSide: { minWidth: 64, minHeight: 48, justifyContent: 'center', paddingHorizontal: 10 },
  editHeaderRight: { alignItems: 'flex-end' },
  editHeaderTitle: { flex: 1, textAlign: 'center', color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  editHeaderNext: { color: '#0095F6', fontSize: 16, fontWeight: '700' },
  editFooter: { backgroundColor: '#000000' },
  headerAction: { paddingHorizontal: 14, paddingVertical: 10 },
  headerActionText: { fontSize: 15, fontWeight: '700' },
  durationRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    backgroundColor: '#000000',
  },
  durationChip: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  durationChipActive: { backgroundColor: '#FFFFFF' },
  durationText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  durationTextActive: { color: '#000000' },
  // The clip fills every pixel between the header and the tool row.
  preview: { flex: 1, backgroundColor: '#000000', overflow: 'hidden' },
  filterSheetWrap: { flex: 1, justifyContent: 'flex-end' },
  reelFilterThumbCenter: { alignItems: 'center', justifyContent: 'center' },
  reelFilterCreate: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#2A2A2E', borderRadius: 10 },
  reelFilterTop: { alignSelf: 'center', maxWidth: 340, minWidth: 240, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 16, backgroundColor: 'rgba(22,22,25,0.86)', gap: 4 },
  reelFilterTopName: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', textAlign: 'center' },
  playButton: {
    position: 'absolute',
    left: 12,
    bottom: 12,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  muteButton: {
    position: 'absolute',
    left: 54,
    bottom: 12,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textToolbar: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 8,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.25)',
    backgroundColor: '#111111',
  },
  toolScroll: { flexGrow: 0, marginTop: 8 },
  toolRow: { paddingHorizontal: 10, gap: 4 },
  tool: { alignItems: 'center', justifyContent: 'center', gap: 4, minWidth: 62, height: 56, borderRadius: 10 },
  toolLabel: { fontSize: 11, fontWeight: '600' },
  textSample: {
    minHeight: 64,
    borderRadius: 10,
    backgroundColor: '#262626',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
  },
  textSampleValue: { fontWeight: '800', textAlign: 'center' },
  textSampleBox: {
    backgroundColor: 'rgba(0,0,0,0.62)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    overflow: 'hidden',
  },
  sheetLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  sheetHint: { fontSize: 12, lineHeight: 17 },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  optionChip: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  colorDot: { width: 30, height: 30, borderRadius: 15, borderWidth: 2 },
  sizeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sizeButton: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  coverScroll: { maxHeight: 300 },
  coverGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  coverCell: {
    flexBasis: '30%',
    flexGrow: 1,
    height: 130,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#262626',
  },
  coverCheck: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reelBadge: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  reelBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  voiceBadge: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  chipRow: {
    position: 'absolute',
    left: 10,
    top: 10,
    right: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  recordPresets: {
    position: 'absolute',
    left: 12,
    top: 96,
    right: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  libraryButton: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: 22,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  libraryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  presetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
    maxWidth: '90%',
  },
  presetChipText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600', flexShrink: 1 },
  modalRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  modalSheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 12,
  },
  modalTitle: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  sheetBody: { fontSize: 13, lineHeight: 19 },
});
