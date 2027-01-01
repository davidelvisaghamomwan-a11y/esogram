import { useRankingWatch } from '@/lib/hooks/useRankingWatch';
import { loadSession } from '@/lib/session';
/**
 * One video in the feed.
 *
 * Rules that make it feel like Instagram:
 *   - It fills the full media width with no side margins and centre-crops the
 *     clip to its box (9:16 tall for vertical video, capped at 76% of the
 *     screen height; 16:9 or less for landscape).
 *   - It plays only while the card is visible (the feed gives `active`), and it
 *     always starts muted. The speaker button changes the sound for every feed
 *     video. A tap opens the full-screen Reel; Back returns to the same feed spot.
 *   - One tap opens the full-screen Reel player on this post; a double tap
 *     likes. With Auto-play turned off, the first tap starts the clip instead.
 *   - A clip longer than 60s offers "Watch more" → the full-screen player.
 *   - A failed clip keeps the poster and retries quietly (no text, no button).
 *
 * The project uses `expo-video` (already installed and used by Reels), not the
 * older `expo-av`. The behaviour is the same: one player per card, no native
 * controls, COVER fit and a loop.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image as CachedImage } from 'expo-image';
import { router } from 'expo-router';
import { useEvent } from 'expo';
import { useIsFocused } from '@react-navigation/native';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import * as Haptics from 'expo-haptics';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  Platform,
  Pressable as RNPressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Icon } from '@/components/Icon';
import { MuteButton } from './MuteButton';
import { toImageSource, type MediaSource, type PostAudio } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { clampVolume, getTrackStreamUrl } from '@/lib/audioPlayback';
import { useFeedVideoStore } from '@/store/feedVideoStore';
import { canReuseFeedVideoCache, feedVideoSource, isWorkerVideo } from '@/lib/media/feedPlayback';
import { prepareFeedReelOpen } from '@/lib/feedReelOpen';
import { API_BASE_URL } from '@/lib/config';
import { getCachedVideoUri, getCachedVideoUriSync } from '@/lib/videoCache';
import { needsWatchMore } from '@/lib/mockFeedVideo';
import { useProfileViewer } from '@/components/profile/ProfileViewerContext';

type Labels = { play: string; pause: string; mute: string; unmute: string };

/** Quiet automatic retries per clip before the card rests on its poster. */
const MAX_SILENT_RETRIES = 3;

type Props = {
  source: VideoSource;
  /** Still frame shown before the first video frame is ready. */
  poster?: MediaSource | null;
  audio?: PostAudio;
  /** Width of the media column; the height keeps the video's own ratio. */
  width: number;
  height: number;
  /** True while this post is the visible one in the feed. */
  active: boolean;
  /** Prepare this video without playing it. */
  prepare?: boolean;
  onPlaybackStarted?: (postId: string) => void;
  labels: Labels;
  onDoubleTapLike: () => void;
  /** Post id, used by Watch more (/reel/:postId). */
  postId?: string;
  openReelOnTap?: boolean;
  /** People tagged in the post; shown as chips on a single tap. */
  taggedUsers?: string[];
};

export function PostVideoPlayer({
  source,
  poster,
  audio,
  width,
  height,
  active,
  prepare = false,
  onPlaybackStarted,
  labels,
  onDoubleTapLike,
  postId,
  openReelOnTap = false,
  taggedUsers = [],
}: Props) {
  const theme = useTheme();
  const profileViewer = useProfileViewer();
  const isMutedGlobal = useFeedVideoStore((state) => state.isMutedGlobal);
  const autoplay = useFeedVideoStore((state) => state.autoplay);
  const dataSaver = useFeedVideoStore((state) => state.dataSaver);
  const toggleMute = useFeedVideoStore((state) => state.toggleMute);
  const setMuted = useFeedVideoStore((state) => state.setMuted);

  // Pick the saved quality before the first request. Reuse an existing Reel
  // cache entry without waiting for it before starting a network stream.
  const networkSource = useMemo(() => feedVideoSource(source, dataSaver), [source, dataSaver]);
  const networkUri = typeof networkSource === 'string' ? networkSource :
    typeof networkSource === 'object' && networkSource ? networkSource.uri : undefined;
  const posterUri = typeof poster === 'object' && poster ? poster.uri : poster;
  const originalUri = typeof source === 'string' ? source : typeof source === 'object' && source ? source.uri : source;
  const visiblePoster = posterUri && posterUri !== originalUri ? poster : null;
  const cacheable = canReuseFeedVideoCache(networkSource, dataSaver, API_BASE_URL);
  const [cacheHit, setCacheHit] = useState<{ url: string; local: string } | null>(() => {
    if (Platform.OS !== 'android' || !cacheable || !networkUri) return null;
    const local = getCachedVideoUriSync(networkUri);
    return local ? { url: networkUri, local } : null;
  });
  const rejectedCache = useRef<string | null>(null);
  const localUri = cacheable && cacheHit && cacheHit.url === networkUri ? cacheHit.local : null;
  const playbackSource = localUri ? { uri: localUri } : networkSource;
  // Keep a native player only for the visible card and the one prepared next.
  // Off-screen cards release their source, so fast scrolling never stacks
  // decoders or leaves several players competing for the main thread.
  const [appActive, setAppActive] = useState(() => AppState.currentState == null || AppState.currentState === 'active');
  const screenFocused = useIsFocused();
  const shouldLoadAudio = active && screenFocused;
  // A hidden tab keeps its cards mounted. Do not reload a prepared or visible
  // video after resume while that screen is not on top.
  const shouldLoad = screenFocused && (shouldLoadAudio || prepare) && appActive;

  const player = useVideoPlayer(shouldLoad ? playbackSource : null, (instance) => {
    instance.loop = true;
    instance.muted = true;
    // Time updates are enabled only while this card is on screen and active.
    instance.timeUpdateEventInterval = 0;
    // Start after a small buffer so the clip plays sooner on mobile data.
    if (Platform.OS !== 'web') {
      try {
        instance.bufferOptions = { preferredForwardBufferDuration: 6, minBufferForPlayback: 0.15 };
      } catch {
        // An older native module keeps its own buffer defaults.
      }
    }
  });
  const audioPlayer = useVideoPlayer(null, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });

  // Every mounted card keeps its players alive in a hidden tab or in the
  // background. A running time-update interval emits native events to JS
  // several times a second per player, and those events pile up until the app
  // returns. Enable the interval only for the visible card while the app is
  // active, so resume has no queued media events to flush.
  useEffect(() => {
    try {
      player.timeUpdateEventInterval = active && screenFocused && appActive ? 0.25 : 0;
    } catch { /* Player already released. */ }
  }, [active, appActive, player, screenFocused]);

  useEffect(() => {
    try {
      audioPlayer.timeUpdateEventInterval = shouldLoadAudio && appActive ? 0.25 : 0;
    } catch { /* Player already released. */ }
  }, [appActive, audioPlayer, shouldLoadAudio]);

  const [audioReady, setAudioReady] = useState(false);
  const audioSelection = useRef<string | null>(null);
  // Only used when Auto-play is off: the first tap starts this card.
  const [startedByUser, setStartedByUser] = useState(false);
  const [showTags, setShowTags] = useState(false);
  const [failed, setFailed] = useState(false);
  const lastTap = useRef(0);
  // A single tap waits for the double-tap window before it opens the Reel.
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tagTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedback = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(0)).current;
  // Silent recovery: a few quiet reloads with a short back-off. Nothing is
  // written on screen; the poster stays until a frame plays.
  const retryAttempts = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // useEvent retains its last value when the source creates a new player.
  // Read the current player so an old cache error cannot poison its fallback.
  useRankingWatch(postId, player, !profileViewer.active && active && appActive);
  useEvent(player, 'playingChange', { isPlaying: player.playing });
  useEvent(player, 'statusChange', { status: player.status });
  const isPlaying = player.playing;
  const status = player.status;
  const startedCallback = useRef(onPlaybackStarted);
  startedCallback.current = onPlaybackStarted;
  useEffect(() => {
    if (active && isPlaying && postId) startedCallback.current?.(postId);
  }, [active, isPlaying, postId]);
  const { status: audioStatus } = useEvent(audioPlayer, 'statusChange', {
    status: audioPlayer.status,
  });
  const { currentTime: audioTime } = useEvent(audioPlayer, 'timeUpdate', {
    currentTime: 0, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0,
  });
  // The player reports every 250ms, so the bar and the clock move smoothly.
  const { currentTime } = useEvent(player, 'timeUpdate', {
    currentTime: 0,
    currentLiveTimestamp: null,
    currentOffsetFromLive: null,
    bufferedPosition: 0,
  });

  const previousVideoTime = useRef(0);
  useEffect(() => {
    const wrapped = previousVideoTime.current > currentTime + 0.3;
    previousVideoTime.current = currentTime;
    if (wrapped && active && audioReady && audio?.loopToFit) {
      try { audioPlayer.currentTime = 0; } catch { /* Player already released. */ }
    }
  }, [active, audio?.loopToFit, audioPlayer, audioReady, currentTime]);

  const duration = Number.isFinite(player.duration) ? player.duration : 0;
  // A tall file is the 1080-class source; the Worker may still send 480.
  const isHd = height >= 900;
  const longClip = needsWatchMore(duration);

  // One global mute choice, with the editor's mix levels under it.
  useEffect(() => {
    const videoLevel = clampVolume(audio?.videoVolume);
    // A post made with Sound off keeps its music label but plays no added music.
    const musicLevel = audio?.musicMuted ? 0 : clampVolume(audio?.musicVolume);
    player.muted = isMutedGlobal || videoLevel <= 0;
    player.volume = videoLevel;
    audioPlayer.volume = musicLevel;
    audioPlayer.muted = isMutedGlobal || !audio?.id || audio?.musicMuted || musicLevel <= 0;
  }, [audio?.id, audio?.musicMuted, audio?.musicVolume, audio?.videoVolume, audioPlayer, isMutedGlobal, player]);

  // A disk hit can replace a stream that has not started, but never interrupt
  // a video that is already playing. A failed or stale cache falls back below.
  useEffect(() => {
    if (!shouldLoad || Platform.OS === 'web' || !cacheable || !networkUri || localUri || rejectedCache.current === networkUri) return;
    let alive = true;
    void getCachedVideoUri(networkUri).then((local) => {
      if (!alive || !local) return;
      try {
        if (player.playing || player.currentTime > 0.05) return;
        setCacheHit({ url: networkUri, local });
      } catch {
        // The player was released during a route change.
      }
    });
    return () => { alive = false; };
  }, [cacheable, localUri, networkUri, player, shouldLoad]);

  // A new clip starts with a fresh set of quiet retries.
  useEffect(() => {
    setFailed(false);
    fade.setValue(0);
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = null;
    retryAttempts.current = 0;
  }, [fade, networkUri, player]);

  // Request the clip again. Back-off is 1s, 2s, 4s; after the last try the card
  // rests on its poster until the viewer scrolls back to it or taps it.
  const reloadClip = async () => {
    if (!source) return;
    // A broken saved copy or a quality override can mask a working original.
    const original = typeof source === 'string' ? { uri: source } : source;
    setFailed(false);
    try {
      let next = original;
      if (Platform.OS !== 'web' && typeof original === 'object' && isWorkerVideo(original, API_BASE_URL)) {
        const token = await loadSession(true);
        if (token) next = { ...original, headers: { ...original.headers, Authorization: `Bearer ${token}` } };
      }
      await player.replaceAsync(next);
      // The ready-to-play effect checks current visibility after the reload.
    } catch {
      scheduleRetry();
    }
  };

  const scheduleRetry = () => {
    if (retryTimer.current) return;
    if (retryAttempts.current >= MAX_SILENT_RETRIES) {
      setFailed(true);
      return;
    }
    retryAttempts.current += 1;
    const delay = 1000 * 2 ** (retryAttempts.current - 1);
    retryTimer.current = setTimeout(() => {
      retryTimer.current = null;
      void reloadClip();
    }, delay);
  };

  // Latest retry handlers for effects and timers, so they never act on a stale render.
  const retryHandlers = useRef({ failed, reloadClip, scheduleRetry });
  retryHandlers.current = { failed, reloadClip, scheduleRetry };

  // A stalled request on a weak network retries quietly instead of freezing
  // on the first frame.
  useEffect(() => {
    if (!active || failed || (!autoplay && !startedByUser)) return;
    if (isPlaying || status === 'readyToPlay') return;
    const timer = setTimeout(() => {
      if (active && !player.playing && player.status !== 'readyToPlay') retryHandlers.current.scheduleRetry();
    }, 15000);
    return () => clearTimeout(timer);
  }, [active, autoplay, failed, isPlaying, player, startedByUser, status]);

  // Scrolling back to a card retries it quietly, with a fresh set of attempts.
  const wasActive = useRef(active);
  useEffect(() => {
    const becameActive = active && !wasActive.current;
    wasActive.current = active;
    if (!becameActive) return;
    retryAttempts.current = 0;
    if (retryHandlers.current.failed) void retryHandlers.current.reloadClip();
  }, [active]);

  // The optional soundtrack (a licensed track) starts with the video.
  // No pause in cleanup: expo-video releases its player on unmount, and a call
  // on that released object crashes Android when a feed card scrolls away.
  useEffect(() => {
    setAudioReady(false);
    if (!shouldLoadAudio) {
      audioSelection.current = null;
      try { audioPlayer.pause(); audioPlayer.replace(null); } catch { /* Player already released. */ }
      return;
    }
    if (!audio?.id || audio.id.startsWith('audio-original-') || audio.musicMuted || audio.musicVolume === 0) return;
    const url = getTrackStreamUrl(audio.id);
    if (!url) return;
    try {
      audioSelection.current = null;
      audioPlayer.replace({ uri: url });
    } catch {
      // A missing soundtrack must never stop the video.
    }
  }, [appActive, audio?.id, audio?.musicMuted, audio?.musicVolume, audioPlayer, shouldLoadAudio]);

  useEffect(() => {
    if (!audio?.id) return;
    setAudioReady(audioStatus === 'readyToPlay');
  }, [audio?.id, audioStatus]);

  // The editor stores the selected music segment separately from the video.
  useEffect(() => {
    if (!audioReady) return;
    try {
      const selection = JSON.stringify([audio?.id, audio?.startTime, audio?.duration]);
      if (audioSelection.current === selection) return;
      const start = Math.max(0, Number(audio?.startTime) || 0);
      audioPlayer.loop = audio?.loopToFit || !(audio?.duration && audio.duration > 0);
      audioPlayer.currentTime = start;
      audioSelection.current = selection;
    } catch { /* A released player is already stopping. */ }
  }, [audio?.duration, audio?.id, audio?.loopToFit, audio?.startTime, audioPlayer, audioReady]);

  useEffect(() => {
    const start = Math.max(0, Number(audio?.startTime) || 0);
    const duration = Number(audio?.duration) || 0;
    if (audio?.loopToFit || !audioReady || !active || duration <= 0 || audioTime < start + duration - 0.02) return;
    try { audioPlayer.currentTime = start; } catch { /* The player may have been released. */ }
  }, [active, audio?.duration, audio?.loopToFit, audio?.startTime, audioPlayer, audioReady, audioTime]);

  /**
   * Autoplay ON: play when visible, muted. Autoplay OFF: wait for a tap, and do
   * not restart on a scroll back.
   * A phone call or the app switcher pauses the video, then it resumes when the
   * screen is active again and the card is still visible.
   */
  useEffect(() => {
    let resumeTimer: ReturnType<typeof setTimeout> | null = null;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') {
        if (resumeTimer) { clearTimeout(resumeTimer); resumeTimer = null; }
        setAppActive(false);
        try { player.pause(); audioPlayer.pause(); } catch { /* Player already released. */ }
        return;
      }
      if (state === 'active') {
        // Let the UI paint its first frame before recreating native decoders.
        if (resumeTimer) clearTimeout(resumeTimer);
        resumeTimer = setTimeout(() => {
          resumeTimer = null;
          setAppActive(true);
          if (!active || failed || (!autoplay && !startedByUser)) return;
          try {
            if (!player.playing) player.play();
            if (audioReady && !audioPlayer.playing) audioPlayer.play();
          } catch { /* The player may still be preparing after resume. */ }
        }, 250);
      }
    });
    return () => {
      if (resumeTimer) clearTimeout(resumeTimer);
      subscription.remove();
    };
  }, [active, audioPlayer, audioReady, autoplay, failed, player, startedByUser]);

  // Stop the outgoing media before the next card starts or Expo releases it.
  useLayoutEffect(() => {
    if (!active) return;
    return () => {
      try { player.pause(); } catch { /* Player already released. */ }
      try { audioPlayer.pause(); } catch { /* Player already released. */ }
    };
  }, [active, audioPlayer, player]);

  useEffect(() => {
    try {
      if (active && (autoplay || startedByUser) && !failed) {
        player.play();
        if (audioReady) audioPlayer.play();
      } else {
        player.pause();
        audioPlayer.pause();
      }
    } catch {
      // The card may be unmounting; expo-video owns the release.
    }
  }, [active, audioReady, audioPlayer, autoplay, failed, player, startedByUser]);

  // The first play() can arrive before the file is ready, and the player drops
  // it. Once the first frame is ready the visible card starts itself, so the
  // video plays without a tap.
  useEffect(() => {
    if (status !== 'readyToPlay' || !active || failed) return;
    if (!autoplay && !startedByUser) return;
    player.play();
    if (audioReady) audioPlayer.play();
  }, [status, active, audioReady, audioPlayer, autoplay, failed, player, startedByUser]);

  // Browsers block an autoplay that carries sound. If the play call did not
  // start, the feed falls back to the muted default instead of staying still.
  useEffect(() => {
    if (Platform.OS !== 'web' || isMutedGlobal) return;
    if (!active || failed || (!autoplay && !startedByUser)) return;
    const timer = setTimeout(() => {
      if (!player.playing) setMuted(true);
    }, 700);
    return () => clearTimeout(timer);
  }, [active, autoplay, failed, isMutedGlobal, player, setMuted, startedByUser]);

  // Fade the video in when the first frame is ready.
  useEffect(() => {
    if (status === 'readyToPlay') {
      retryAttempts.current = 0;
      Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    }
    if (status === 'error') {
      if (localUri && networkUri) {
        rejectedCache.current = networkUri;
        setCacheHit(null);
      } else {
        retryHandlers.current.scheduleRetry();
      }
    }
  }, [fade, localUri, networkUri, status]);

  useEffect(
    () => () => {
      if (tagTimer.current) clearTimeout(tagTimer.current);
      if (openTimer.current) clearTimeout(openTimer.current);
      if (retryTimer.current) clearTimeout(retryTimer.current);
    },
    []
  );

  const flashFeedback = () => {
    feedback.setValue(1);
    Animated.timing(feedback, {
      toValue: 0,
      duration: 900,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  };

  const showTagChips = () => {
    if (!taggedUsers.length) return;
    setShowTags(true);
    if (tagTimer.current) clearTimeout(tagTimer.current);
    tagTimer.current = setTimeout(() => setShowTags(false), 2500);
  };

  /**
   * Two taps like the post. One tap opens the full-screen Reel player on this
   * post, which is how a feed video grows; the open waits 280ms so a second tap
   * still counts as a like. With Auto-play off, the first tap starts the clip.
   */
  const handlePress = () => {
    if (failed) {
      retryAttempts.current = 0;
      void reloadClip();
    }
    if (profileViewer.active) {
      const now = Date.now();
      if (now - lastTap.current < 300) {
        lastTap.current = 0;
        if (openTimer.current) {
          clearTimeout(openTimer.current);
          openTimer.current = null;
        }
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        onDoubleTapLike();
        return;
      }
      lastTap.current = now;
      // Inside the profile viewer a single tap toggles sound; it never opens
      // the global Reel page.
      toggleMute();
      flashFeedback();
      showTagChips();
      return;
    }
    if (openReelOnTap && postId) {
      prepareFeedReelOpen();
      router.push(`/reel/${encodeURIComponent(postId)}` as never);
      return;
    }
    const now = Date.now();
    if (now - lastTap.current < 300) {
      lastTap.current = 0;
      if (openTimer.current) {
        clearTimeout(openTimer.current);
        openTimer.current = null;
      }
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      onDoubleTapLike();
      return;
    }
    lastTap.current = now;
    if (!autoplay && !startedByUser) {
      setStartedByUser(true);
      flashFeedback();
      showTagChips();
      return;
    }
    if (!postId || openTimer.current) return;
    openTimer.current = setTimeout(() => {
      openTimer.current = null;
      prepareFeedReelOpen();
      router.push(`/reel/${postId}` as never);
    }, 280);
  };

  return (
    <View style={{ width, height, backgroundColor: '#000000' }}>
      {visiblePoster ? (
        <CachedImage
          source={toImageSource(visiblePoster)}
          style={[styles.poster, { width, height, backgroundColor: theme.skeleton }]}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={0}
        />
      ) : null}

      <Animated.View style={{ width, height, opacity: fade }} pointerEvents="none">
        <VideoView
          player={player}
          style={{ width, height }}
          contentFit="cover"
          nativeControls={false}
          allowsFullscreen={false}
        />
      </Animated.View>

      {/* The tap layer sits above the player: a native video view can keep the
          touch, so the centre tap must land on this Pressable to open the Reel. */}
      <RNPressable
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={postId ? 'Open this video full screen' : labels.play}
        style={[StyleSheet.absoluteFill, { width, height }]}
      />

      {!failed && active && (autoplay || startedByUser) && !isPlaying && status !== 'error' ? (
        <View style={styles.centered} pointerEvents="none">
          <ActivityIndicator size="large" color="#FFFFFF" />
        </View>
      ) : null}

      {!failed && !isPlaying && status !== 'loading' && status !== 'error' && !(active && (autoplay || startedByUser)) ? (
        <View style={styles.centered} pointerEvents="none">
          <Animated.View style={[styles.playCircle, { opacity: feedback.interpolate({ inputRange: [0, 1], outputRange: [1, 0.4] }) }]}>
            <Icon name="play" size={26} color="#FFFFFF" />
          </Animated.View>
        </View>
      ) : null}

      {/* A short tap feedback: the icon scales up and fades away in ~1s. */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.centered,
          {
            opacity: feedback,
            transform: [
              { scale: feedback.interpolate({ inputRange: [0, 1], outputRange: [1.18, 1] }) },
            ],
          },
        ]}>
        <View style={styles.playCircle}>
          <Icon name={autoplay || startedByUser ? 'pause' : 'play'} size={28} color="#FFFFFF" />
        </View>
      </Animated.View>

      {showTags && taggedUsers.length ? (
        <View style={styles.tags} pointerEvents="box-none">
          {taggedUsers.slice(0, 4).map((username) => (
            <Pressable
              key={username}
              onPress={() => {
                if (!profileViewer.active) router.push(`/profile/${username}` as never);
              }}
              style={styles.tagChip}
              accessibilityRole="button"
              accessibilityLabel={`Open ${username} profile`}>
              <Text style={styles.tagText}>@{username}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {isHd ? (
        <View style={styles.hd} pointerEvents="none">
          <Text style={styles.hdText}>HD</Text>
        </View>
      ) : null}

      {longClip && !profileViewer.active ? (
        <Pressable
          onPress={() => {
            prepareFeedReelOpen();
            router.push(`/reel/${postId ?? ''}` as never);
          }}
          style={styles.watchMore}
          accessibilityRole="button"
          accessibilityLabel="Watch more in the full-screen player">
          <Text style={styles.watchMoreText}>Watch more</Text>
          <Ionicons name="chevron-forward" size={14} color="#FFFFFF" />
        </Pressable>
      ) : null}

      <MuteButton
        muted={isMutedGlobal}
        onPress={toggleMute}
        label={isMutedGlobal ? labels.unmute : labels.mute}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  poster: { position: 'absolute', left: 0, top: 0 },
  centered: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  playCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hd: {
    position: 'absolute',
    right: 8,
    top: 8,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 3,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  hdText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  watchMore: {
    position: 'absolute',
    left: 12,
    bottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  watchMoreText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  tags: {
    position: 'absolute',
    left: 10,
    bottom: 44,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    maxWidth: '70%',
  },
  tagChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  tagText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
});
