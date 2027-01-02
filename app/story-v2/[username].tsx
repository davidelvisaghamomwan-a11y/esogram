import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { StoryMedia } from '@/components/story/StoryMedia';
import { StorySoundtrack } from '@/components/story/StoryMusic';
import { StoryProgress } from '@/components/story/StoryProgress';
import { StoryText } from '@/components/story/StoryText';
import { StoryStickerView } from '@/components/story/StoryStickerView';
import { FilterOverlay } from '@/components/filters/FilteredLayer';
import { findBuiltIn } from '@/config/filters';
import { filterStyle, scaleParams } from '@/lib/filters';
import { liveStories, orderStoryQueue, type StoryQueueEntry } from '@/lib/storyNavigation';
import { storyPlaybackDuration } from '@/lib/storyPlayback';
import { storyTimeAgo, type Story } from '@/lib/storyData';
import { sendStoryReply, useStoryStore } from '@/store/storyStore';
import { useProfileStore } from '@/store/profileStore';
import { useBlockedStore } from '@/store/blockedStore';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { canSeeCloseFriendsContent } from '@/store/closeFriendsStore';
import { useNotificationStore } from '@/store/notificationStore';

const TICK_MS = 80;
const EMPTY_USERS: string[] = [];

export default function StoryViewerV2() {
  const { username: routeValue } = useLocalSearchParams<{ username?: string }>();
  const routeTarget = typeof routeValue === 'string' ? decodeURIComponent(routeValue) : '';
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  const storiesByUser = useStoryStore((state) => state.stories);
  const seen = useStoryStore((state) => state.seen);
  const storyStatus = useStoryStore((state) => state.status);
  const liked = useStoryStore((state) => state.liked);
  const markSeen = useStoryStore((state) => state.markSeen);
  const toggleLike = useStoryStore((state) => state.toggleLike);
  const settings = useStoryStore((state) => state.settings);
  const me = useProfileStore((state) => state.me);
  const followingList = useProfileStore((state) => state.following[me]);
  const following = followingList ?? EMPTY_USERS;
  const followingHydrated = !me || Array.isArray(followingList);
  const blocked = useProfileStore((state) => state.blocked);
  const users = useProfileStore((state) => state.users);
  const blockedEntries = useBlockedStore((state) => state.entries);
  const blockedByOthers = useBlockedStore((state) => state.hasBlockedMe);
  const mutedAccounts = useBlockMuteStore((state) => state.muted);
  const seenSnapshot = useRef(seen);
  const queueStarted = useRef(false);
  const routeKeyRef = useRef(routeTarget);
  if (routeKeyRef.current !== routeTarget) {
    routeKeyRef.current = routeTarget;
    seenSnapshot.current = seen;
    queueStarted.current = false;
  }
  if (storyStatus === 'ready' && !queueStarted.current) {
    seenSnapshot.current = seen;
    queueStarted.current = true;
  }

  const queue = useMemo<StoryQueueEntry<Story>[]>(() => {
    const seenAtOpen = seenSnapshot.current;
    const own = me
      ? liveStories(storiesByUser[me] ?? []).map((story) => ({
          owner: me,
          story,
          seen: Boolean(seenAtOpen[story.id] || (story.remoteId && seenAtOpen[story.remoteId])),
        }))
      : [];
    const others = followingHydrated ? orderStoryQueue(storiesByUser, {
      me,
      following,
      seen: seenAtOpen,
      isEligible: (name, item) => {
        if (blocked.includes(name) || blockedEntries.some((row) => row.username === name) || blockedByOthers.includes(name)) return false;
        if (mutedAccounts.some((row) => row.username === name && row.muteStory)) return false;
        if (users[name]?.isPrivate && !following.includes(name)) return false;
        if (item.audience === 'close_friends' && !item.visibilityVerified && !canSeeCloseFriendsContent(name, me)) return false;
        return true;
      },
    }) : [];
    return [...own, ...others];
  }, [storiesByUser, me, following, followingHydrated, blocked, blockedEntries, blockedByOthers, mutedAccounts, users, storyStatus, routeTarget]);

  const initialIndex = useMemo(() => {
    if (!queue.length) return -1;
    const direct = queue.findIndex((entry) =>
      entry.story.id === routeTarget || entry.story.remoteId === routeTarget,
    );
    if (direct >= 0) return direct;
    const ownerEntries = queue
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => entry.owner.toLowerCase() === routeTarget.toLowerCase());
    const firstUnseen = ownerEntries.find(({ entry }) => !entry.seen);
    return firstUnseen?.index ?? ownerEntries[0]?.index ?? -1;
  }, [queue, routeTarget]);

  const [activeStoryId, setActiveStoryId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pauseReasons, setPauseReasons] = useState<ReadonlySet<string>>(new Set());
  const paused = pauseReasons.size > 0;
  const holding = pauseReasons.has('hold');
  const [appActive, setAppActive] = useState(() => AppState.currentState === 'active');
  const [muted, setMuted] = useState(false);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [progressMs, setProgressMs] = useState(0);
  const [videoDurationMs, setVideoDurationMs] = useState(0);
  const generation = useRef(0);
  const elapsed = useRef(0);
  const lastTick = useRef(0);
  const readyGeneration = useRef(-1);
  const activeGeneration = generation.current;
  const inputRef = useRef<TextInput>(null);

  const setPauseReason = useCallback((reason: string, active: boolean) => {
    setPauseReasons((current) => {
      if (current.has(reason) === active) return current;
      const next = new Set(current);
      if (active) next.add(reason);
      else next.delete(reason);
      return next;
    });
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      const active = state === 'active';
      setAppActive(active);
      setPauseReason('app-background', !active);
    });
    return () => subscription.remove();
  }, [setPauseReason]);

  useEffect(() => {
    void (async () => {
      const store = useStoryStore.getState();
      if (store.status === 'idle') await store.hydrate();
      await useStoryStore.getState().syncFromServer().catch(() => false);
    })();
  }, []);

  useEffect(() => {
    if (activeStoryId !== null || initialIndex < 0) return;
    setActiveStoryId(queue[initialIndex]?.story.id ?? null);
  }, [activeStoryId, initialIndex, queue]);

  const activeIndex = activeStoryId ? queue.findIndex((item) => item.story.id === activeStoryId) : -1;
  const entry = activeIndex >= 0 ? queue[activeIndex] : undefined;
  const story = entry?.story;
  const owner = entry?.owner ?? routeTarget;
  const ownerEntries = useMemo(
    () => queue.map((item, index) => ({ item, index })).filter(({ item }) => item.owner === owner),
    [queue, owner],
  );
  const ownerPosition = ownerEntries.findIndex(({ index }) => index === activeIndex);
  const ownerCount = ownerEntries.length;
  const isOwner = Boolean(me && owner === me);
  const profile = users[owner];
  const canReply = Boolean(story && !isOwner && story.replyPrivacy !== 'off' && story.canReply !== false && settings.replies !== 'off');
  const durationMs = story?.kind === 'video'
    ? storyPlaybackDuration(story, videoDurationMs || null)
    : storyPlaybackDuration(story);
  const storyParams = useMemo(() => scaleParams(
    findBuiltIn(typeof story?.filter === 'string' ? story.filter : null)?.params ?? {
      brightness: 1, contrast: 1, saturation: 1, warmth: 0, vignette: 0, grain: 0,
      fade: 0, sepia: 0, grayscale: 0, tintColor: '#FFFFFF', tintIntensity: 0,
      skinSmoothness: 0, whitening: 0, eyeEnlargement: 0, faceSlimming: 0,
    }, 0.9,
  ), [story?.filter]);

  const resetMedia = useCallback(() => {
    generation.current += 1;
    readyGeneration.current = -1;
    elapsed.current = 0;
    lastTick.current = 0;
    setProgressMs(0);
    setVideoDurationMs(0);
    setReady(false);
    setFailed(false);
  }, []);

  const previousRouteTarget = useRef(routeTarget);
  useEffect(() => {
    if (previousRouteTarget.current === routeTarget) return;
    previousRouteTarget.current = routeTarget;
    setActiveStoryId(null);
    resetMedia();
  }, [routeTarget, resetMedia]);


  const close = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/home' as never);
  }, []);

  useEffect(() => {
    if (!story) return;
    const createdAt = Date.parse(story.createdAt);
    if (!Number.isFinite(createdAt)) return;
    const remaining = createdAt + 86_400_000 - Date.now();
    const expire = () => {
      if (isOwner && me) router.replace(`/profile/${encodeURIComponent(me)}/archive/stories` as never);
      else close();
    };
    if (remaining <= 0) {
      expire();
      return;
    }
    const timer = setTimeout(expire, remaining + 250);
    return () => clearTimeout(timer);
  }, [story?.id, story?.createdAt, isOwner, me, close]);


  const moveTo = useCallback((nextIndex: number) => {
    if (nextIndex < 0 || nextIndex >= queue.length) return;
    const target = queue[nextIndex];
    if (!target) return;
    resetMedia();
    setActiveStoryId(target.story.id);
  }, [queue.length, resetMedia]);

  const nextStory = useCallback(() => {
    if (activeIndex < 0) return;
    const nextInOwner = ownerEntries.find(({ index }) => index > activeIndex);
    if (nextInOwner) {
      moveTo(nextInOwner.index);
      return;
    }
    const nextOwner = queue.findIndex((item, index) => index > activeIndex && item.owner !== owner);
    if (nextOwner >= 0) moveTo(nextOwner);
    else close();
  }, [activeIndex, ownerEntries, queue, owner, moveTo, close]);

  const previousStory = useCallback(() => {
    if (activeIndex < 0) return;
    const previousInOwner = [...ownerEntries].reverse().find(({ index }) => index < activeIndex);
    if (previousInOwner) {
      moveTo(previousInOwner.index);
      return;
    }
    const previousOwner = [...queue].slice(0, activeIndex).map((item, index) => ({ item, index }))
      .reverse().find(({ item }) => item.owner !== owner);
    if (previousOwner) moveTo(previousOwner.index);
    else {
      resetMedia();
    }
  }, [activeIndex, ownerEntries, queue, owner, moveTo, resetMedia]);

  useEffect(() => {
    if (!story) return;
    resetMedia();
  }, [story?.id, resetMedia]);

  useEffect(() => {
    if (story?.kind === 'text') setReady(true);
  }, [story?.id, story?.kind]);

  useEffect(() => {
    if (!story || !ready || !focused || !appActive || paused || failed || story.kind === 'video') return;
    const token = generation.current;
    lastTick.current = Date.now();
    const timer = setInterval(() => {
      if (token !== generation.current) return;
      const now = Date.now();
      elapsed.current += Math.max(0, now - lastTick.current);
      lastTick.current = now;
      setProgressMs(Math.min(durationMs, elapsed.current));
      if (elapsed.current >= durationMs) nextStory();
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [story, ready, focused, appActive, paused, failed, durationMs, nextStory]);

  useEffect(() => {
    if (story && ready && readyGeneration.current !== generation.current) {
      readyGeneration.current = generation.current;
      markSeen(story.id);
    }
  }, [story, ready, markSeen]);

  const onMediaReady = useCallback(() => {
    if (generation.current !== activeGeneration) return;
    readyGeneration.current = -1;
    setReady(true);
  }, [activeGeneration]);

  const onMediaProgress = useCallback((positionMs: number, actualDurationMs: number) => {
    if (generation.current !== activeGeneration || story?.kind !== 'video') return;
    const effectiveDuration = storyPlaybackDuration(story, actualDurationMs);
    if (actualDurationMs > 0) setVideoDurationMs(effectiveDuration);
    setProgressMs(Math.min(positionMs, effectiveDuration));
    if (effectiveDuration > 0 && positionMs >= effectiveDuration) nextStory();
  }, [activeGeneration, story, nextStory]);

  const onMediaEnded = useCallback(() => {
    if (generation.current === activeGeneration && ready && !paused && appActive && focused) nextStory();
  }, [activeGeneration, ready, paused, appActive, focused, nextStory]);

  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) =>
      Math.abs(gesture.dx) > 18 || gesture.dy > 24,
    onPanResponderRelease: (_event, gesture) => {
      if (gesture.dy > 90 && Math.abs(gesture.dy) > Math.abs(gesture.dx)) {
        close();
      } else if (Math.abs(gesture.dx) > 70 && Math.abs(gesture.dx) > Math.abs(gesture.dy)) {
        if (gesture.dx < 0) {
          const next = queue.findIndex((item, index) => index > activeIndex && item.owner !== owner);
          if (next >= 0) moveTo(next);
          else close();
        } else {
          const previous = [...queue].slice(0, activeIndex).map((item, index) => ({ item, index }))
            .reverse().find(({ item }) => item.owner !== owner);
          if (previous) moveTo(previous.index);
        }
      }
    },
  }), [activeIndex, queue, owner, close, moveTo]);

  const submitReply = async () => {
    const text = reply.trim();
    if (!text || !story || sending || !canReply) return;
    setSending(true);
    try {
      const result = await sendStoryReply(story.id, text);
      if (!result) throw new Error('Reply could not be sent');
      setReply('');
      useNotificationStore.getState().flash('Reply sent');
    } catch {
      useNotificationStore.getState().flash('Could not send reply. Try again.');
    } finally {
      setSending(false);
    }
  };

  const onLike = () => {
    if (story) toggleLike(story.id);
  };

  const onShare = async () => {
    if (!story) return;
    try {
      await Share.share({ message: `Check out @${owner}'s story on Esogram.` });
    } catch {
      // The native share sheet may be dismissed by the user.
    }
  };

  if (!story) {
    return (
      <View style={styles.empty}>
        <StatusBar hidden />
        <Text style={styles.emptyText}>Story unavailable</Text>
        <Pressable onPress={close} style={styles.closeFallback}>
          <Text style={styles.closeFallbackText}>Close</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.screen} {...pan.panHandlers}>
      <StatusBar hidden />
      <StoryMedia
        key={`${story.id}:${generation.current}`}
        story={story}
        paused={!focused || !appActive || paused || !ready}
        muted={muted}
        volume={story.videoVolume ?? 1}
        onReady={onMediaReady}
        onError={() => { if (generation.current === activeGeneration) setFailed(true); }}
        onProgress={onMediaProgress}
        onEnded={onMediaEnded}
      />
      <View style={styles.tapZones} pointerEvents="box-none">
        <Pressable style={[styles.tapZone, styles.leftZone]} onPress={previousStory}
          onLongPress={() => setPauseReason('hold', true)} onPressOut={() => setPauseReason('hold', false)} delayLongPress={180} />
        <Pressable style={[styles.tapZone, styles.rightZone]} onPress={nextStory}
          onLongPress={() => setPauseReason('hold', true)} onPressOut={() => setPauseReason('hold', false)} delayLongPress={180} />
      </View>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, filterStyle(storyParams)]} />
      <FilterOverlay params={storyParams} />
      {story.drawings?.map((stroke) => stroke.points.map((point, pointIndex) => (
        <View key={`${stroke.id}-${pointIndex}`} pointerEvents="none" style={{
          position: 'absolute', left: point.x * width - stroke.width / 2,
          top: point.y * height - stroke.width / 2, width: stroke.width, height: stroke.width,
          borderRadius: stroke.width / 2, backgroundColor: stroke.color,
          ...(stroke.pen === 'neon' ? { shadowColor: stroke.color, shadowOpacity: 1, shadowRadius: 8,
            shadowOffset: { width: 0, height: 0 }, elevation: 6 } : null),
        }} />
      )))}
      {story.music ? (
        <StorySoundtrack
          key={story.id}
          trackId={story.music.id}
          volume={muted || story.musicMuted ? 0 : story.musicVolume ?? 1}
          startTime={story.music.startTime}
          loop={story.kind === 'video' || story.kind === 'boomerang'}
          duration={story.kind === 'video' || story.kind === 'boomerang' ? undefined : durationMs / 1000}
          playing={ready && focused && appActive && !paused && !failed}
        />
      ) : null}
      {story.kind === 'text' && story.text ? (
        <View pointerEvents="box-none" style={styles.textOverlay}>
          <Text style={styles.storyText}>{story.text}</Text>
        </View>
      ) : null}
      {story.texts?.map((layer) => (
        <View key={layer.id} pointerEvents="box-none" style={[styles.layer, { left: `${layer.x * 100}%`, top: `${layer.y * 100}%` }]}>
          <StoryText layer={layer} paused={paused || holding || !focused} />
        </View>
      ))}
      {story.stickers.map((sticker) => (
        <StoryStickerView key={sticker.id} storyId={story.id} sticker={sticker} isOwner={isOwner}
          onAnswerFocus={(value) => setPauseReason('sticker-answer', value)} />
      ))}


      <View pointerEvents="box-none" style={[styles.chrome, { paddingTop: insets.top + 6, paddingBottom: insets.bottom + 10 }]}>
        <View style={styles.progressWrap}>
          <StoryProgress count={ownerCount} index={Math.max(0, ownerPosition)} progress={durationMs > 0 ? progressMs / durationMs : 0} />
        </View>
        <View style={styles.header}>
          <Pressable style={styles.profile} onPress={() => router.push(`/profile/${encodeURIComponent(owner)}` as never)}>
            <Avatar source={profile?.avatar} name={owner} size={38} />
            <View style={styles.profileCopy}>
              <Text style={styles.username}>{owner}</Text>
              <Text style={styles.timestamp}>{storyTimeAgo(story.createdAt)}</Text>
            </View>
          </Pressable>
          <View style={styles.headerActions}>
            <Pressable onPress={() => setMuted((value) => !value)} style={styles.iconButton} accessibilityLabel={muted ? 'Unmute story' : 'Mute story'}>
              <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={21} color="#FFFFFF" />
            </Pressable>
            <Pressable onPress={() => setPauseReason('manual', !pauseReasons.has('manual'))} style={styles.iconButton} accessibilityLabel={paused ? 'Resume story' : 'Pause story'}>
              <Ionicons name={paused ? 'play' : 'pause'} size={21} color="#FFFFFF" />
            </Pressable>
            <Pressable onPress={close} style={styles.iconButton} accessibilityLabel="Close story">
              <Ionicons name="close" size={27} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>

        {failed ? <View style={styles.errorPill}><Text style={styles.errorText}>This story could not load</Text></View> : null}

        <View style={styles.footer}>
          {canReply ? (
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.replyWrap}>
              <TextInput ref={inputRef} value={reply} onChangeText={setReply} placeholder="Reply to story…" placeholderTextColor="rgba(255,255,255,0.75)"
                onFocus={() => setPauseReason('reply', true)} onBlur={() => setPauseReason('reply', false)}
                style={styles.replyInput} returnKeyType="send" onSubmitEditing={submitReply} />
              <Pressable onPress={submitReply} disabled={!reply.trim() || sending} style={styles.sendButton}>
                <Ionicons name="send" size={20} color="#FFFFFF" />
              </Pressable>
            </KeyboardAvoidingView>
          ) : <View style={styles.replySpacer}><Text style={styles.replyHint}>{isOwner ? 'Your story' : 'Replies are turned off'}</Text></View>}
          {!isOwner ? (
            <Pressable onPress={onLike} style={styles.footerIcon} accessibilityLabel={liked[story.id] ? 'Unlike story' : 'Like story'}>
              <Ionicons name={liked[story.id] ? 'heart' : 'heart-outline'} size={27} color={liked[story.id] ? '#FF3B5C' : '#FFFFFF'} />
            </Pressable>
          ) : (
            <Pressable onPress={() => router.push(`/story/story-viewers?storyId=${encodeURIComponent(story.id)}` as never)} style={styles.footerIcon}>
              <Ionicons name="eye-outline" size={25} color="#FFFFFF" />
              <Text style={styles.viewCount}>{story.viewCount ?? story.viewers.length}</Text>
            </Pressable>
          )}
          <Pressable onPress={onShare} style={styles.footerIcon} accessibilityLabel="Share story">
            <Ionicons name="paper-plane-outline" size={25} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>


    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
  empty: { flex: 1, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center', gap: 18 },
  emptyText: { color: '#FFFFFF', fontSize: 16 },
  closeFallback: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 22, backgroundColor: '#333333' },
  closeFallbackText: { color: '#FFFFFF', fontWeight: '700' },
  chrome: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between', paddingHorizontal: 12 },
  progressWrap: { width: '100%' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 9, flex: 1 },
  profileCopy: { gap: 2 },
  username: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  timestamp: { color: 'rgba(255,255,255,0.72)', fontSize: 11 },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52 },
  replyWrap: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: 'rgba(255,255,255,0.75)', borderRadius: 24, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 },
  replyInput: { flex: 1, color: '#FFFFFF', minHeight: 42, fontSize: 14 },
  sendButton: { width: 34, height: 40, alignItems: 'center', justifyContent: 'center' },
  replySpacer: { flex: 1, minHeight: 44, justifyContent: 'center' },
  replyHint: { color: 'rgba(255,255,255,0.68)', fontSize: 13 },
  footerIcon: { minWidth: 42, minHeight: 44, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 },
  viewCount: { color: '#FFFFFF', fontSize: 11 },
  textOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  storyText: { color: '#FFFFFF', fontSize: 30, fontWeight: '800', textAlign: 'center' },
  layer: { position: 'absolute' },
  errorPill: { position: 'absolute', top: '48%', alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 9, borderRadius: 18, backgroundColor: 'rgba(20,20,20,0.82)' },
  errorText: { color: '#FFFFFF', fontSize: 13 },
  tapZones: { ...StyleSheet.absoluteFillObject, flexDirection: 'row' },
  tapZone: { height: '100%' },
  leftZone: { width: '30%' },
  rightZone: { width: '70%' },
});
