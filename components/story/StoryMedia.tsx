import { useEffect, useRef, useState } from 'react';
import { AppState, Image, Platform, StyleSheet, Text, View, type ImageStyle, type StyleProp } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import type { Story } from '@/lib/storyData';
import { toImageSource } from '@/lib/feed';
import { STORY } from '@/lib/storyTheme';
import { API_BASE_URL } from '@/lib/config';
import { getMediaAuthHeaders } from '@/lib/media-auth';
import { loadSession } from '@/lib/session';
import { RESUME_MEDIA_DELAY_MS } from '@/lib/resumeOptimizer';

/** Resolved story sources, so the next slide can start without a second blank load. */
const resolvedStorySources = new Map<string, VideoSource>();

function rememberStorySource(media: string, source: VideoSource) {
  if (source == null) return;
  resolvedStorySources.delete(media);
  resolvedStorySources.set(media, source);
  if (resolvedStorySources.size <= 8) return;
  const oldest = resolvedStorySources.keys().next().value;
  if (typeof oldest !== 'string') return;
  const stale = resolvedStorySources.get(oldest);
  resolvedStorySources.delete(oldest);
  if (typeof stale === 'string' && stale.startsWith('blob:') && stale !== source) {
    URL.revokeObjectURL(stale);
  }
}

function cachedStorySource(media: string | number | undefined): VideoSource | undefined {
  return typeof media === 'string' ? resolvedStorySources.get(media) : undefined;
}

function nativeStorySource(media: string, headers?: Record<string, string>): VideoSource {
  // Cache the file so the next slide, and a return to the previous one, can start from disk.
  return headers ? { uri: media, headers, useCaching: true } : { uri: media, useCaching: true };
}

type Props = {
  story: Pick<Story, 'kind' | 'image' | 'video' | 'background' | 'photoX' | 'photoY' | 'photoScale'>;
  /** Texture-backed video lets Android composite editor layers over the clip. */
  surfaceType?: 'surfaceView' | 'textureView';
  paused: boolean;
  /** False while this player is warming the next slide and must not drive the viewer. */
  active?: boolean;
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

/** Dark skeleton shown while the first frame loads. It is never a white circle. */
function StorySkeleton() {
  return (
    <View style={[styles.fill, styles.skeletonCover]} pointerEvents="none">
      <LinearGradient
        colors={['#161616', '#0C0C0C', '#181818']}
        locations={[0, 0.55, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.skeletonRing} />
      <View style={styles.skeletonBarWide} />
      <View style={styles.skeletonBarShort} />
    </View>
  );
}

/** Dark fallback shown when a story photo or video cannot be loaded. */
function StoryFallback() {
  return (
    <View style={[styles.fill, styles.fallback]} pointerEvents="none">
      <LinearGradient colors={['#1B1B1B', '#090909']} style={StyleSheet.absoluteFill} />
      <Text style={styles.fallbackText}>Story unavailable</Text>
    </View>
  );
}

/**
 * Photo, video, boomerang or a coloured text card, full-bleed under the UI.
 * The viewer owns the timer and sound setting; the player follows `paused`.
 * Every surface is black or dark so a loading or failed slide never flashes white.
 */
export function StoryMedia({ story, paused, active = true, muted = true, volume = 1, loop = false, surfaceType, onReady, onError, onProgress, onEnded }: Props) {
  const media = story.kind === 'video' || story.kind === 'boomerang' ? story.video : story.image;
  const [retry, setRetry] = useState(0);
  const { source, failed: sourceFailed } = useStorySourceState(media, retry);
  const retried = useRef(false);
  const retryLoad = () => {
    if (retried.current) return false;
    retried.current = true;
    setRetry((count) => count + 1);
    return true;
  };
  useEffect(() => {
    retried.current = false;
    setRetry(0);
  }, [media]);
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const [photoLoaded, setPhotoLoaded] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const mediaKey = JSON.stringify(source ?? null) + String(sourceFailed);
  const isPhoto = story.kind !== 'video' && story.kind !== 'boomerang' && story.kind !== 'text';
  useEffect(() => {
    setPhotoLoaded(false);
    setPhotoFailed(false);
  }, [mediaKey]);
  const photoReadySent = useRef(false);
  useEffect(() => {
    if (!active) {
      photoReadySent.current = false;
      return;
    }
    if (!isPhoto || !photoLoaded || photoReadySent.current) return;
    photoReadySent.current = true;
    onReady?.();
  }, [active, isPhoto, photoLoaded, onReady]);

  // Only treat a missing source as an error after resolution has failed
  // (or for a permanently missing URL). A null source while authenticated
  // media is still resolving is loading, not failure.
  useEffect(() => {
    if (!active) return;
    if (isPhoto) {
      if (sourceFailed || (!source && !isProtectedPending(media))) {
        if (retryLoad()) return;
        setPhotoFailed(true);
        onError?.();
      }
      return;
    }
    if (story.kind !== 'video' && story.kind !== 'boomerang') return;
    if (sourceFailed || (!source && !isProtectedPending(media))) {
      if (retryLoad()) return;
      onError?.();
    }
  }, [active, isPhoto, source, sourceFailed, media, onError, story.kind, retry]);

  if (story.kind === 'video' || story.kind === 'boomerang') {
    // An empty Android player reports STATE_ENDED. That fired playToEnd as
    // soon as the viewer opened, and the last slide then closed back to Home.
    // Keep the skeleton up until the real clip URL is ready, and never mount
    // the player with a null source.
    if (!source && !sourceFailed) {
      return (
        <View style={[styles.fill, { backgroundColor: '#000000' }]}>
          <StorySkeleton />
        </View>
      );
    }
    if (sourceFailed || !source) {
      return (
        <View style={[styles.fill, { backgroundColor: '#000000' }]}>
          {active && retried.current ? <StoryFallback /> : <StorySkeleton />}
        </View>
      );
    }
    return <StoryVideo key={retry} story={story} paused={paused} active={active} muted={muted} volume={volume} loop={loop} surfaceType={surfaceType} source={source} sourceFailed={sourceFailed}
      onReady={onReady} onError={onError} onRetry={retryLoad} onProgress={onProgress} onEnded={onEnded} />;
  }

  if (story.kind === 'text') {
    return (
      <View style={[styles.fill, styles.textCard, { backgroundColor: story.background ?? '#1D3B53' }]}>
        <View style={styles.textInner}>{/* Text is rendered by the viewer. */}</View>
      </View>
    );
  }

  return (
    <View style={[styles.fill, { backgroundColor: '#000000' }]} onLayout={(event) => setFrame({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}>
      {photoFailed ? (
        <StoryFallback />
      ) : (
        <>
          {!photoLoaded && active ? <StorySkeleton /> : null}
          {source ? (
            <Image
              onLoad={() => {
                setPhotoLoaded(true);
                if (active) onReady?.();
              }}
              onError={() => {
                setPhotoFailed(true);
                onError?.();
              }}
              source={typeof source === 'string' || typeof source === 'number' ? toImageSource(source) : source}
              style={[
                styles.fill,
                { opacity: photoLoaded ? 1 : 0 },
                {
                  transform: [
                    { translateX: (story.photoX ?? 0) * frame.width },
                    { translateY: (story.photoY ?? 0) * frame.height },
                    { scale: story.photoScale ?? 1 },
                  ],
                },
              ]}
              resizeMode="cover"
            />
          ) : null}
        </>
      )}
    </View>
  );
}

function isProtectedPending(media: string | number | undefined): boolean {
  if (typeof media !== 'string' || !API_BASE_URL) return false;
  if (/\/media\/ai-character\//.test(media)) return false;
  return media.startsWith(`${API_BASE_URL}/media/`);
}

function StoryVideo({ story, paused, active = true, muted = true, volume = 1, loop = false, surfaceType, source, sourceFailed = false, onReady, onError, onRetry, onProgress, onEnded }: Props & { source: VideoSource; sourceFailed?: boolean; onRetry?: () => boolean }) {
  // Latest callbacks for the player listeners, which are attached once per player.
  const callbacks = useRef<MediaCallbacks & { onRetry?: () => boolean }>({});
  callbacks.current = { onReady, onError, onRetry, onProgress, onEnded };
  const activeRef = useRef(active);
  activeRef.current = active;
  // Release the native player while another app is open; return loads lazily.
  const [appActive, setAppActive] = useState(() => AppState.currentState == null || AppState.currentState === 'active');
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let resumeTimer: ReturnType<typeof setTimeout> | null = null;
    const subscription = AppState.addEventListener('change', (state) => {
      if (resumeTimer) { clearTimeout(resumeTimer); resumeTimer = null; }
      if (state !== 'active') {
        setAppActive(false);
        return;
      }
      // Paint the first frame before the native player loads the video again.
      resumeTimer = setTimeout(() => {
        resumeTimer = null;
        if (AppState.currentState === 'active') setAppActive(true);
      }, RESUME_MEDIA_DELAY_MS);
    });
    return () => {
      if (resumeTimer) clearTimeout(resumeTimer);
      subscription.remove();
    };
  }, []);
  const playerSource = appActive ? source : null;
  const player = useVideoPlayer(playerSource, (instance) => {
    instance.loop = story.kind === 'boomerang' || loop;
    instance.muted = muted;
    instance.volume = Math.max(0, Math.min(1, volume));
    // Time updates run only while the clip is playing in the foreground.
    instance.timeUpdateEventInterval = 0;
  });
  // Stay in 'loading' while the source is still resolving for protected media.
  // Only go to 'error' after resolution has explicitly failed or the player errors.
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(() => {
    if (sourceFailed) return 'error';
    if (playerSource) return 'loading';
    return 'loading'; // pending resolution is loading, not error
  });
  const poster = story.image;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    if (sourceFailed) {
      setStatus('error');
      return;
    }
    setStatus(playerSource ? 'loading' : 'loading');
  }, [playerSource, sourceFailed]);

  useEffect(() => {
    if (status !== 'error' || !active) return;
    // A slide that failed while it was warming gets one fresh load when it is shown.
    if (callbacks.current.onRetry?.()) return;
    callbacks.current.onError?.();
  }, [status, active]);

  useEffect(() => {
    try {
      player.muted = muted;
      player.volume = Math.max(0, Math.min(1, volume));
    } catch {
      // A released player has no sound left to change.
    }
  }, [player, muted, volume]);

  // Stop the time-update event stream on pause and in the background so a
  // resumed story does not flush queued native events.
  useEffect(() => {
    try {
      player.timeUpdateEventInterval = appActive && !paused ? 0.1 : 0;
    } catch {
      // A released player is already stopped.
    }
  }, [appActive, paused, player]);

  useEffect(() => {
    const markReady = (startPlayback: boolean) => {
      setStatus('ready');
      callbacks.current.onReady?.();
      // Start as soon as the clip can play, without waiting for a tap.
      if (startPlayback && !pausedRef.current) {
        try { player.play(); } catch { /* released player */ }
      }
    };
    const markError = () => {
      setStatus('error');
      // Hidden warm players recover when they become the slide on screen.
      if (!activeRef.current) return;
      if (callbacks.current.onRetry?.()) return;
      callbacks.current.onError?.();
    };
    const subscriptions = [
      player.addListener('statusChange', ({ status: next }) => {
        if (next === 'readyToPlay') markReady(true);
        if (next === 'error') markError();
      }),
      player.addListener('playingChange', ({ isPlaying }) => {
        if (isPlaying) markReady(false);
      }),
      player.addListener('timeUpdate', ({ currentTime }) => {
        const durationMs = Number.isFinite(player.duration) ? player.duration * 1000 : 0;
        callbacks.current.onProgress?.(currentTime * 1000, durationMs);
      }),
      player.addListener('playToEnd', () => {
        // ExoPlayer also enters STATE_ENDED for an empty playlist. That is
        // not the end of the story clip, so the viewer must stay open.
        let duration = 0;
        let position = 0;
        try {
          duration = Number(player.duration);
          position = Number(player.currentTime);
        } catch {
          return;
        }
        if (!Number.isFinite(duration) || duration < 0.25) return;
        if (!Number.isFinite(position) || position < Math.min(duration - 0.35, duration * 0.85)) return;
        callbacks.current.onEnded?.();
      }),
    ];
    // The native player can be ready before the listeners attach. Read its
    // current status once so a fast local load never stays on the skeleton.
    try {
      if (player.status === 'readyToPlay') markReady(true);
      else if (player.status === 'error') markError();
    } catch {
      // A released player has no status left to read.
    }
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [player]);

  // A slow clip is still loading. Marking it unavailable after 12 seconds
  // made the next story, and a return to the previous one, show the failure page.
  useEffect(() => {
    if (!active || status !== 'loading') return;
    const timer = setTimeout(() => {
      try {
        if (player.status === 'readyToPlay' || player.playing) {
          setStatus('ready');
          callbacks.current.onReady?.();
          return;
        }
        if (player.status === 'error') {
          setStatus('error');
          return;
        }
      } catch {
        // The player is gone; the slide can try once more.
      }
      callbacks.current.onRetry?.();
    }, 12000);
    return () => clearTimeout(timer);
  }, [active, status, player]);

  const wasActive = useRef(active);
  useEffect(() => {
    const becameActive = active && !wasActive.current;
    wasActive.current = active;
    if (!becameActive) return;
    if (status === 'error') {
      callbacks.current.onRetry?.();
      return;
    }
    // A warmed slide starts from the beginning when it becomes the one on screen.
    try {
      if ((Number(player.currentTime) || 0) > 0.05) player.currentTime = 0;
    } catch { /* released player */ }
    if (status === 'ready') callbacks.current.onReady?.();
  }, [active, player, status]);

  useEffect(() => {
    try {
      if (paused) {
        player.pause();
        return;
      }
      // The video starts muted, so playback starts without a tap.
      player.play();
    } catch {
      // The native player may already be released when the editor closes.
    }
  }, [paused, player]);

  const playingEvent = useEvent(player, 'playingChange', { isPlaying: player.playing });

  return (
    <View style={[styles.fill, { backgroundColor: '#000000' }]}>
      {poster ? <StoryThumbnail uri={poster} style={styles.fill} /> : null}
      {status !== 'error' ? (
        <VideoView
          player={player}
          style={styles.fill}
          nativeControls={false}
          // A plain SurfaceView stays black under the viewer's filter layer on
          // Android, while the clip itself is playing. A texture renders inside
          // the view tree, so the filter and the story layers composite over it.
          surfaceType={surfaceType ?? (Platform.OS === 'android' ? 'textureView' : undefined)}
          contentFit="cover"
          pointerEvents="none"
        />
      ) : null}
      {/* Cover the empty texture only until this clip can paint. A warmed clip
          is already ready, so the next slide does not flash the loading frame. */}
      {active && status === 'loading' && !playingEvent.isPlaying ? <StorySkeleton /> : null}
      {active && status === 'error' ? <StoryFallback /> : null}
    </View>
  );
}

export function StoryThumbnail({ uri, style }: { uri?: string | number; style?: StyleProp<ImageStyle> }) {
  const source = useStorySource(uri);
  if (!source) return null;
  return <Image source={typeof source === 'object' ? source : toImageSource(source)} style={style} resizeMode="cover" />;
}

/** Authenticated media needs headers on native and a blob URL in browsers. */
export function useStorySourceState(media: string | number | undefined, retry = 0): { source: VideoSource; failed: boolean } {
  // AI-character story media is public, like avatars. It needs no session
  // header and must not wait for session restore before it starts loading.
  const publicAiMedia = typeof media === 'string' && /\/media\/ai-character\//.test(media);
  const protectedMedia = !publicAiMedia && typeof media === 'string' && Boolean(API_BASE_URL) && media.startsWith(`${API_BASE_URL}/media/`);
  const cached = cachedStorySource(media);
  const nativeHeaders = protectedMedia && Platform.OS !== 'web' ? getMediaAuthHeaders() : undefined;
  const immediate = cached
    ?? (protectedMedia && Platform.OS !== 'web' && typeof media === 'string' && nativeHeaders
      ? nativeStorySource(media, nativeHeaders)
      : protectedMedia ? null : (media ?? null));
  const [resolved, setResolved] = useState<{ key: string | number | undefined; source: VideoSource; failed: boolean }>({
    key: media,
    source: immediate,
    failed: false,
  });

  useEffect(() => {
    let active = true;
    if (!protectedMedia || typeof media !== 'string') {
      setResolved({ key: media, source: media ?? null, failed: false });
      return;
    }
    const ready = cachedStorySource(media);
    if (ready) {
      setResolved({ key: media, source: ready, failed: false });
      return;
    }
    // A native clip can start with the token the feed already loaded. Clearing
    // the source here left the next slide on the black loading skeleton.
    const headersNow = Platform.OS !== 'web' ? getMediaAuthHeaders() : undefined;
    if (Platform.OS !== 'web' && headersNow) {
      const source = nativeStorySource(media, headersNow);
      rememberStorySource(media, source);
      setResolved({ key: media, source, failed: false });
    } else {
      setResolved({ key: media, source: null, failed: false });
    }
    void (async () => {
      try {
        const token = await loadSession();
        if (!active) return;
        const headers = token ? { Authorization: `Bearer ${token}` } : getMediaAuthHeaders();
        if (Platform.OS !== 'web') {
          const source = nativeStorySource(media, headers);
          const current = cachedStorySource(media);
          const same = current && typeof current === 'object' && current !== null && 'uri' in current
            && current.uri === media
            && JSON.stringify(('headers' in current ? current.headers : null) ?? null) === JSON.stringify(headers ?? null);
          // Replacing the source restarts the player and shows the loading frame again.
          if (same) return;
          rememberStorySource(media, source);
          setResolved({ key: media, source, failed: false });
          return;
        }
        const response = await fetch(media, { headers });
        if (!response.ok) {
          if (active) setResolved({ key: media, source: null, failed: true });
          return;
        }
        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        rememberStorySource(media, objectUrl);
        if (!active) return;
        setResolved({ key: media, source: objectUrl, failed: false });
      } catch {
        if (active) setResolved({ key: media, source: null, failed: true });
      }
    })();
    return () => {
      active = false;
    };
  }, [media, protectedMedia, retry]);
  if (resolved.key === media) return { source: resolved.source, failed: resolved.failed };
  const again = cachedStorySource(media);
  if (again) return { source: again, failed: false };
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
  skeletonCover: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0A0A0A',
  },
  skeletonRing: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#1E1E1E',
    borderWidth: 2,
    borderColor: '#262626',
  },
  skeletonBarWide: {
    marginTop: 22,
    width: 168,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#1F1F1F',
  },
  skeletonBarShort: {
    marginTop: 10,
    width: 108,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#191919',
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#090909',
  },
  fallbackText: {
    color: STORY.muted,
    fontSize: 14,
    fontWeight: '600',
  },
});
