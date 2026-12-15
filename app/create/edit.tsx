/**
 * Edit step — /create/edit (esogram://create/edit)
 *
 * Back  -> /create/select (selection is still in the store)
 * Next  -> /create/caption
 *
 * Photo posts use the native full-resolution editor and persist the rendered
 * output before the caption step. Video posts keep the current trim/audio flow
 * until the soundtrack-aware export pipeline is ready.
 */
import { Ionicons } from '@expo/vector-icons';
import { PhotoEditor } from '@dahab-tech/react-native-media-editor/photoEditor';
import { persistEditorExport } from '@/lib/media/persistEditorExport';
import { useIsFocused } from '@react-navigation/native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Image,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useCreateStore, type CreateMedia } from '@/store/createStore';
import { IntensitySlider } from '@/components/filters/IntensitySlider';
import { useFilterStore } from '@/store/filterStore';
import { CreateHeader } from '@/components/create/ui';
import { PrimaryButton } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

/**
 * An edit of a post that already exists starts at the caption page: the photo
 * is on the server, so there is nothing to pick. Old /create/edit?postId links
 * come here too, so they never land on the empty picker.
 */
export default function CreateEditScreen() {
  const params = useLocalSearchParams<{ postId?: string }>();
  if (params.postId) {
    return (
      <Redirect
        href={`/create/caption?postId=${encodeURIComponent(String(params.postId))}` as never}
      />
    );
  }
  return <CreateEditBody />;
}

function CreateEditBody() {
  const theme = useTheme();
  const { mediaWidth, gutter } = useLayout();
  const router = useRouter();

  const media = useCreateStore((state) => state.media);
  const activeIndex = useCreateStore((state) => state.activeIndex);
  const current = media[activeIndex];

  if (!current) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <CreateHeader title="Edit" onBack={() => goBack('/create/select')} />
        <View style={styles.empty}>
          <Text style={{ color: theme.textMuted }}>Pick a photo first.</Text>
          <PrimaryButton label="Choose photo" onPress={() => go('/create/post/picker')} />
        </View>
      </SafeAreaView>
    );
  }

  // A video post has its own page: cover, sound, filters and trim.
  if (current.type === 'video') {
    return (
      <VideoEditBody
        current={current}
        theme={theme}
        gutter={gutter}
        mediaWidth={mediaWidth}
        onCancel={() => goBack('/create/post/picker')}
        onNext={() => router.push('/create/caption')}
      />
    );
  }

  // The native editor accepts a batch of photos, so a carousel is exported
  // as one ordered set. Mixed-media selections edit only the active photo.
  const photoIndices = media.every((item) => item.type === 'image')
    ? media.map((_item, index) => index)
    : [activeIndex];
  const photoSources = photoIndices.map((index) => media[index].uri);

  return (
    <PhotoEditor
      source={photoSources}
      colorScheme="dark"
      theme={{ colors: { accent: '#0095F6', background: '#000000' } }}
      exportOptions={{ format: 'jpeg', quality: 94 }}
      onCancel={() => goBack('/create/select')}
      onError={(error) => Alert.alert('Could not export photo', error.message)}
      onExport={async (results) => {
        try {
          const nextMedia = [...media];
          const persisted = await Promise.all(results.map((result, resultIndex) => {
            const mediaIndex = photoIndices[resultIndex];
            return persistEditorExport(result.uri, `esogram-edit-${Date.now()}-${mediaIndex}.jpg`);
          }));
          results.forEach((result, resultIndex) => {
            const mediaIndex = photoIndices[resultIndex];
            const original = media[mediaIndex];
            if (!original || original.type !== 'image') return;
            nextMedia[mediaIndex] = {
              ...original,
              originalUri: original.originalUri ?? original.uri,
              uri: persisted[resultIndex],
              width: result.width,
              height: result.height,
              fileName: `esogram-edit-${Date.now()}-${mediaIndex}.jpg`,
              mimeType: 'image/jpeg',
              fileSize: null,
              cropRatio: undefined,
              rotation: 0,
            };
          });
          // Partial Zustand update intentionally preserves caption, tags, music,
          // audience and draft state while replacing only the exported media.
          useCreateStore.setState({ media: nextMedia });
          router.push('/create/caption');
        } catch (error) {
          Alert.alert('Could not save edited photo', error instanceof Error ? error.message : 'Please try again.');
        }
      }}
    />
  );
}

/** 7 -> 00:07. */
function clock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

// The video editor is dark, as in the brief, whatever the app theme is.
const VIDEO = { background: '#141416', card: '#1F1F22', text: '#FFFFFF', muted: '#9A9A9E', blue: '#0A84FF', green: '#34C759', yellow: '#FFD60A' };

/**
 * The video post editor: a preview with a play button, the cover stills, the
 * sound switch, the filter strip and the yellow trim window. A photo post keeps
 * the Filters + Adjust page.
 */
function VideoEditBody({
  current,
  gutter,
  mediaWidth,
  onCancel,
  onNext,
}: {
  current: CreateMedia;
  theme: ReturnType<typeof useTheme>;
  gutter: number;
  mediaWidth: number;
  onCancel: () => void;
  onNext: () => void;
}) {
  const clip = Math.max(1, Number(current.duration) || 15);
  const [paused, setPaused] = useState(true);
  const [muted, setMuted] = useState(false);
  const focused = useIsFocused();
  const [trim, setTrim] = useState({ start: 0, end: clip });
  const [cover, setCover] = useState(0);
  const [frames, setFrames] = useState<string[]>([]);
  const [now, setNow] = useState(0);
  const [tool, setTool] = useState<'cover' | 'sound' | 'filters' | 'trim'>('cover');

  const postFilters = useFilterStore((state) => state.postFilters);
  const selectedFilterId = useFilterStore((state) => state.selectedFilter);
  const applyFilter = useFilterStore((state) => state.applyFilter);
  const setFilter = useCreateStore((state) => state.setFilter);
  const music = useCreateStore((state) => state.music);
  const videoVolume = useCreateStore((state) => state.videoVolume);
  const musicVolume = useCreateStore((state) => state.musicVolume);
  const setVideoVolume = useCreateStore((state) => state.setVideoVolume);
  const setMusicVolume = useCreateStore((state) => state.setMusicVolume);
  const activeFilter = postFilters.find((item) => item.id === selectedFilterId) ?? postFilters[0];

  const player = useVideoPlayer(current.uri, (instance) => {
    instance.loop = true;
    instance.muted = false;
  });

  useEffect(() => {
    player.muted = muted || videoVolume <= 0;
    player.volume = Math.max(0, Math.min(1, videoVolume));
  }, [muted, player, videoVolume]);

  useEffect(() => {
    try {
      if (focused && !paused) player.play();
      else player.pause();
    } catch {
      // The editor may be closing; expo-video owns the release.
    }
  }, [focused, paused, player]);

  // Play only the kept window, and keep the clock on screen.
  useEffect(() => {
    const tick = setInterval(() => {
      const end = trim.end || clip;
      if (focused && !paused && player.currentTime >= end - 0.05) player.currentTime = trim.start;
      setNow(player.currentTime);
    }, 200);
    return () => clearInterval(tick);
  }, [clip, focused, paused, player, trim]);

  // Cover stills: real frames on a phone, the poster in the browser.
  useEffect(() => {
    let alive = true;
    const poster = current.thumbnail ?? current.uri;
    if (Platform.OS === 'web') {
      setFrames(Array.from({ length: 6 }, () => poster));
      return;
    }
    void (async () => {
      const list: string[] = [];
      for (let index = 0; index < 6; index += 1) {
        try {
          const frame = await VideoThumbnails.getThumbnailAsync(current.uri, {
            time: Math.round(((clip * index) / 5) * 1000),
            quality: 0.5,
          });
          list.push(frame.uri);
        } catch {
          // A clip the platform cannot decode keeps the frames it has.
        }
      }
      if (alive) setFrames(list.length ? list : [poster]);
    })();
    return () => {
      alive = false;
    };
  }, [clip, current]);

  // The two yellow trim handles.
  const [trackWidth, setTrackWidth] = useState(0);
  const widthRef = useRef(0);
  const trimRef = useRef(trim);
  trimRef.current = trim;
  const perSecond = () => (widthRef.current > 0 ? widthRef.current / clip : 0);

  const startHandle = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderMove: (_event, gesture) => {
        const per = perSecond();
        if (!per) return;
        const next = Math.max(0, Math.min(trimRef.current.start + gesture.dx / per, trimRef.current.end - 1));
        setTrim({ start: Math.round(next * 2) / 2, end: trimRef.current.end });
      },
    })
  ).current;

  const endHandle = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderMove: (_event, gesture) => {
        const per = perSecond();
        if (!per) return;
        const next = Math.min(clip, Math.max(trimRef.current.start + 1, trimRef.current.end + gesture.dx / per));
        setTrim({ start: trimRef.current.start, end: Math.round(next * 2) / 2 });
      },
    })
  ).current;

  const left = trackWidth * (trim.start / clip);
  const right = trackWidth * (Math.min(clip, trim.end) / clip);
  const stills = frames.length ? frames : [current.thumbnail ?? current.uri];
  const FILTER_NAMES = ['Normal', 'Clarendon', 'Gingham', 'Lark', 'Juno', 'Lofi'];
  const shown = FILTER_NAMES.map((name) => postFilters.find((item) => item.name === name)).filter(
    (item): item is (typeof postFilters)[number] => Boolean(item)
  );

  return (
    <SafeAreaView style={styles.videoScreen} edges={['top', 'bottom']}>
      <View style={{ width: mediaWidth, alignSelf: 'center', flex: 1 }}>
        {/* Instagram layout: back chevron · Edit · blue Next. */}
        <View style={styles.videoHeader}>
          <Pressable onPress={onCancel} style={styles.videoBack} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={28} color={VIDEO.text} />
          </Pressable>
          <Text style={styles.videoTitle}>Edit</Text>
          <Pressable onPress={onNext} style={styles.videoNext} accessibilityRole="button" accessibilityLabel="Next">
            <Text style={styles.videoNextText}>Next</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={{ paddingBottom: 20 }} showsVerticalScrollIndicator={false}>
          {/* The video, with its play button and clock. */}
          <View style={[styles.videoPreview, { width: Math.min(mediaWidth - gutter * 2, 400), marginHorizontal: gutter }]}>
            {current.thumbnail ? (
              <Image source={{ uri: current.thumbnail }} style={StyleSheet.absoluteFill} resizeMode="cover" />
            ) : null}
            <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
            <Pressable
              onPress={() => setPaused((value) => !value)}
              style={styles.videoPlay}
              accessibilityRole="button"
              accessibilityLabel={paused ? 'Play the video' : 'Pause the video'}>
              <Ionicons name={paused ? 'play' : 'pause'} size={30} color="#FFFFFF" />
            </Pressable>
            <View style={styles.videoClock}>
              <Text style={styles.videoClockText}>
                {clock(now)} / {clock(clip)}
              </Text>
            </View>
          </View>

          {/* The active tool panel. Each bottom tab swaps this content. */}
          {tool === 'cover' ? (
            <View>
              <Text style={[styles.videoSection, { paddingHorizontal: gutter, marginTop: 12 }]}>Cover</Text>
              <Text style={[styles.videoSectionHint, { paddingHorizontal: gutter }]}>Choose cover photo</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: gutter, paddingVertical: 10 }}>
                {stills.map((uri, index) => (
                  <Pressable
                    key={`${uri}-${index}`}
                    onPress={() => setCover(index)}
                    style={[styles.coverCell, cover === index ? styles.coverCellActive : null]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: cover === index }}
                    accessibilityLabel={`Cover photo ${index + 1}`}>
                    <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                    {cover === index ? (
                      <>
                        <View style={styles.coverCheck}>
                          <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                        </View>
                        <Text style={styles.coverSelected}>Selected</Text>
                      </>
                    ) : null}
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}

          {tool === 'sound' ? (
            <View style={{ paddingHorizontal: gutter, marginTop: 12 }}>
              <View style={styles.soundRow}>
                <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={22} color={VIDEO.text} />
                <Text style={styles.soundLabel}>Sound</Text>
                <Text style={styles.soundState}>{muted ? 'OFF' : 'ON'}</Text>
                <Switch
                  value={!muted}
                  onValueChange={(value) => setMuted(!value)}
                  trackColor={{ true: VIDEO.green, false: '#3A3A3C' }}
                  thumbColor={VIDEO.text}
                  accessibilityLabel="Sound"
                />
              </View>
              <Text style={[styles.videoSection, { marginTop: 14 }]}>Volume</Text>
              <IntensitySlider
                label="Video volume"
                value={videoVolume}
                onChange={setVideoVolume}
                surface="story"
              />
              {music ? (
                <IntensitySlider
                  label="Music volume"
                  value={musicVolume}
                  onChange={setMusicVolume}
                  surface="story"
                />
              ) : null}
              <Text style={styles.videoSectionHint}>
                {music
                  ? 'Lower the video volume and raise the music volume until the song sounds clear.'
                  : 'Drag to set the video sound. Add music on the caption page to mix a song over it.'}
              </Text>
            </View>
          ) : null}

          {tool === 'filters' ? (
            <View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: gutter, paddingVertical: 14 }}>
                {shown.map((item) => {
                  const active = activeFilter?.id === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => {
                        applyFilter(item.id);
                        setFilter(item.name);
                      }}
                      style={styles.filterCell}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`${item.name} filter`}>
                      <View style={[styles.videoFilterThumb, active ? styles.videoFilterThumbActive : null]}>
                        <Image source={{ uri: current.thumbnail ?? current.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                      </View>
                      <Text style={[styles.videoFilterName, { color: active ? VIDEO.blue : VIDEO.muted }]} numberOfLines={1}>
                        {item.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {tool === 'trim' ? (
            <View style={[styles.trimCard, { marginHorizontal: gutter, marginTop: 12 }]}>
              <View style={styles.trimHead}>
                <Ionicons name="cut-outline" size={20} color={VIDEO.text} />
                <Text style={styles.trimTitle}>Trim</Text>
              </View>
              <View
                style={styles.timeline}
                onLayout={(event) => {
                  widthRef.current = event.nativeEvent.layout.width;
                  setTrackWidth(event.nativeEvent.layout.width);
                }}>
                <View style={styles.frames}>
                  {stills.map((uri, index) => (
                    <View key={`${uri}-f-${index}`} style={styles.frame}>
                      <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                    </View>
                  ))}
                </View>
                <View style={[styles.window, { left, width: Math.max(2, right - left) }]} pointerEvents="none" />
                <View
                  style={[styles.handle, { left: Math.max(0, left - 5) }]}
                  {...startHandle.panHandlers}
                  accessibilityRole="adjustable"
                  accessibilityLabel={`Trim start ${trim.start} seconds`}
                />
                <View
                  style={[styles.handle, { left: Math.max(0, right - 5) }]}
                  {...endHandle.panHandlers}
                  accessibilityRole="adjustable"
                  accessibilityLabel={`Trim end ${trim.end} seconds`}
                />
              </View>
            </View>
          ) : null}
        </ScrollView>

        {/* Instagram-style bottom tab strip. */}
        <View style={[styles.videoToolStrip, { paddingHorizontal: gutter }]}>
          {([
            ['cover', 'images-outline', 'Cover'],
            ['sound', 'volume-high-outline', 'Sound'],
            ['filters', 'color-filter-outline', 'Filters'],
            ['trim', 'cut-outline', 'Trim'],
          ] as const).map(([id, icon, label]) => {
            const active = tool === id;
            return (
              <Pressable
                key={id}
                onPress={() => setTool(id)}
                style={styles.videoTool}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={label}>
                <Ionicons name={icon} size={24} color={active ? VIDEO.text : VIDEO.muted} />
                <Text style={[styles.videoToolText, { color: active ? VIDEO.text : VIDEO.muted }]}>{label}</Text>
                <View style={[styles.videoToolDot, active ? { backgroundColor: VIDEO.blue } : null]} />
              </Pressable>
            );
          })}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  videoScreen: { flex: 1, backgroundColor: VIDEO.background },
  videoHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 6 },
  videoBack: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  videoTitle: { flex: 1, textAlign: 'center', color: VIDEO.text, fontSize: 17, fontWeight: '700' },
  videoNext: { minWidth: 64, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  videoNextText: { color: VIDEO.blue, fontSize: 16, fontWeight: '700' },
  videoPreview: {
    aspectRatio: 4 / 5,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#000000',
    alignSelf: 'center',
  },
  videoPlay: {
    position: 'absolute',
    alignSelf: 'center',
    top: '40%',
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoClock: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  videoClockText: { color: VIDEO.text, fontSize: 12, fontWeight: '600' },
  videoSection: { color: VIDEO.text, fontSize: 20, fontWeight: '700' },
  videoSectionHint: { color: VIDEO.muted, fontSize: 13, marginTop: 2 },
  coverCell: { width: 96, height: 72, borderRadius: 10, overflow: 'hidden', backgroundColor: VIDEO.card, borderWidth: 2, borderColor: 'transparent' },
  coverCellActive: { borderColor: VIDEO.blue },
  coverCheck: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: VIDEO.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverSelected: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    color: VIDEO.text,
    fontSize: 10,
    fontWeight: '700',
    backgroundColor: 'rgba(10,132,255,0.9)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  soundRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 60,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: VIDEO.card,
  },
  soundLabel: { flex: 1, color: VIDEO.text, fontSize: 18, fontWeight: '700' },
  soundState: { color: VIDEO.blue, fontSize: 14, fontWeight: '700' },
  filterCell: { width: 76, alignItems: 'center', gap: 6 },
  videoFilterThumb: { width: 72, height: 72, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  videoFilterThumbActive: { borderColor: VIDEO.blue },
  videoFilterName: { fontSize: 12, fontWeight: '600' },
  trimCard: { borderRadius: 14, backgroundColor: VIDEO.card, padding: 12, marginTop: 8 },
  trimHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 8 },
  trimTitle: { color: VIDEO.text, fontSize: 18, fontWeight: '700' },
  timeline: { height: 64, justifyContent: 'center' },
  frames: { flexDirection: 'row', height: 64, borderRadius: 8, overflow: 'hidden', gap: 2 },
  frame: { flex: 1, backgroundColor: '#2A2A2C' },
  window: { position: 'absolute', top: 0, bottom: 0, borderWidth: 2, borderColor: VIDEO.yellow, borderRadius: 6 },
  handle: { position: 'absolute', top: -4, bottom: -4, width: 10, borderRadius: 4, backgroundColor: VIDEO.yellow },
  videoToolStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-around',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#262626',
    paddingTop: 8,
    paddingBottom: 6,
  },
  videoTool: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 54 },
  videoToolText: { fontSize: 12, fontWeight: '600' },
  videoToolDot: { width: 4, height: 4, borderRadius: 2, marginTop: 1 },
});
