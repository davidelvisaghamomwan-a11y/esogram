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
  return headers ? { uri: media, headers } : { uri: media };
}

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
  /** The media is ready, even when no onReady listener is attached yet. */
  onLoaded?: () => void;
  /** The media could not load. The viewer decides what to show next. */
  onError?: () => void;
  /** Playback position and length of a video, in milliseconds. */
  onProgress?: (positionMs: number, durationMs: number) => void;
  /** A video reached its end (it does not loop in the viewer). */
  onEnded?: () => void;
};

type MediaCallbacks = Pick<Props, 'onReady' | 'onLoaded' | 'onError' | 'onProgress' | 'onEnded'>;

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
export function StoryMedia({ story, paused, muted = true, volume = 1, loop = false, surfaceType, onReady, onLoaded, onError, onProgress, onEnded }: Props) {
  const media = story.kind === 'video' || story.kind === 'boomerang' ? story.video : story.image;
  const { source, failed: sourceFailed } = useStorySourceState(media);
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const [photoLoaded, setPhotoLoaded] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const photoLoadedNotified = useRef(false);
  const photoReadyNotified = useRef(false);
  const mediaKey = JSON.stringify(source ?? null) + String(sourceFailed);
  const isPhoto = story.kind !== 'video' && story.kind !== 'boomerang' && story.kind !== 'text';
  useEffect(() => {
    setPhotoLoaded(false);
    setPhotoFailed(false);
    photoLoadedNotified.current = false;
    photoReadyNotified.current = false;
  }, [mediaKey]);

  // A warm page loads first; tell the viewer as soon as it becomes active.
  useEffect(() => {
    if (!photoLoaded) {
      photoLoadedNotified.current = false;
      photoReadyNotified.current = false;
      return;
    }
    if (onLoaded && !photoLoadedNotified.current) {
      photoLoadedNotified.current = true;
      onLoaded();
    }
    if (!onReady) {
      photoReadyNotified.current = false;
      return;
    }
    if (photoReadyNotified.current) return;
    photoReadyNotified.current = true;
    onReady();
  }, [photoLoaded, onLoaded, onReady]);

  // Only treat a missing source as an error after resolution has failed
  // (or for a permanently missing URL). A null source while authenticated
  // media is still resolving is loading, not failure. A local file URI that
  // fails to load stays in loading state: it is never reported as an error.
  useEffect(() => {
    if (isLocalMedia(media)) return;
    if (isPhoto) {
      if (sourceFailed || (!source && !isProtectedPending(media))) {
        setPhotoFailed(true);
        onError?.();
      }
      return;
    }
    if (story.kind !== 'video' && story.kind !== 'boomerang') return;
    if (sourceFailed || (!source && !isProtectedPending(media))) {
      onError?.();
    }
  }, [isPhoto, source, sourceFailed, media, onError, story.kind]);

  if (story.kind === 'video' || story.kind === 'boomerang') {
    // An empty Android player reports STATE_ENDED. That fired playToEnd as
    // soon as the viewer opened, and the last slide then closed back to Home.
    // Never mount the player with a null source. While the source resolves,
    // show the poster frame if there is one; the skeleton is the last resort.
    if (!source && !sourceFailed) {
      return (
        <View style={[styles.fill, { backgroundColor: '#000000' }]}>
          {story.image ? <StoryThumbnail uri={story.image} style={styles.fill} onLoad={onLoaded} /> : <StorySkeleton />}
        </View>
      );
    }
    if (sourceFailed || !source) {
      return (
        <View style={[styles.fill, { backgroundColor: '#000000' }]}>
          <StoryFallback />
        </View>
      );
    }
    return <StoryVideo story={story} paused={paused} muted={muted} volume={volume} loop={loop} surfaceType={surfaceType} source={source} sourceFailed={sourceFailed}
      onReady={onReady} onLoaded={onLoaded} onError={isLocalMedia(media) ? undefined : onError} onProgress={onProgress} onEnded={onEnded} />;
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
          {!photoLoaded ? <StorySkeleton /> : null}
          {source ? (
            <Image
              onLoad={() => {
                setPhotoLoaded(true);
              }}
              onError={() => {
                // A local file URI stays in loading state; never report it as an error.
                if (isLocalMedia(media)) return;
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

/** A URI that points at a file on this device, not at a server URL. */
function isLocalMedia(media: string | number | undefined): boolean {
  return typeof media === 'string' && /^(file|content|ph|assets-library):/i.test(media);
}

function StoryVideo({ story, paused, muted = true, volume = 1, loop = false, surfaceType, source, sourceFailed = false, onReady, onLoaded, onError, onProgress, onEnded }: Props & { source: VideoSource; sourceFailed?: boolean }) {
  // Latest callbacks for the player listeners, which are attached once per player.
  const callbacks = useRef<MediaCallbacks>({});
  callbacks.current = { onReady, onLoaded, onError, onProgress, onEnded };
  const loadedNotified = useRef(false);
  const readyNotified = useRef(false);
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
  // The poster frame counts as a shown frame: the old slide must get out of
  // the way as soon as the poster paints, not wait for the video decoder.
  const [posterLoaded, setPosterLoaded] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  useEffect(() => {
    setPosterLoaded(false);
    setPosterFailed(false);
    loadedNotified.current = false;
  }, [poster]);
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
    if (status !== 'error') return;
    callbacks.current.onError?.();
  }, [status]);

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
      if (!loadedNotified.current) {
        loadedNotified.current = true;
        callbacks.current.onLoaded?.();
      }
      if (callbacks.current.onReady && !readyNotified.current) {
        readyNotified.current = true;
        callbacks.current.onReady();
      }
      // Start as soon as the clip can play, without waiting for a tap.
      if (startPlayback && !pausedRef.current) {
        try { player.play(); } catch { /* released player */ }
      }
    };
    const markError = () => {
      setStatus('error');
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

  // A clip can become ready while its page is still a warm, paused neighbour.
  // When the page becomes active, tell the viewer without reloading the clip.
  // A loaded poster also counts as a shown frame, so a slow clip no longer
  // holds the previous slide on screen. Only the player itself marks the
  // slide ready, so the progress bar and timer start with the real clip.
  useEffect(() => {
    if (status !== 'ready' && !posterLoaded) {
      loadedNotified.current = false;
      readyNotified.current = false;
      return;
    }
    if (onLoaded && !loadedNotified.current) {
      loadedNotified.current = true;
      onLoaded();
    }
    if (status !== 'ready') return;
    if (!onReady) {
      readyNotified.current = false;
      return;
    }
    if (readyNotified.current) return;
    readyNotified.current = true;
    onReady();
  }, [status, posterLoaded, onLoaded, onReady]);

  // A slow clip stays in the loading state for as long as it needs. It is
  // never treated as an error: an error advances or closes the viewer.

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
      {/* The poster sits above the player, not behind it: an empty native
          player draws an opaque black frame and would hide it. The poster
          leaves as soon as the clip plays. The dark skeleton is the last
          resort, only when there is no poster or the poster failed. */}
      {poster && !playingEvent.isPlaying && status !== 'error' ? (
        <StoryThumbnail
          uri={poster}
          style={styles.fill}
          onLoad={() => setPosterLoaded(true)}
          onError={() => setPosterFailed(true)}
        />
      ) : null}
      {status === 'loading' && !playingEvent.isPlaying && (!poster || posterFailed) ? <StorySkeleton /> : null}
      {status === 'error' ? <StoryFallback /> : null}
    </View>
  );
}

export function StoryThumbnail({ uri, style, onLoad, onError }: { uri?: string | number; style?: StyleProp<ImageStyle>; onLoad?: () => void; onError?: () => void }) {
  const source = useStorySource(uri);
  if (!source) return null;
  return <Image source={typeof source === 'object' ? source : toImageSource(source)} style={style} resizeMode="cover" onLoad={onLoad} onError={onError} />;
}

/** Authenticated media needs headers on native and a blob URL in browsers. */
export function useStorySourceState(media: string | number | undefined): { source: VideoSource; failed: boolean } {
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
  }, [media, protectedMedia]);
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
