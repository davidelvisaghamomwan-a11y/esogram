import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, Platform, Pressable as RNPressable, StyleSheet, Text, View, type ImageStyle, type StyleProp } from 'react-native';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import type { Story } from '@/lib/storyData';
import { toImageSource } from '@/lib/feed';
import { STORY } from '@/lib/storyTheme';
import { API_BASE_URL } from '@/lib/config';
import { loadSession } from '@/lib/session';

type Props = {
  story: Pick<Story, 'kind' | 'image' | 'video' | 'background' | 'photoX' | 'photoY' | 'photoScale'>;
  /** Texture-backed video lets Android composite editor layers over the clip. */
  surfaceType?: 'surfaceView' | 'textureView';
  paused: boolean;
  muted?: boolean;
  /** 0 to 1: how loud the video's own sound is. */
  volume?: number;
  /** Keep the clip running, as on the editor page before it is posted. */
  loop?: boolean;
  /** The first frame is on screen (photo loaded, or the video is ready). */
  onReady?: () => void;
  /** The media could not load. The viewer decides what to show next. */
  onError?: () => void;
  /** Playback position and length of a video, in milliseconds. */
  onProgress?: (positionMs: number, durationMs: number) => void;
  /** A video reached its end (it does not loop in the viewer). */
  onEnded?: () => void;
};

type MediaCallbacks = Pick<Props, 'onReady' | 'onError' | 'onProgress' | 'onEnded'>;

/**
 * Photo, video, boomerang or a coloured text card, full-bleed under the UI.
 * The viewer owns the timer and sound setting; the player follows `paused`.
 */
export function StoryMedia({ story, paused, muted = true, volume = 1, loop = false, surfaceType, onReady, onError, onProgress, onEnded }: Props) {
  const source = useStorySource(story.kind === 'video' || story.kind === 'boomerang' ? story.video : story.image);
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const [photoLoaded, setPhotoLoaded] = useState(false);
  const mediaKey = JSON.stringify(source ?? null);
  useEffect(() => setPhotoLoaded(false), [mediaKey]);
  if (story.kind === 'video' || story.kind === 'boomerang') {
    return <StoryVideo story={story} paused={paused} muted={muted} volume={volume} loop={loop} surfaceType={surfaceType} source={source}
      onReady={onReady} onError={onError} onProgress={onProgress} onEnded={onEnded} />;
  }

  if (story.kind === 'text') {
    return (
      <View style={[styles.fill, styles.textCard, { backgroundColor: story.background ?? '#1D3B53' }]}>
        <View style={styles.textInner}>{/* Text is rendered by the viewer. */}</View>
      </View>
    );
  }

  return (
    <View style={styles.fill} onLayout={(event) => setFrame({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}>
      {source && !photoLoaded ? (
        <View style={[styles.spinner, { backgroundColor: 'rgba(0,0,0,0.001)' }]} pointerEvents="none">
          <ActivityIndicator color="#FFFFFF" size="large" />
        </View>
      ) : null}
      {source ? <Image onLoad={() => { setPhotoLoaded(true); onReady?.(); }} onError={() => onError?.()} source={typeof source === 'string' || typeof source === 'number' ? toImageSource(source) : source} style={[styles.fill, { transform: [{ translateX: (story.photoX ?? 0) * frame.width }, { translateY: (story.photoY ?? 0) * frame.height }, { scale: story.photoScale ?? 1 }] }]} resizeMode="cover" /> : null}
    </View>
  );
}

function StoryVideo({ story, paused, muted = true, volume = 1, loop = false, surfaceType, source, onReady, onError, onProgress, onEnded }: Props & { source: VideoSource }) {
  // Latest callbacks for the player listeners, which are attached once per player.
  const callbacks = useRef<MediaCallbacks>({});
  callbacks.current = { onReady, onError, onProgress, onEnded };
  // Release the native player while another app is open; return loads lazily.
  const [appActive, setAppActive] = useState(() => AppState.currentState == null || AppState.currentState === 'active');
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  const playerSource = appActive ? source : null;
  const player = useVideoPlayer(playerSource, (instance) => {
    instance.loop = story.kind === 'boomerang' || loop;
    instance.muted = muted;
    instance.volume = Math.max(0, Math.min(1, volume));
    instance.timeUpdateEventInterval = 0.1;
  });
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    playerSource ? 'loading' : 'error'
  );
  const poster = story.image;
  const first = useRef(true);

  useEffect(() => {
    setStatus(playerSource ? 'loading' : 'error');
  }, [playerSource]);

  useEffect(() => {
    try {
      player.muted = muted;
      player.volume = Math.max(0, Math.min(1, volume));
    } catch {
      // A released player has no sound left to change.
    }
  }, [player, muted, volume]);

  useEffect(() => {
    const subscriptions = [
      player.addListener('statusChange', ({ status: next }) => {
        if (next === 'readyToPlay') {
          setStatus('ready');
          callbacks.current.onReady?.();
        }
        if (next === 'error') {
          setStatus('error');
          callbacks.current.onError?.();
        }
      }),
      player.addListener('timeUpdate', ({ currentTime }) => {
        const durationMs = Number.isFinite(player.duration) ? player.duration * 1000 : 0;
        callbacks.current.onProgress?.(currentTime * 1000, durationMs);
      }),
      player.addListener('playToEnd', () => callbacks.current.onEnded?.()),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [player]);

  useEffect(() => {
    try {
      if (paused) {
        player.pause();
        return;
      }
      // Browsers start muted to allow autoplay; the viewer can enable sound.
      player.play();
      first.current = false;
    } catch {
      // The native player may already be released when the editor closes.
    }
  }, [paused, player]);

  const playingEvent = useEvent(player, 'playingChange', { isPlaying: player.playing });
  // A browser can refuse to start a video with sound without a tap. When the
  // preview stays still, this button starts it and the sound is full.
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    if (paused || playingEvent.isPlaying) {
      setBlocked(false);
      return;
    }
    const timer = setTimeout(() => setBlocked(!player.playing), 900);
    return () => clearTimeout(timer);
  }, [paused, player, playingEvent.isPlaying]);

  return (
    <View style={styles.fill}>
      {poster ? <StoryThumbnail uri={poster} style={styles.fill} /> : null}
      {status !== 'error' ? (
        <VideoView
          player={player}
          style={styles.fill}
          nativeControls={false}
          surfaceType={surfaceType}
          contentFit="cover"
          pointerEvents="none"
        />
      ) : null}
      {/* Keeps the poster visible until the first frame. */}
      {status === 'loading' && !playingEvent.isPlaying ? <View style={styles.black} /> : null}
      {status === 'loading' && !playingEvent.isPlaying ? (
        <View style={styles.spinner} pointerEvents="none">
          <ActivityIndicator color="#FFFFFF" size="large" />
        </View>
      ) : null}
      {blocked && status !== 'error' ? (
        <RNPressable
          style={styles.playOverlay}
          onPress={() => {
            setBlocked(false);
            player.play();
          }}
          accessibilityRole="button"
          accessibilityLabel="Play the video">
          <View style={styles.playCircle}>
            <Ionicons name="play" size={26} color="#000000" />
          </View>
          <Text style={styles.playText}>Tap to play</Text>
        </RNPressable>
      ) : null}
    </View>
  );
}

export function StoryThumbnail({ uri, style }: { uri?: string | number; style?: StyleProp<ImageStyle> }) {
  const source = useStorySource(uri);
  if (!source) return null;
  return <Image source={typeof source === 'object' ? source : toImageSource(source)} style={style} resizeMode="cover" />;
}

/** Authenticated media needs headers on native and a blob URL in browsers. */
export function useStorySourceState(media: string | number | undefined): { source: VideoSource; failed: boolean } {
  const protectedMedia = typeof media === 'string' && Boolean(API_BASE_URL) && media.startsWith(`${API_BASE_URL}/media/`);
  const [resolved, setResolved] = useState<{ key: string | number | undefined; source: VideoSource; failed: boolean }>({
    key: media,
    source: protectedMedia ? null : (media ?? null),
    failed: false,
  });

  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    if (!protectedMedia || typeof media !== 'string') {
      setResolved({ key: media, source: media ?? null, failed: false });
      return;
    }
    setResolved({ key: media, source: null, failed: false });
    void (async () => {
      try {
        const token = await loadSession();
        if (!active) return;
        const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
        if (Platform.OS !== 'web') {
          setResolved({ key: media, source: { uri: media, headers }, failed: false });
          return;
        }
        const response = await fetch(media, { headers });
        if (!response.ok) {
          if (active) setResolved({ key: media, source: null, failed: true });
          return;
        }
        const blob = await response.blob();
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setResolved({ key: media, source: objectUrl, failed: false });
      } catch {
        if (active) setResolved({ key: media, source: null, failed: true });
      }
    })();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [media, protectedMedia]);
  if (resolved.key === media) return { source: resolved.source, failed: resolved.failed };
  return { source: protectedMedia ? null : (media ?? null), failed: false };
}

export function useStorySource(media: string | number | undefined): VideoSource {
  return useStorySourceState(media).source;
}

const styles = StyleSheet.create({
  fill: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
    backgroundColor: STORY.background,
  },
  textCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  textInner: {
    width: '100%',
    alignItems: 'center',
  },
  spinner: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  black: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: STORY.background,
  },
  playOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  playCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
