/**
 * Create reel — /create/reel (instaclone://create/reel)
 *
 * Record (15/30/60/90s) -> edit with music, text, filter effects and a
 * voiceover -> caption (reused /create/caption) -> POST /reels -> /reel/:id.
 */
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { GifSticker, type GifStickerTransform } from '@/components/giphy/GifSticker';
import { GiphyPickerSheet } from '@/components/giphy/GiphyPickerSheet';
import { FilterOverlay } from '@/components/filters/FilteredLayer';
import { FilterTray } from '@/components/filters/FilterTray';
import { IntensitySlider } from '@/components/filters/IntensitySlider';
import { FILTER_SAMPLE_MEDIA } from '@/config/filters';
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
import { ListRow, Notice, PrimaryButton, Sheet, useNotice } from '@/components/profile/ui';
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

  const [duration, setDuration] = useState<number>(15);
  const [recording, setRecording] = useState(true);
  const [texts, setTexts] = useState<string[]>([]);
  const [textSheet, setTextSheet] = useState(false);
  const [textDraft, setTextDraft] = useState('');
  // GIPHY stickers on the reel preview: drag, pinch, twist.
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const [gifSheet, setGifSheet] = useState(false);
  // The same tray as the story editor, over the reel preview.
  const [filterSheet, setFilterSheet] = useState(false);
  const reelFilters = useFilterStore((state) => state.storyFilters);
  const reelSelectedId = useFilterStore((state) => state.selectedFilter);
  const reelIntensity = useFilterStore((state) => state.intensity);
  const applyReelFilter = useFilterStore((state) => state.applyFilter);
  const setReelIntensity = useFilterStore((state) => state.setIntensity);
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
    return `/create/caption?${query}`;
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
            setRecording(false);
          }}
        />

        {/* What the effect page or the audio page brought with it. */}
        {effect || audioName ? (
          <View style={styles.recordPresets} pointerEvents="none">
            {effect ? (
              <View style={styles.presetChip}>
                <Ionicons name="sparkles" size={11} color="#FFFFFF" />
                <Text style={styles.presetChipText}>{effect.name}</Text>
              </View>
            ) : null}
            {audioName ? (
              <View style={styles.presetChip}>
                <Ionicons name="musical-note" size={11} color="#FFFFFF" />
                <Text style={styles.presetChipText} numberOfLines={1}>
                  {audioName}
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

  const preview = media[0];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <CreateHeader
        title="New Reel"
        onBack={() => {
          clearCreate();
          setRecording(true);
        }}
        right={
          <Pressable
            onPress={() => go(nextHref)}
            style={styles.headerAction}
            accessibilityRole="button"
            accessibilityLabel="Next">
            <Text style={[styles.headerActionText, { color: theme.accent }]}>Next</Text>
          </Pressable>
        }
      />

      <View style={styles.preview}>
        <View style={[StyleSheet.absoluteFill, filterStyle(reelParams)]}>
          <Image source={{ uri: preview.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        </View>
        <FilterOverlay params={reelParams} />
        {texts.map((value, index) => (
          <Text key={`${value}-${index}`} style={[styles.overlayText, { top: 28 + index * 32 }]}>
            {value}
          </Text>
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
        {effect || audioName ? (
          <View style={styles.chipRow}>
            {effect ? (
              <View style={styles.presetChip}>
                <Ionicons name="sparkles" size={11} color="#FFFFFF" />
                <Text style={styles.presetChipText}>{effect.name}</Text>
              </View>
            ) : null}
            {audioName ? (
              <View style={styles.presetChip}>
                <Ionicons name="musical-note" size={11} color="#FFFFFF" />
                <Text style={styles.presetChipText} numberOfLines={1}>
                  {audioName}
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
      </View>

      <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
        <ListRow title="Add music" icon="musical-notes-outline" onPress={() => go('/create/add-music')} />
        <ListRow
          title="Add text"
          icon="text-outline"
          onPress={() => {
            setTextDraft('');
            setTextSheet(true);
          }}
        />
        <ListRow
          title="Add GIF"
          subtitle={gifStickers.length ? `${gifStickers.length} GIF sticker(s)` : 'GIPHY stickers'}
          icon="images-outline"
          onPress={() => setGifSheet(true)}
        />
        <ListRow
          title="Add effects"
          subtitle={activeReelFilter?.name === 'Normal' ? 'Filters' : `${activeReelFilter?.name ?? 'Filters'} · ${Math.round(reelIntensity * 100)}`}
          icon="color-filter-outline"
          onPress={() => setFilterSheet(true)}
        />
        <ListRow
          title={voiceUri ? 'Replace voiceover' : 'Add voiceover'}
          subtitle={voiceUri ? 'Voiceover recorded' : 'Record your own audio'}
          icon="mic-outline"
          onPress={() => setVoiceSheet(true)}
        />
      </View>

      <View style={{ padding: 16 }}>
        <PrimaryButton label="Next" onPress={() => go(nextHref)} />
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
            <Text style={[styles.modalTitle, { color: theme.text }]}>Add text</Text>
            <TextInput
              value={textDraft}
              onChangeText={setTextDraft}
              placeholder="Type something…"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
              autoFocus
            />
            <PrimaryButton
              label="Add text"
              onPress={() => {
                if (!textDraft.trim()) return;
                setTexts((list) => [...list, textDraft.trim()]);
                setTextSheet(false);
              }}
            />
          </View>
        </KeyboardAvoidingView>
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
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setFilterSheet(false)}
            accessibilityLabel="Close filters"
          />
          <View style={styles.filterSheet}>
            <Text style={styles.filterSheetTitle}>Filter</Text>
            {activeReelFilter && activeReelFilter.id !== 'original' ? (
              <IntensitySlider value={reelIntensity} onChange={setReelIntensity} surface="story" />
            ) : null}
            <FilterTray
              filters={reelFilters}
              selectedId={activeReelFilter?.id ?? 'original'}
              intensity={reelIntensity}
              thumbUri={preview.uri || FILTER_SAMPLE_MEDIA}
              surface="story"
              onSelect={(item) => {
                applyReelFilter(item.id);
                setFilter(item.name);
              }}
              onLongPress={(item) => void useFilterStore.getState().toggleFavorite(item.id)}
              onCreate={() => {
                setFilterSheet(false);
                go(`/filters/create?uri=${encodeURIComponent(preview.uri || FILTER_SAMPLE_MEDIA)}`);
              }}
            />
          </View>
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

const styles = StyleSheet.create({
  screen: { flex: 1 },
  black: { flex: 1, backgroundColor: '#000000' },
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
  preview: { height: 300, backgroundColor: '#000000', overflow: 'hidden', marginHorizontal: 16, borderRadius: 8 },
  filterSheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  filterSheet: { backgroundColor: '#111111', borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 12, paddingBottom: 26 },
  filterSheetTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', textAlign: 'center', marginBottom: 6 },
  overlayText: { position: 'absolute', left: 14, color: '#FFFFFF', fontSize: 20, fontWeight: '700' },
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
