import { isWorkerVideo } from '@/lib/media/feedPlayback';
import { loadSession } from '@/lib/session';
/**
 * One reel's video.
 *
 * - Fills the full-screen frame with no bars (`cover`), like Reels/TikTok.
 * - Only the reel on screen plays; every other mounted reel pauses and buffers
 *   its source, which is the preload for the next swipe.
 * - A tap toggles sound while playback continues, with brief speaker feedback.
 * - A double tap likes the reel and plays the big centred heart.
 * - A photo reel (no video file) shows its poster instead of a player.
 */
import { useEvent } from 'expo';
import { router } from 'expo-router';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import { Image as ExpoImage } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Platform, Pressable as RNPressable, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Ionicons } from '@expo/vector-icons';
import { LikeAnimation } from '@/components/posts/LikeAnimation';
import { toImageSource } from '@/lib/feed';
import { API_BASE_URL } from '@/lib/config';
import { getMediaAuthHeaders } from '@/lib/media-auth';
import { clampVolume, getTrackStreamUrl } from '@/lib/audioPlayback';
import type { Reel } from '@/lib/reels';
import { getCachedVideoUri, getCachedVideoUriSync } from '@/lib/videoCache';
import { nextReelAudioSource } from '@/lib/media/reelPlayback';

type Props = {
  reel: Reel;
  /** The reel is the one on screen. */
  active: boolean;
  /** Buffer an adjacent reel only after the current reel starts. */
  prepare?: boolean;
  muted: boolean;
  /** A sheet is open over the player: the sound drops, the video plays on. */
  ducked?: boolean;
  /** Playback speed: 1 is normal, 0.25 to 2 is the range the bar offers. */
  rate?: number;
  onToggleMute: () => void;
  onLongPress?: () => void;
  onDoubleTapLike: () => void;
  onProgress?: (progress: number) => void;
  onStarted?: () => void;
  /** Web only: the browser refused a sound-on autoplay. */
  onAutoplayBlocked?: () => void;
};

export function ReelVideo({
  reel,
  active,
  prepare = true,
  muted,
  ducked = false,
  rate = 1,
  onToggleMute,
  onLongPress,
  onDoubleTapLike,
  onProgress,
  onStarted,
  onAutoplayBlocked,
}: Props) {
  const [revealed, setRevealed] = useState(false);
  const allowed = !reel.sensitive || revealed;
  const playingActive = active && allowed;
  const [appActive, setAppActive] = useState(() => AppState.currentState == null || AppState.currentState === 'active');
  // A cached file belongs to its original URL, even if this row is reused.
  const [cachedVideo, setCachedVideo] = useState<{ url: string; local: string } | null>(() => {
    if (Platform.OS === 'web' || typeof reel.video !== 'string') return null;
    const local = getCachedVideoUriSync(reel.video);
    return local ? { url: reel.video, local } : null;
  });
  const rejectedCache = useRef<string | null>(null);
  const [backgroundRejected, setBackgroundRejected] = useState<string | null>(null);
  const autoRetryUrl = useRef<string | null>(null);
  const cachedUri = cachedVideo && cachedVideo.url === reel.video ? cachedVideo.local : null;
  const source = useMemo(() => {
    if (!allowed || !prepare || !appActive) return null;
    if (cachedUri) return { uri: cachedUri } as VideoSource;
    if (reel.cachedVideo && backgroundRejected !== reel.cachedVideo) return { uri: reel.cachedVideo } as VideoSource;
    if (Platform.OS !== 'web' && typeof reel.video === 'string' && API_BASE_URL && reel.video.startsWith(`${API_BASE_URL}/media/`)) {
      return { uri: reel.video, headers: getMediaAuthHeaders() };
    }
    return (toImageSource(reel.video) ?? null) as VideoSource;
  }, [allowed, appActive, backgroundRejected, cachedUri, prepare, reel.cachedVideo, reel.video]);
  const player = useVideoPlayer(source, (instance) => {
    instance.loop = true;
    instance.muted = muted;
    // Start after a small buffer instead of the platform default. A reel plays
    // one or two seconds after the tap instead of waiting on a large buffer.
    if (Platform.OS !== 'web') {
      try {
        instance.bufferOptions = { preferredForwardBufferDuration: 10, minBufferForPlayback: 0.4 };
      } catch {
        // An older native module keeps its own buffer defaults.
      }
    }
  });
  // The disk map loads as the app starts. If this reel mounts before the lookup
  // finishes, switch to the local file as long as the network copy has not
  // started playing yet. That removes the wait for a reel opened from a grid.
  useEffect(() => {
    if (!allowed || !prepare || cachedUri || Platform.OS === 'web' || typeof reel.video !== 'string' || rejectedCache.current === reel.video) return;
    if (!/^https?:\/\//i.test(reel.video)) return;
    let alive = true;
    void getCachedVideoUri(reel.video).then((local) => {
      if (!alive || !local) return;
      try {
        if (player.playing || player.currentTime > 0.05) return;
        setCachedVideo({ url: reel.video as string, local });
      } catch {
        // The player was released during a route change.
      }
    });
    return () => {
      alive = false;
    };
  }, [allowed, cachedUri, player, prepare, reel.video]);

  // Added music plays next to the video, with the mix saved from the editor.
  // Original-audio reels carry their sound in the video file itself.
  const musicId = reel.audio.isOriginal || reel.audio.musicMuted || reel.audio.musicVolume === 0 ? null : reel.audio.id;
  const musicUrl = musicId ? getTrackStreamUrl(musicId) : null;
  const audioPlayer = useVideoPlayer(null, (instance) => {
    instance.loop = true;
  });
  const loadedMusic = useRef<string | null>(null);
  const [burst, setBurst] = useState(0);
  const pendingTap = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speakerFade = useRef(new Animated.Value(0)).current;
  const speakerAnimation = useRef<Animated.CompositeAnimation | null>(null);

  // useEvent retains its last value when the source creates a new player.
  // Read the current player so an old cache error cannot poison its fallback.
  useEvent(player, 'playingChange', { isPlaying: player.playing });
  useEvent(player, 'statusChange', { status: player.status });
  const isPlaying = player.playing;
  const status = player.status;
  const startedCallback = useRef(onStarted);
  startedCallback.current = onStarted;
  useEffect(() => {
    if (isPlaying && playingActive) startedCallback.current?.();
  }, [isPlaying, playingActive]);
  // A file can be evicted or become unreadable after it was cached. Retry the
  // remote source instead of trapping the viewer on the stale local file.
  useEffect(() => {
    if (status !== 'error') return;
    if (!cachedUri && reel.cachedVideo && backgroundRejected !== reel.cachedVideo) {
      setBackgroundRejected(reel.cachedVideo);
      return;
    }
    if (!cachedUri || typeof reel.video !== 'string') return;
    rejectedCache.current = reel.video;
    setCachedVideo(null);
  }, [backgroundRejected, cachedUri, reel.cachedVideo, reel.video, status]);

  // Recover once from a transient/expired-auth failure without making the
  // viewer tap Retry. Cached copies are handled above first; the retry always
  // uses a fresh Firebase token for protected Worker media.
  useEffect(() => {
    if (status === 'readyToPlay') {
      autoRetryUrl.current = null;
      return;
    }
    if (
      status !== 'error' ||
      !playingActive ||
      cachedUri ||
      (reel.cachedVideo && backgroundRejected !== reel.cachedVideo) ||
      typeof reel.video !== 'string' ||
      autoRetryUrl.current === reel.video
    ) return;

    const url = reel.video;
    autoRetryUrl.current = url;
    let alive = true;
    void (async () => {
      try {
        let next = (toImageSource(url) ?? null) as VideoSource;
        if (Platform.OS !== 'web' && isWorkerVideo(url, API_BASE_URL)) {
          const token = await loadSession(true);
          if (!token) throw new Error('A fresh media session is required.');
          next = { uri: url, headers: { Authorization: `Bearer ${token}` } };
        }
        await player.replaceAsync(next);
        if (alive && playingActive) player.play();
      } catch {
        // Keep the visible Retry control when automatic recovery also fails.
      }
    })();
    return () => { alive = false; };
  }, [backgroundRejected, cachedUri, playingActive, player, reel.cachedVideo, reel.video, status]);
  const { status: audioStatus } = useEvent(audioPlayer, 'statusChange', {
    status: audioPlayer.status,
  });

  useEffect(() => {
    const level = clampVolume(reel.audio.videoVolume);
    player.muted = muted || level <= 0;
    // The gift sheet drops the sound to a quarter while the reel plays on.
    player.volume = (ducked ? 0.25 : 1) * level;
  }, [ducked, muted, player, reel.audio.videoVolume]);

  useEffect(() => {
    try {
      if (!appActive) {
        audioPlayer.replace(null);
        loadedMusic.current = null;
        return;
      }
      const next = nextReelAudioSource(musicUrl, playingActive, loadedMusic.current);
      if (next === undefined) return;
      audioPlayer.replace(next ? { uri: next } : null);
      loadedMusic.current = next;
    } catch {
      // A missing soundtrack must never stop the reel video.
    }
  }, [appActive, audioPlayer, musicUrl, playingActive]);

  useEffect(() => {
    const level = reel.audio.musicMuted ? 0 : clampVolume(reel.audio.musicVolume);
    audioPlayer.volume = (ducked ? 0.25 : 1) * level;
    audioPlayer.muted = muted || !musicUrl || level <= 0;
  }, [audioPlayer, ducked, musicUrl, muted, reel.audio.musicMuted, reel.audio.musicVolume]);

  // Music follows the video: play while the reel is on screen, pause with it.
  useEffect(() => {
    if (!musicUrl) return;
    try {
      if (playingActive) audioPlayer.play();
      else audioPlayer.pause();
    } catch {
      // A player released during a route change has nothing left to stop.
    }
  }, [audioPlayer, audioStatus, musicUrl, playingActive, status]);

  // Playback speed. A player that does not know the property keeps 1x.
  useEffect(() => {
    try {
      player.playbackRate = rate;
    } catch {
      // An older native module plays at normal speed.
    }
  }, [player, rate]);

  // The phone leaves the app (home button, another app): the reel stops. When
  // the app comes back the reel on screen plays again.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') {
        setAppActive(false);
        try { player.pause(); if (musicUrl) audioPlayer.pause(); } catch { /* Player released. */ }
        return;
      }
      setAppActive(true);
      if (playingActive) {
        try {
          if (!player.playing) player.play();
          if (musicUrl && !audioPlayer.playing) audioPlayer.play();
        } catch { /* The player may still be preparing after resume. */ }
      }
    });
    return () => subscription.remove();
  }, [audioPlayer, musicUrl, playingActive, player]);

  useEffect(() => {
    if (!playingActive || !appActive) {
      player.pause();
      return;
    }
    player.play();
    // Chrome and Safari block an autoplay that carries sound. The player keeps
    // the still frame; the screen then turns the sound off, which is allowed.
    if (Platform.OS !== 'web') return;
    const timer = setTimeout(() => {
      if (!player.playing && playingActive && appActive) onAutoplayBlocked?.();
    }, 700);
    return () => clearTimeout(timer);
  }, [appActive, playingActive, muted, player, onAutoplayBlocked]);

  // Progress bar. The player has no event for "time changed", so poll while the
  // reel is on screen; 0.2 s is smooth for a 2-pixel line. The parent passes a
  // new callback on each render, so keep it in a ref: a changed callback must
  // not restart the timer and set state again on every render.
  const progressCallback = useRef(onProgress);
  progressCallback.current = onProgress;
  useEffect(() => {
    const tick = () => {
      const report = progressCallback.current;
      if (!report) return;
      const duration = Number(player.duration) || 0;
      if (!playingActive || duration <= 0) {
        if (!playingActive) report(0);
        return;
      }
      const current = Number(player.currentTime) || 0;
      report(Math.min(1, Math.max(0, current / duration)));
    };
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [playingActive, player]);

  // The first `play()` can arrive before the source is ready, so once the
  // player reports ready the visible reel starts itself.
  useEffect(() => {
    if (status === 'readyToPlay' && playingActive && appActive) player.play();
  }, [appActive, status, playingActive, player]);

  // The reel changed or the screen was left: start again from the top.
  useEffect(() => {
    if (playingActive) return;
    try {
      // A newly prepared neighbour is already at the start. Avoid seeking it
      // while it is filling its first buffer.
      if (player.currentTime > 0) player.currentTime = 0;
    } catch {
      // Some web players refuse a seek before the first frame: harmless.
    }
    if (musicUrl) {
      try {
        if (audioPlayer.currentTime > 0) audioPlayer.currentTime = 0;
      } catch {
        // A soundtrack that is not loaded yet starts at zero by itself.
      }
    }
  }, [audioPlayer, musicUrl, playingActive, player]);

  useEffect(() => () => {
    if (pendingTap.current) clearTimeout(pendingTap.current);
    pendingTap.current = null;
    speakerAnimation.current?.stop();
    speakerFade.setValue(0);
  }, [playingActive, reel.id, speakerFade]);

  const retry = async () => {
    if (reel.video == null) return;
    try {
      let next = (toImageSource(reel.video) ?? null) as VideoSource;
      if (Platform.OS !== 'web' && typeof reel.video === 'string' && isWorkerVideo(reel.video, API_BASE_URL)) {
        const token = await loadSession(true);
        next = { uri: reel.video, headers: token ? { Authorization: `Bearer ${token}` } : getMediaAuthHeaders() };
      }
      await player.replaceAsync(next);
      if (playingActive) player.play();
    } catch {
      // Retain the error state so the viewer can retry again.
    }
  };

  const handlePress = () => {
    if (!playingActive) return;
    // Resolve the pair first: a double tap likes without changing sound.
    if (pendingTap.current) {
      clearTimeout(pendingTap.current);
      pendingTap.current = null;
      onDoubleTapLike();
      setBurst((value) => value + 1);
      return;
    }
    pendingTap.current = setTimeout(() => {
      pendingTap.current = null;
      onToggleMute();
      speakerAnimation.current?.stop();
      speakerFade.setValue(1);
      speakerAnimation.current = Animated.sequence([
        Animated.delay(530),
        Animated.timing(speakerFade, { toValue: 0, duration: 180, useNativeDriver: true }),
      ]);
      speakerAnimation.current.start();
    }, 250);
  };

  if (!allowed) {
    return (
      <Pressable style={styles.sensitive} onPress={() => setRevealed(true)} accessibilityRole="button" accessibilityLabel="Sensitive content. Tap to view">
        <Text style={styles.sensitiveText}>Sensitive content</Text>
        <Text style={styles.sensitiveText}>Tap to view</Text>
      </Pressable>
    );
  }

  if (!reel.video) {
    return (
      <View style={StyleSheet.absoluteFill}>
        <ExpoImage
          source={toImageSource(reel.poster)}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={120}
          accessibilityLabel={`Reel by ${reel.username}`}
        />
        <RNPressable
          onPress={() => onDoubleTapLike()}
          onLongPress={onLongPress}
          delayLongPress={450}
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel="Like reel"
        />
        <LikeAnimation trigger={burst} />
      </View>
    );
  }

  return (
    <View style={StyleSheet.absoluteFill}>
      <RNPressable
        onPress={handlePress}
        onLongPress={onLongPress}
        delayLongPress={450}
        style={StyleSheet.absoluteFill}
        accessibilityRole="button"
        accessibilityLabel={muted ? 'Turn sound on' : 'Turn sound off'}>
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <VideoView
            player={player}
            // `width/height: 100%` matters on web: a plain absolute fill keeps the
            // video's own size and leaves bars. On native the style is the same.
            style={[StyleSheet.absoluteFill, styles.video]}
            contentFit="cover"
            nativeControls={false}
            allowsFullscreen={false}
            // The player keeps buffering the next reel while offscreen.
            allowsPictureInPicture={false}
          />
        </View>
      </RNPressable>

      {/* The poster covers the player until the first video frame is ready, so a
          reel never starts on a black screen. It takes no touch. */}
      {status !== 'readyToPlay' ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <ExpoImage
            source={toImageSource(reel.poster)}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={120}
          />
        </View>
      ) : null}

      {(reel.mentionHotspots ?? []).map((spot, index) => (
        <RNPressable
          key={`mention-${spot.username}-${index}`}
          onPress={() => router.push(`/profile/${spot.username}` as never)}
          accessibilityRole="button"
          accessibilityLabel={`Open ${spot.username} profile`}
          style={[styles.mentionHotspot, {
            left: `${spot.x * 100}%`,
            top: `${spot.y * 100}%`,
          }]}
        />
      ))}

      {status === 'loading' && active ? (
        <View style={styles.spinner} pointerEvents="none">
          <View style={styles.spinnerDot} />
        </View>
      ) : null}

      {status === 'error' && active ? (
        <View style={styles.spinner} pointerEvents="box-none">
          <Text style={styles.errorText}>This reel could not load.</Text>
          <Pressable onPress={retry} style={styles.retryButton} accessibilityRole="button" accessibilityLabel="Retry loading this reel">
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      <Animated.View style={[styles.speakerWrap, { opacity: speakerFade }]} pointerEvents="none">
        <View style={styles.speakerCircle}>
          <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={30} color="#FFFFFF" />
        </View>
      </Animated.View>

      <LikeAnimation trigger={burst} />
    </View>
  );
}

const styles = StyleSheet.create({
  sensitive: { ...StyleSheet.absoluteFillObject, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center', gap: 12 },
  sensitiveText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  video: { width: '100%', height: '100%' },
  speakerWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speakerCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  spinner: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spinnerDot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.35)',
    borderTopColor: '#FFFFFF',
  },
  errorText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  retryButton: {
    minHeight: 44,
    minWidth: 96,
    paddingHorizontal: 20,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  mentionHotspot: { position: 'absolute', width: 200, height: 52, marginLeft: -100, marginTop: -26, backgroundColor: 'transparent' },
});
