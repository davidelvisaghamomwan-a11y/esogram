import { useRankingWatch } from '@/lib/hooks/useRankingWatch';
import { isWorkerVideo } from '@/lib/media/feedPlayback';
import { loadSession } from '@/lib/session';
/**
 * One reel's video.
 *
 * - Fills the full-screen frame with no bars (`cover`), like Reels/TikTok.
 * - Uses a pooled expo-video player supplied by ReelFeed. The player starts on
 *   the cached/local 360p copy and switches to 720p when that file is ready.
 * - Only the reel on screen plays. A poster covers the frame until the first
 *   frame is ready, and the loading ring appears only when the phone is offline.
 * - A tap toggles sound while playback continues, with brief speaker feedback.
 * - A double tap likes the reel and plays the big centred heart.
 * - A photo reel (no video file) shows its poster instead of a player.
 */
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView, type VideoPlayer, type VideoSource } from 'expo-video';
import { Image as ExpoImage } from 'expo-image';
import { useNetInfo } from '@react-native-community/netinfo';
import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Platform, Pressable as RNPressable, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Ionicons } from '@expo/vector-icons';
import { LikeAnimation } from '@/components/posts/LikeAnimation';
import { toImageSource } from '@/lib/feed';
import { API_BASE_URL } from '@/lib/config';
import { getMediaAuthHeaders } from '@/lib/media-auth';
import { clampVolume, getTrackStreamUrl } from '@/lib/audioPlayback';
import { safeReelPoster, type Reel } from '@/lib/reels';
import { cacheVideo, cancelCacheVideo, getVerifiedCachedVideoUri, getCachedVideoUriSync } from '@/lib/videoCache';
import { getActiveReelGeneration, getReelPlayer, getReelPlayerEpoch, getReelPlayerSourceUri, isActiveReelPlayer, registerReelSoundtrack, replaceActiveReelSource, setActiveReelMuted } from '@/lib/media/reelPlayerPool';
import {
  hasDistinctHighReel,
  nextReelAudioSource,
  reelQualityUrl,
} from '@/lib/media/reelPlayback';
import { markReelSourceFailed, reelRecoverySource } from '@/lib/media/reelPlayerSources';

type Props = {
  reel: Reel;
  /** The reel is the one on screen. */
  active: boolean;
  /** Kept for callers that still pass the old neighbour hint. */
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
  onBufferingChange?: (buffering: boolean) => void;
  /** Web only: the browser refused a sound-on autoplay. */
  onAutoplayBlocked?: () => void;
  /** Pooled player from ReelFeed. Null until the pool assigns this page. */
  player?: VideoPlayer | null;
};

export function ReelVideo(props: Props) {
  const { reel, onDoubleTapLike, onLongPress } = props;
  const [revealed, setRevealed] = useState(false);
  const [burst, setBurst] = useState(0);
  const allowed = !reel.sensitive || revealed;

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
          source={toImageSource(safeReelPoster(reel.poster, reel.video))}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={120}
          accessibilityLabel={`Reel by ${reel.username}`}
        />
        <RNPressable
          onPress={() => {
            setBurst((value) => value + 1);
            onDoubleTapLike();
          }}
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

  if (!props.player) {
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <ExpoImage
          source={toImageSource(safeReelPoster(reel.poster, reel.video))}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={0}
          accessibilityLabel={`Reel by ${reel.username}`}
        />
      </View>
    );
  }

  return <ReelVideoPlayer {...props} player={props.player} burst={burst} onBurst={() => setBurst((value) => value + 1)} />;
}

function ReelVideoPlayer({
  reel,
  active,
  muted,
  ducked = false,
  rate = 1,
  onToggleMute,
  onLongPress,
  onDoubleTapLike,
  onProgress,
  onStarted,
  onBufferingChange,
  onAutoplayBlocked,
  player,
  burst,
  onBurst,
}: Props & { player: VideoPlayer; burst: number; onBurst: () => void }) {
  const allowed = true;
  const playingActive = active && allowed;
  const [appActive, setAppActive] = useState(() => AppState.currentState == null || AppState.currentState === 'active');
  const netInfo = useNetInfo();
  const offline = netInfo.isConnected === false || netInfo.isInternetReachable === false;
  const [shownFirstFrame, setShownFirstFrame] = useState(false);
  const [posterVisible, setPosterVisible] = useState(false);
  useEffect(() => {
    setShownFirstFrame(false);
    setPosterVisible(false);
    upgradedHighUrl.current = null;
    upgrading.current = false;
    autoRetryUrl.current = null;
  }, [player, reel.id]);
  const autoRetryUrl = useRef<string | null>(null);
  const upgradedHighUrl = useRef<string | null>(null);
  const upgrading = useRef(false);
  const activeRef = useRef(false);
  activeRef.current = playingActive && appActive;
  useEffect(() => {
    activeRef.current = playingActive && appActive;
    return () => { activeRef.current = false; };
  }, [appActive, playingActive]);
  const ownsPlayer = () => getReelPlayer(reel.id) === player;
  const canPlay = () => activeRef.current && isActiveReelPlayer(reel.id, player);
  const [firstFrameTimeout, setFirstFrameTimeout] = useState(false);
  // Added music plays next to the video, with the mix saved from the editor.
  // Original-audio reels carry their sound in the video file itself.
  const musicId = reel.audio.isOriginal || reel.audio.musicMuted || reel.audio.musicVolume === 0 ? null : reel.audio.id;
  const musicUrl = musicId ? getTrackStreamUrl(musicId) : null;
  const audioPlayer = useVideoPlayer(null, (instance) => {
    instance.loop = true;
  });
  const loadedMusic = useRef<string | null>(null);
  const pendingTap = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speakerFade = useRef(new Animated.Value(0)).current;
  const speakerAnimation = useRef<Animated.CompositeAnimation | null>(null);

  useRankingWatch(reel.id, player, playingActive && appActive);
  useEvent(player, 'playingChange', { isPlaying: player.playing });
  useEvent(player, 'statusChange', { status: player.status });
  const isPlaying = player.playing;
  const status = player.status;
  const startedCallback = useRef(onStarted);
  startedCallback.current = onStarted;
  useEffect(() => {
    if (isPlaying && playingActive && shownFirstFrame) startedCallback.current?.();
  }, [isPlaying, playingActive, shownFirstFrame]);
  useEffect(() => {
    setFirstFrameTimeout(false);
    if (!playingActive || !appActive || shownFirstFrame) return;
    const timeout = setTimeout(() => {
      if (getReelPlayer(reel.id) === player) setFirstFrameTimeout(true);
    }, 1500);
    return () => clearTimeout(timeout);
  }, [appActive, player, playingActive, reel.id, shownFirstFrame]);

  useEffect(() => {
    if (!playingActive) return;
    onBufferingChange?.(!appActive || !shownFirstFrame || !isPlaying || status !== 'readyToPlay');
  }, [appActive, isPlaying, onBufferingChange, playingActive, shownFirstFrame, status]);

  const highUrl = reelQualityUrl(reel, 'high');
  useEffect(() => {
    if (!playingActive || !appActive || !shownFirstFrame || !hasDistinctHighReel(reel) || typeof highUrl !== 'string') return;
    let alive = true;
    let downloading = false;
    let attempted = false;
    const tryUpgrade = async () => {
      if (attempted || downloading || upgrading.current || upgradedHighUrl.current === highUrl || !canPlay() || !player.playing || player.currentTime <= 0) return;
      const epoch = getReelPlayerEpoch(reel.id, player);
      if (epoch === undefined) return;
      attempted = true;
      downloading = true;
      try {
        const currentUri = getReelPlayerSourceUri(reel.id);
        if (currentUri === highUrl || (currentUri && currentUri === getCachedVideoUriSync(highUrl))) {
          upgradedHighUrl.current = highUrl;
          return;
        }
        const downloaded = await cacheVideo(highUrl, { requireVerified: true });
        if (!alive || !downloaded) return;
        const local = await getVerifiedCachedVideoUri(highUrl);
        if (!alive || !local || !canPlay() || !player.playing || player.currentTime <= 0) return;
        upgrading.current = true;
        if (await replaceActiveReelSource(reel.id, player, epoch, { uri: local }, () => alive && canPlay(), player.currentTime)) {
          upgradedHighUrl.current = highUrl;
        }
      } finally {
        if (alive) upgrading.current = false;
        downloading = false;
      }
    };
    const timer = setInterval(() => { void tryUpgrade(); }, 300);
    void tryUpgrade();
    return () => {
      alive = false;
      clearInterval(timer);
      upgrading.current = false;
      if (downloading) cancelCacheVideo(highUrl);
    };
    // Ownership and play state are checked at the point each async action executes.
  }, [appActive, highUrl, player, playingActive, reel.id, reel.lowVideo, shownFirstFrame]); // eslint-disable-line react-hooks/exhaustive-deps

  // A brief ready event can precede another decoder error. Wait for stable
  // playback before allowing another automatic retry, so failures stay bounded.
  useEffect(() => {
    if (!playingActive || !appActive || !isPlaying || status !== 'readyToPlay') return;
    const timer = setTimeout(() => {
      if (activeRef.current && isActiveReelPlayer(reel.id, player) && player.playing && player.status === 'readyToPlay') autoRetryUrl.current = null;
    }, 5000);
    return () => clearTimeout(timer);
  }, [appActive, isPlaying, player, playingActive, reel.id, status]);

  useEffect(() => {
    if (status !== 'error' || !canPlay() || autoRetryUrl.current === reel.id) return;
    autoRetryUrl.current = reel.id;
    void retry();
  });
  const { status: audioStatus } = useEvent(audioPlayer, 'statusChange', {
    status: audioPlayer.status,
  });

  useEffect(() => {
    const level = clampVolume(reel.audio.videoVolume);
    if (!ownsPlayer()) return;
    setActiveReelMuted(reel.id, player, !canPlay() || muted || level <= 0);
    // The gift sheet drops the sound to a quarter while the reel plays on.
    player.volume = (ducked ? 0.25 : 1) * level;
  }, [appActive, ducked, muted, playingActive, player, reel.audio.videoVolume, status]);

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
    audioPlayer.muted = !canPlay() || muted || !musicUrl || level <= 0;
  }, [appActive, audioPlayer, ducked, musicUrl, muted, playingActive, reel.audio.musicMuted, reel.audio.musicVolume]);

  useEffect(() => registerReelSoundtrack(reel.id, () => {
    try { audioPlayer.muted = true; audioPlayer.pause(); } catch { /* Released. */ }
  }), [audioPlayer, reel.id]);

  // Music follows the video: play while the reel is on screen, pause with it.
  useEffect(() => {
    if (!musicUrl) return;
    try {
      if (canPlay()) audioPlayer.play();
      else audioPlayer.pause();
    } catch {
      // A player released during a route change has nothing left to stop.
    }
  }, [appActive, audioPlayer, audioStatus, musicUrl, playingActive, status]);

  // Playback speed. A player that does not know the property keeps 1x.
  useEffect(() => {
    try {
      if (ownsPlayer()) player.playbackRate = rate;
    } catch {
      // An older native module plays at normal speed.
    }
  }, [player, rate]);

  // The phone leaves the app (home button, another app): the reel stops. When
  // the app comes back the reel on screen plays again.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') {
        activeRef.current = false;
        setAppActive(false);
        try { if (ownsPlayer()) player.pause(); if (musicUrl) audioPlayer.pause(); } catch { /* Player released. */ }
        return;
      }
      setAppActive(true);
    });
    return () => subscription.remove();
  }, [audioPlayer, musicUrl, playingActive, player]);

  useEffect(() => {
    if (!ownsPlayer()) return;
    if (!canPlay()) {
      try {
        player.pause();
      } catch {
        // The player was released during a route change.
      }
      return;
    }
    try {
      player.play();
    } catch {
      // The source is still being attached by the pool.
    }
    // Chrome and Safari block an autoplay that carries sound. The player keeps
    // the still frame; the screen then turns the sound off, which is allowed.
    if (Platform.OS !== 'web') return;
    const timer = setTimeout(() => {
      if (!player.playing && canPlay()) onAutoplayBlocked?.();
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
    if (status === 'readyToPlay' && canPlay()) {
      try {
        player.play();
      } catch {
        // The player was released during a route change.
      }
    }
  }, [appActive, status, playingActive, player]);

  // The reel changed or the screen was left: start again from the top.
  useEffect(() => {
    if (playingActive || !ownsPlayer()) return;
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
    const epoch = getReelPlayerEpoch(reel.id, player);
    if (reel.video == null || epoch === undefined || !canPlay()) return;
    const generation = getActiveReelGeneration();
    try {
      const failedUri = getReelPlayerSourceUri(reel.id);
      markReelSourceFailed(failedUri);
      let next = reelRecoverySource(reel, failedUri);
      const uri = typeof next === 'string' ? next : typeof next === 'object' && next ? next.uri : undefined;
      if (Platform.OS !== 'web' && typeof uri === 'string' && isWorkerVideo(uri, API_BASE_URL)) {
        const token = await loadSession(true);
        next = { uri, headers: token ? { Authorization: `Bearer ${token}` } : getMediaAuthHeaders(), useCaching: false } as VideoSource;
      }
      if (!next) return;
      await replaceActiveReelSource(reel.id, player, epoch, next, () => canPlay() && getActiveReelGeneration() === generation);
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
      onBurst();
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
            onFirstFrameRender={() => { if (ownsPlayer() && getReelPlayerSourceUri(reel.id)) setShownFirstFrame(true); }}
            // `width/height: 100%` matters on web: a plain absolute fill keeps the
            // video's own size and leaves bars. On native the style is the same.
            style={[StyleSheet.absoluteFill, styles.video]}
            contentFit="cover"
            nativeControls={false}
            allowsFullscreen={false}
            // The player keeps buffering preloaded neighbours while offscreen.
            allowsPictureInPicture={false}
          />
        </View>
      </RNPressable>

      {/* The poster covers the player until the first video frame is ready, so a
          reel never starts on a black screen. Once a frame has shown, the poster
          stays away during the silent 360p -> 720p swap. It takes no touch. */}
      {!shownFirstFrame ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <ExpoImage
            source={toImageSource(safeReelPoster(reel.poster, reel.video))}
            onLoad={() => setPosterVisible(true)}
            onError={() => setPosterVisible(false)}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={0}
          />
        </View>
      ) : null}

      {/* No loading ring for a normal network or a preloaded reel. It appears
          only when the phone has no connection at all and the frame is missing. */}
      {(offline || firstFrameTimeout) && status !== 'error' && active && !shownFirstFrame && !posterVisible ? (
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
});
