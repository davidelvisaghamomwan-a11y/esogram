/**
 * Reel trim editor — /create/reel/edit
 * Deep links: esogram://create/reel/edit
 *             https://esogram.app/create/reel/edit
 *
 * The step between the reel picker and the caption:
 *
 *   ┌──────────────────────────────────┐
 *   │ [back]  Trim            [info]   │
 *   │      Reel · Edit session         │
 *   ├────────────────────────┬─────────┤
 *   │  vertical video        │ Audio   │
 *   │  00:04 / 00:15  [pause]│ Text    │
 *   │                        │ Effects │
 *   │                        │ Stickers│
 *   ├────────────────────────┴─────────┤
 *   │ Trim      Speed 1x   Timer 15s   │
 *   │ [frames with yellow trim window] │
 *   │ 0s        5s       10s      15s  │
 *   ├──────────────────────────────────┤
 *   │ Audio                    [Next]  │
 *   └──────────────────────────────────┘
 *
 * The clip comes from createStore (the picker put it there). Next opens the
 * reel caption page, which publishes.
 */
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { FilterTray } from '@/components/filters/FilterTray';
import { IntensitySlider } from '@/components/filters/IntensitySlider';
import { GiphyPickerSheet } from '@/components/giphy/GiphyPickerSheet';
import { VolumeControls } from '@/components/create/VolumeControls';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { getTrackStreamUrl } from '@/lib/audioPlayback';
import { FILTER_SAMPLE_MEDIA } from '@/config/filters';
import { NEUTRAL_PARAMS, filterStyle, scaleParams } from '@/lib/filters';
import { gifPreview, type GiphyGif } from '@/lib/giphy';
import { useCreateStore } from '@/store/createStore';
import { useFilterStore } from '@/store/filterStore';
import { go, goBack } from '@/utils/navigation';

const SPEEDS = [0.5, 1, 2] as const;
const TIMERS = [15, 30, 60] as const;
const FRAMES = 8;

const DARK = {
  background: '#0B0B0B',
  card: '#1C1C1E',
  text: '#FFFFFF',
  muted: '#9A9A9E',
  blue: '#0A84FF',
  yellow: '#FFD60A',
};

/** 4 -> 00:04. */
function clock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export default function ReelTrimScreen() {
  const insets = useSafeAreaInsets();
  const media = useCreateStore((state) => state.media);
  const setFilter = useCreateStore((state) => state.setFilter);
  const music = useCreateStore((state) => state.music);
  const videoVolume = useCreateStore((state) => state.videoVolume);
  const musicVolume = useCreateStore((state) => state.musicVolume);
  const setVideoVolume = useCreateStore((state) => state.setVideoVolume);
  const setMusicVolume = useCreateStore((state) => state.setMusicVolume);
  const preview = media[0];
  const clip = Math.max(1, Number(preview?.duration) || 15);

  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [trim, setTrim] = useState({ start: 0, end: clip });
  const [speed, setSpeed] = useState<number>(1);
  const [timer, setTimer] = useState<number>(15);
  const [now, setNow] = useState(0);
  const [text, setText] = useState('');
  const [textSheet, setTextSheet] = useState(false);
  const [draft, setDraft] = useState('');
  const [filterSheet, setFilterSheet] = useState(false);
  const [volumeSheet, setVolumeSheet] = useState(false);
  const [gifSheet, setGifSheet] = useState(false);
  const [gif, setGif] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [frames, setFrames] = useState<string[]>([]);

  const filters = useFilterStore((state) => state.storyFilters);
  const selectedFilterId = useFilterStore((state) => state.selectedFilter);
  const intensity = useFilterStore((state) => state.intensity);
  const applyFilter = useFilterStore((state) => state.applyFilter);
  const setIntensity = useFilterStore((state) => state.setIntensity);
  const activeFilter = filters.find((item) => item.id === selectedFilterId) ?? filters[0];
  const params = useMemo(
    () => scaleParams(activeFilter?.params ?? NEUTRAL_PARAMS, intensity),
    [activeFilter, intensity]
  );

  const player = useVideoPlayer(preview?.uri ?? null, (instance) => {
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

  useEffect(() => {
    player.muted = muted || videoVolume <= 0;
    player.volume = Math.max(0, Math.min(1, videoVolume));
    player.playbackRate = speed;
  }, [muted, player, speed, videoVolume]);

  // Play only the kept window while this screen is on top, and keep the clock on screen.
  useEffect(() => {
    if (!preview) return;
    player.currentTime = trim.start;
    try {
      if (focused && !paused) player.play();
      else player.pause();
    } catch {
      // The screen may be closing; expo-video owns the release.
    }
  }, [focused, paused, player, preview, trim.start]);

  useEffect(() => {
    const tick = setInterval(() => {
      const end = trim.end || clip;
      if (focused && !paused && player.currentTime >= end - 0.05) player.currentTime = trim.start;
      setNow(player.currentTime);
    }, 200);
    return () => clearInterval(tick);
  }, [clip, focused, paused, player, trim]);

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
      // A missing preview leaves the clip's own sound in place.
    }
  }, [musicPlayer, musicUrl]);

  useEffect(() => {
    musicPlayer.volume = Math.max(0, Math.min(1, musicVolume));
    musicPlayer.muted = muted || !musicUrl || musicVolume <= 0;
  }, [musicPlayer, musicVolume, muted, musicUrl]);

  useEffect(() => {
    if (!musicUrl) return;
    try {
      if (focused && !paused) musicPlayer.play();
      else musicPlayer.pause();
    } catch {
      // Nothing to stop after the screen has gone.
    }
  }, [focused, musicPlayer, musicStatus, musicUrl, paused]);

  // Returning from Add audio starts the song at once so the mix is audible.
  useEffect(() => {
    if (!music?.id) return;
    setMuted(false);
    setPaused(false);
  }, [music?.id]);

  // Stills for the timeline. A phone reads real frames; the browser reuses the
  // poster, because it cannot decode frames off the main thread.
  useEffect(() => {
    let alive = true;
    const poster = preview?.thumbnail ?? preview?.uri;
    if (!preview) return;
    if (Platform.OS === 'web' || !poster) {
      setFrames(poster ? Array.from({ length: FRAMES }, () => poster) : []);
      return;
    }
    void (async () => {
      const list: string[] = [];
      for (let index = 0; index < FRAMES; index += 1) {
        try {
          const frame = await VideoThumbnails.getThumbnailAsync(preview.uri, {
            time: Math.round(((clip * index) / FRAMES) * 1000),
            quality: 0.5,
          });
          list.push(frame.uri);
        } catch {
          // A clip the platform cannot decode keeps the frames it has.
        }
      }
      if (alive) setFrames(list.length ? list : poster ? [poster] : []);
    })();
    return () => {
      alive = false;
    };
  }, [clip, preview]);

  /* ------------------------------- Timeline ------------------------------- */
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
  const labels = [0, Math.round(clip * 0.33), Math.round(clip * 0.66), Math.round(clip)];

  const next = () => {
    setFilter(activeFilter?.name ?? 'Original');
    go('/create/caption?kind=reel');
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      {/* Back, the title block and the info circle. */}
      <View style={styles.header}>
        <Pressable
          onPress={() => goBack('/create/reel/picker')}
          style={styles.circle}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={24} color={DARK.text} />
        </Pressable>
        <View style={styles.headerCenter}>
          <Text style={[styles.title, brandFontReady ? { fontFamily: BRAND_FONT } : null]}>Trim</Text>
          <Text style={styles.subtitle}>Reel · Edit session</Text>
        </View>
        <Pressable
          onPress={() => setInfoOpen(true)}
          style={styles.circle}
          accessibilityRole="button"
          accessibilityLabel="About trimming">
          <Ionicons name="information" size={22} color={DARK.text} />
        </Pressable>
      </View>

      <View style={styles.body}>
        {/* The vertical preview with its clock and pause button. */}
        <View style={styles.preview}>
          <View style={[StyleSheet.absoluteFill, filterStyle(params)]}>
            {preview?.thumbnail ? (
              <Image source={{ uri: preview.thumbnail }} style={StyleSheet.absoluteFill} resizeMode="cover" />
            ) : null}
            {preview ? (
              <VideoView
                player={player}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                nativeControls={false}
                accessibilityLabel="Reel preview"
              />
            ) : null}
          </View>
          {gif ? <Image source={{ uri: gif }} style={styles.gif} resizeMode="contain" /> : null}
          {music ? (
            <View style={styles.musicChip}>
              <Ionicons name="musical-note" size={12} color={DARK.text} />
              <Text style={styles.musicChipText} numberOfLines={1}>
                {music.title}
              </Text>
            </View>
          ) : null}
          {text ? (
            <Text
              style={[styles.overlayText, brandFontReady ? { fontFamily: BRAND_FONT, fontWeight: 'normal' } : null]}
              numberOfLines={3}>
              {text}
            </Text>
          ) : null}
          <View style={styles.clockRow}>
            <View style={styles.clockChip}>
              <Text style={styles.clockText}>
                {clock(now)} / {clock(clip)}
              </Text>
            </View>
            <Pressable
              onPress={() => setPaused((value) => !value)}
              style={styles.pauseButton}
              accessibilityRole="button"
              accessibilityLabel={paused ? 'Play the video' : 'Pause the video'}>
              <Ionicons name={paused ? 'play' : 'pause'} size={20} color={DARK.text} />
            </Pressable>
          </View>
        </View>

        {/* The tool rail on the right. */}
        <View style={styles.rail}>
          <RailButton icon="musical-notes" label="Add audio" onPress={() => go('/create/add-music')} />
          <RailButton
            icon="text"
            label="Text"
            onPress={() => {
              setDraft(text);
              setTextSheet(true);
            }}
          />
          <RailButton icon="sparkles" label="Effects" onPress={() => setFilterSheet(true)} />
          <RailButton icon="options-outline" label="Volume" onPress={() => setVolumeSheet(true)} />
          <RailButton icon="happy-outline" label="Stickers" onPress={() => setGifSheet(true)} />
        </View>
      </View>

      {/* Trim card: the tool name, the speed and the timer. */}
      <View style={styles.trimCard}>
        <View style={styles.trimTitle}>
          <Ionicons name="cut-outline" size={20} color={DARK.text} />
          <Text style={styles.trimTitleText}>Trim</Text>
        </View>
        <Pressable
          onPress={() => setSpeed((value) => SPEEDS[(SPEEDS.indexOf(value as 0.5 | 1 | 2) + 1) % SPEEDS.length])}
          style={styles.chip}
          accessibilityRole="button"
          accessibilityLabel={`Speed ${speed} times. Tap to change`}>
          <Ionicons name="speedometer-outline" size={15} color={DARK.text} />
          <Text style={styles.chipText}>Speed {speed}x</Text>
        </Pressable>
        <Pressable
          onPress={() => setTimer((value) => TIMERS[(TIMERS.indexOf(value as 15 | 30 | 60) + 1) % TIMERS.length])}
          style={styles.chip}
          accessibilityRole="button"
          accessibilityLabel={`Timer ${timer} seconds. Tap to change`}>
          <Ionicons name="timer-outline" size={15} color={DARK.text} />
          <Text style={styles.chipText}>Timer {timer}s</Text>
        </Pressable>
      </View>

      {/* The frames, with the yellow trim window over them. */}
      <View
        style={styles.timeline}
        onLayout={(event) => {
          widthRef.current = event.nativeEvent.layout.width;
          setTrackWidth(event.nativeEvent.layout.width);
        }}>
        <View style={styles.frames}>
          {(frames.length ? frames : [null, null, null, null, null, null, null, null]).map((uri, index) => (
            <View key={`${uri ?? 'empty'}-${index}`} style={styles.frame}>
              {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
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
      <View style={styles.labels}>
        {labels.map((value, index) => (
          <Text key={`${value}-${index}`} style={styles.label}>
            {value}s
          </Text>
        ))}
      </View>

      {/* Audio and Next. */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + 8 }]}>
        <Pressable
          onPress={() => setMuted((value) => !value)}
          style={styles.audioButton}
          accessibilityRole="button"
          accessibilityLabel={muted ? 'Turn the sound on' : 'Turn the sound off'}>
          <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={20} color={DARK.text} />
          <Text style={styles.audioText}>Audio</Text>
        </Pressable>
        <Pressable onPress={next} style={styles.nextButton} accessibilityRole="button" accessibilityLabel="Next">
          <Text style={styles.nextText}>Next</Text>
          <Ionicons name="chevron-forward" size={18} color={DARK.text} />
        </Pressable>
      </View>

      {/* Volume: lower the clip, raise the added song. */}
      <Modal visible={volumeSheet} transparent animationType="slide" onRequestClose={() => setVolumeSheet(false)}>
        <Pressable style={styles.backdrop} onPress={() => setVolumeSheet(false)} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <Text style={styles.sheetTitle}>Volume</Text>
          <VolumeControls
            isVideo={preview?.type === 'video'}
            hasMusic={Boolean(music)}
            videoVolume={videoVolume}
            musicVolume={musicVolume}
            onVideoVolume={setVideoVolume}
            onMusicVolume={setMusicVolume}
            hintColor={DARK.muted}
          />
          <Pressable onPress={() => setVolumeSheet(false)} style={styles.sheetButton} accessibilityRole="button" accessibilityLabel="Done">
            <Text style={styles.sheetButtonText}>Done</Text>
          </Pressable>
        </View>
      </Modal>

      {/* Text sheet. */}
      <Modal visible={textSheet} transparent animationType="slide" onRequestClose={() => setTextSheet(false)}>
        <Pressable style={styles.backdrop} onPress={() => setTextSheet(false)} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <Text style={styles.sheetTitle}>Text</Text>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Type something..."
            placeholderTextColor={DARK.muted}
            style={styles.input}
            autoFocus
          />
          <Pressable
            onPress={() => {
              setText(draft.trim());
              setTextSheet(false);
            }}
            style={styles.sheetButton}
            accessibilityRole="button"
            accessibilityLabel="Add the text">
            <Text style={styles.sheetButtonText}>Done</Text>
          </Pressable>
        </View>
      </Modal>

      {/* Effects: the same filter tray as the other editors. */}
      <Modal visible={filterSheet} transparent animationType="slide" onRequestClose={() => setFilterSheet(false)}>
        <Pressable style={styles.backdrop} onPress={() => setFilterSheet(false)} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <Text style={styles.sheetTitle}>Effects</Text>
          {activeFilter && activeFilter.id !== 'original' ? (
            <IntensitySlider value={intensity} onChange={setIntensity} surface="story" />
          ) : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <FilterTray
              filters={filters}
              selectedId={activeFilter?.id ?? 'original'}
              intensity={intensity}
              thumbUri={preview?.thumbnail ?? preview?.uri ?? FILTER_SAMPLE_MEDIA}
              surface="story"
              onSelect={(item) => applyFilter(item.id)}
              onLongPress={(item) => void useFilterStore.getState().toggleFavorite(item.id)}
              onCreate={() => {
                setFilterSheet(false);
                go(`/filters/create?uri=${encodeURIComponent(preview?.uri ?? FILTER_SAMPLE_MEDIA)}`);
              }}
            />
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={infoOpen} transparent animationType="fade" onRequestClose={() => setInfoOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setInfoOpen(false)} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <Text style={styles.sheetTitle}>Trim</Text>
          <Text style={styles.sheetBody}>
            Drag the yellow handles to keep the part you want. Speed changes how fast the clip plays, and the
            timer sets how long the reel can be.
          </Text>
          <Pressable onPress={() => setInfoOpen(false)} style={styles.sheetButton} accessibilityRole="button" accessibilityLabel="Close">
            <Text style={styles.sheetButtonText}>Got it</Text>
          </Pressable>
        </View>
      </Modal>

      <GiphyPickerSheet
        visible={gifSheet}
        mode="reel"
        initialTab="stickers"
        onClose={() => setGifSheet(false)}
        onPick={(picked: GiphyGif) => {
          setGif(gifPreview(picked));
          setGifSheet(false);
        }}
      />
    </SafeAreaView>
  );
}

function RailButton({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.railButton} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={24} color={DARK.text} />
      <Text style={styles.railLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: DARK.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6 },
  circle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: DARK.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { flex: 1, alignItems: 'center' },
  title: { color: DARK.text, fontSize: 22, fontWeight: '700' },
  subtitle: { color: DARK.muted, fontSize: 13, marginTop: 1 },
  body: { flexDirection: 'row', gap: 10, paddingHorizontal: 12, paddingTop: 8, flex: 1 },
  preview: { flex: 1, borderRadius: 18, overflow: 'hidden', backgroundColor: '#000000' },
  gif: { position: 'absolute', alignSelf: 'center', top: '38%', width: 120, height: 120 },
  overlayText: {
    position: 'absolute',
    alignSelf: 'center',
    top: '42%',
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    paddingHorizontal: 12,
  },
  musicChip: {
    position: 'absolute',
    left: 10,
    top: 10,
    maxWidth: '75%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  musicChipText: { color: DARK.text, fontSize: 11, fontWeight: '600', flexShrink: 1 },
  clockRow: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  clockChip: {
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  clockText: { color: DARK.text, fontSize: 13, fontWeight: '600' },
  pauseButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rail: { width: 84, gap: 10 },
  railButton: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: DARK.card,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  railLabel: { color: DARK.text, fontSize: 12, fontWeight: '600' },
  trimCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginTop: 10,
    padding: 10,
    borderRadius: 14,
    backgroundColor: DARK.card,
  },
  trimTitle: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  trimTitleText: { color: DARK.text, fontSize: 16, fontWeight: '700' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    minHeight: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  chipText: { color: DARK.text, fontSize: 12, fontWeight: '600' },
  timeline: { height: 64, marginHorizontal: 12, marginTop: 10, justifyContent: 'center' },
  frames: { flexDirection: 'row', height: 64, borderRadius: 8, overflow: 'hidden', gap: 2 },
  frame: { flex: 1, backgroundColor: '#2A2A2C' },
  window: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderWidth: 2,
    borderColor: DARK.yellow,
    borderRadius: 6,
  },
  handle: {
    position: 'absolute',
    top: -4,
    bottom: -4,
    width: 10,
    borderRadius: 4,
    backgroundColor: DARK.yellow,
  },
  labels: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, marginTop: 2 },
  label: { color: DARK.muted, fontSize: 12 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  audioButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 24,
    backgroundColor: DARK.card,
  },
  audioText: { color: DARK.text, fontSize: 15, fontWeight: '600' },
  nextButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 48,
    paddingHorizontal: 22,
    borderRadius: 24,
    backgroundColor: DARK.blue,
  },
  nextText: { color: DARK.text, fontSize: 16, fontWeight: '700' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    backgroundColor: DARK.card,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 16,
    gap: 12,
  },
  sheetTitle: { color: DARK.text, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  sheetBody: { color: DARK.muted, fontSize: 13, lineHeight: 19 },
  input: {
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.1)',
    color: DARK.text,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  sheetButton: {
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: DARK.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetButtonText: { color: DARK.text, fontSize: 15, fontWeight: '700' },
});
