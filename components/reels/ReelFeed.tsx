/**
 * The Reels player.
 *
 * One vertical paging FlatList holds every reel at exactly the window height,
 * so a swipe moves one full 9:16 frame and the next reel slides in from below.
 * Only the reel on screen plays; the two next to it stay mounted and paused, so
 * the next swipe starts at once.
 *
 * The same component serves `/reels`, `/reel/:reelId` and
 * `/reel/:reelId/comments`, which is why a deep link always opens the player on
 * the right reel with the right sheet.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  Linking,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useProfileStore } from '@/store/profileStore';
import { fetchDeliveredAds, recordAdEvent, type DeliveredAd } from '@/lib/api';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { useLocationStore } from '@/store/locationStore';
import { findLocationByName } from '@/lib/mockLocations';
import { useReelsStore } from '@/store/reelsStore';
import { generateReelLink } from '@/utils/deepLink';
import { go, goBack } from '@/utils/navigation';
import type { Reel } from '@/lib/reels';
import { ReelActions } from './ReelActions';
import { ReelCommentsSheet } from './ReelCommentsSheet';
import { ReelInfo } from './ReelInfo';
import { ReelOptionsSheet } from './ReelOptionsSheet';
import { ReelProgress } from './ReelProgress';
import { ReelScrim } from './ReelScrim';
import { ReelShareSheet } from './ReelShareSheet';
import { ReelToast } from './ReelToast';
import { ReelVideo } from './ReelVideo';

type Sheet = 'comments' | 'share' | 'options' | null;

type Props = {
  /** Open on this reel (deep link `instaclone://reel/456`). */
  initialReelId?: string;
  /** Open with a sheet already up (`instaclone://reel/456/comments`). */
  initialSheet?: Sheet;
  /** The Reels tab keeps the tab bar visible over the video. */
  showTabBar?: boolean;
  /**
   * Explore opens the player with its own wall order, so swipe up continues the
   * Explore reels instead of the main Reels feed.
   */
  reelOrder?: string[];
};

const LABELS = {
  play: 'Play',
  pause: 'Pause',
  like: 'Like reel',
};

export function ReelFeed({ initialReelId, initialSheet = null, showTabBar = false, reelOrder }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  // A tablet shows a 9:16 frame with black bars, not a stretched video.
  const frameWidth = Math.min(width, Math.round((height * 9) / 16));

  const status = useReelsStore((state) => state.status);
  const currentIndex = useReelsStore((state) => state.currentIndex);
  const likedIds = useReelsStore((state) => state.likedIds);
  const savedIds = useReelsStore((state) => state.savedIds);
  const muted = useReelsStore((state) => state.muted);
  const load = useReelsStore((state) => state.load);
  const setCurrentIndex = useReelsStore((state) => state.setCurrentIndex);
  const toggleLike = useReelsStore((state) => state.toggleLike);
  const toggleSave = useReelsStore((state) => state.toggleSave);
  const toggleMuted = useReelsStore((state) => state.toggleMuted);
  const markViewed = useReelsStore((state) => state.markViewed);
  const hideReel = useReelsStore((state) => state.hideReel);
  const removeReel = useReelsStore((state) => state.removeReel);
  const showToast = useReelsStore((state) => state.showToast);

  const me = useProfileStore((state) => state.me);
  const followingMap = useProfileStore((state) => state.following);
  const toggleFollow = useProfileStore((state) => state.toggleFollow);

  const allReels = useReelsStore((state) => state.reels);
  const profileUsers = useProfileStore((state) => state.users);
  const blockedUsers = useProfileStore((state) => state.blocked);
  // Reels from private accounts are for followers only. This is the same gate
  // the profile and post screens use, applied before the first page renders.
  const reels = useMemo(
    () =>
      allReels.filter((reel) => {
        if (blockedUsers.includes(reel.username)) return false;
        const author = profileUsers[reel.username];
        if (!author?.isPrivate) return true;
        if (reel.username === me) return true;
        return (followingMap[me] ?? []).includes(reel.username);
      }),
    [allReels, blockedUsers, followingMap, me, profileUsers]
  );

  const [sheet, setSheet] = useState<Sheet>(null);
  const [progress, setProgress] = useState(0);
  const [sponsoredAds,setSponsoredAds]=useState<DeliveredAd[]>([]);
  const recordedAdImpressions=useRef(new Set<string>());
  const opened = useRef(false);

  // Explore hands over its wall order: those reels, in that order.
  const list = useMemo(() => {
    if (!reelOrder?.length) return reels;
    const byId = new Map(reels.map((reel) => [reel.id, reel]));
    const ordered = reelOrder
      .map((id) => byId.get(id))
      .filter((reel): reel is Reel => Boolean(reel));
    return ordered.length ? ordered : reels;
  }, [reels, reelOrder]);

  const safeBottom = Math.max(insets.bottom, 8);
  const tabBarHeight = showTabBar ? safeBottom + 54 : 0;
  const railBottom = tabBarHeight + 28;
  const infoBottom = showTabBar ? tabBarHeight + 70 : safeBottom + 40;

  useEffect(() => {
    if (status === 'idle') void load();
    fetchDeliveredAds('REELS').then((result)=>setSponsoredAds(result.ads??[])).catch(()=>{});
  }, [status, load]);

  useEffect(() => {
    const ad=sponsoredAds[0];
    if(!ad || currentIndex%5!==4 || recordedAdImpressions.current.has(ad.id)) return;
    recordedAdImpressions.current.add(ad.id);
    void recordAdEvent(ad.id,'impression','REELS').catch(()=>{});
  },[currentIndex,sponsoredAds]);

  // A deep link opens on its reel, once the list has that reel.
  useEffect(() => {
    if (opened.current || list.length === 0) return;
    opened.current = true;
    const index = initialReelId ? list.findIndex((reel) => reel.id === initialReelId) : 0;
    const target = index >= 0 ? index : 0;
    setCurrentIndex(target);
    if (initialSheet) setSheet(initialSheet);
  }, [list, initialReelId, initialSheet, setCurrentIndex]);

  useEffect(() => {
    setProgress(0);
    const reel = list[currentIndex];
    if (reel) markViewed(reel.id);
  }, [currentIndex, list, markViewed]);

  /*
   * The settled offset is the active reel. Full-height paging makes this exact,
   * and unlike `onViewableItemsChanged` it cannot report row 1 after a deep
   * link has already jumped to row 3.
   */
  const scrollSettled = useRef(false);
  useEffect(() => {
    // The first scroll event can arrive before `initialScrollIndex` has moved
    // the list, and it reports row 0. Let the first layout settle first.
    scrollSettled.current = false;
    const timer = setTimeout(() => {
      scrollSettled.current = true;
    }, 450);
    return () => clearTimeout(timer);
  }, [initialReelId]);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!scrollSettled.current) return;
    const index = Math.round(event.nativeEvent.contentOffset.y / height);
    if (index >= 0 && index < list.length && index !== currentIndex) {
      setCurrentIndex(index);
    }
  };

  const currentReel = list[currentIndex];
  const missing = status === 'ready' && reels.length === 0;
  const notFound =
    status === 'ready' &&
    Boolean(initialReelId) &&
    !reels.some((reel) => reel.id === initialReelId);

  const isFollowing = useCallback(
    (reel: Reel | undefined) =>
      Boolean(reel && (followingMap[me] ?? []).includes(reel.username)),
    [followingMap, me]
  );

  const haptic = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const likeCurrent = (reel: Reel) => {
    if (!guardRestrictedAction('like')) return;
    if (!likedIds[reel.id]) toggleLike(reel.id);
    haptic();
  };

  const copyLink = async (reel: Reel) => {
    await Clipboard.setStringAsync(generateReelLink(reel.id));
    setSheet(null);
    showToast('Link copied');
  };

  const followAuthor = (reel: Reel) => {
    if (!guardRestrictedAction('follow')) return;
    toggleFollow(reel.username);
    showToast(isFollowing(reel) ? `Unfollowed ${reel.username}` : `Following ${reel.username}`);
  };

  const deleteCurrent = (reel: Reel) => {
    setSheet(null);
    Alert.alert('Delete reel?', 'This reel will be removed from your profile and from Reels.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => removeReel(reel.id),
      },
    ]);
  };

  const openAudio = (reel: Reel) => {
    setSheet(null);
    go(`/reels/audio/${reel.audio.id}`);
  };

  const openEffect = (reel: Reel) => {
    setSheet(null);
    go(`/reels/effects/${reel.effects[0] ?? 'glitter'}`);
  };

  const openProfile = (reel: Reel) => {
    setSheet(null);
    go(`/profile/${reel.username}`);
  };

  const notInterested = (reel: Reel) => {
    setSheet(null);
    hideReel(reel.id);
  };

  const report = (reel: Reel) => {
    setSheet(null);
    go(`/report/reel/${reel.id}`);
  };

  // The share sheet carries the public link and the DM list.
  const share = () => setSheet('share');

  // A blocked sound-on autoplay falls back to muted, like a first launch.
  const autoplayBlocked = useCallback(() => {
    if (!useReelsStore.getState().muted) useReelsStore.getState().setMuted(true);
  }, []);

  const canGoBack = useMemo(() => router.canGoBack(), [router]);

  // The list mounts with the data already loaded, so `initialScrollIndex` is
  // reliable: a deep link lands on its reel on the first layout. Scrolling in
  // an effect raced the first render and sometimes left reel 1 on screen.
  const startIndex = useMemo(() => {
    if (!initialReelId) return 0;
    const index = list.findIndex((reel) => reel.id === initialReelId);
    return index >= 0 ? index : 0;
  }, [initialReelId, list]);

  if (loadingFirstPage(status, reels.length)) {
    return (
      <View style={styles.root}>
        <ActivityIndicator color="#FFFFFF" style={styles.loader} />
      </View>
    );
  }

  if (missing || notFound) {
    return (
      <View style={styles.root}>
        <View style={[styles.topBar, { paddingTop: insets.top + 4 }]}>
          <Pressable
            onPress={() => goBack('/reels')}
            style={styles.topButton}
            accessibilityRole="button"
            accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={28} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.topTitle}>Reels</Text>
          <View style={styles.topButton} />
        </View>
        <View style={styles.empty}>
          <Ionicons name="film-outline" size={48} color="#D3D3D3" />
          <Text style={styles.emptyTitle}>
            {notFound ? 'This reel is not available' : 'No reels yet'}
          </Text>
          <Text style={styles.emptyBody}>
            {notFound
              ? 'The link may have expired, or the reel was removed.'
              : 'Record a reel and it will play here.'}
          </Text>
          <Pressable
            onPress={() => (notFound ? go('/reels') : go('/create/reel'))}
            style={styles.emptyButton}
            accessibilityRole="button"
            accessibilityLabel={notFound ? 'Open Reels' : 'Create a reel'}>
            <Text style={styles.emptyButtonText}>
              {notFound ? 'Open Reels' : 'Create a reel'}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <FlatList
        data={list}
        keyExtractor={(item) => item.id}
        initialScrollIndex={startIndex}
        pagingEnabled
        showsVerticalScrollIndicator={false}
        decelerationRate="fast"
        getItemLayout={(_, index) => ({ length: height, offset: height * index, index })}
        style={{ height, width: frameWidth, alignSelf: 'center' }}
        // Two rows above and below: the next two reels keep their source loaded.
        windowSize={5}
        maxToRenderPerBatch={2}
        initialNumToRender={1}
        removeClippedSubviews={Platform.OS !== 'web'}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onEndReached={() => void useReelsStore.getState().loadMore()}
        onEndReachedThreshold={2}
        renderItem={({ item, index }) => {
          const active = index === currentIndex;
          const liked = Boolean(likedIds[item.id] ?? item.likedByMe);
          const saved = savedIds.includes(item.id) || item.savedByMe;
          return (
            <View style={{ height, width: frameWidth, alignSelf: 'center', backgroundColor: '#000000' }}>
              <ReelVideo
                reel={item}
                active={active && sheet === null}
                muted={muted}
                labels={LABELS}
                onLongPress={() => {
                  if (active) setSheet('options');
                }}
                onDoubleTapLike={() => likeCurrent(item)}
                onProgress={active ? setProgress : undefined}
                onAutoplayBlocked={autoplayBlocked}
              />

              <ReelScrim edge="top" height={insets.top + 110} maxOpacity={0.6} />
              <ReelScrim edge="bottom" height={Math.round(height * 0.5)} maxOpacity={0.8} />

              <ReelInfo
                reel={item}
                following={isFollowing(item)}
                bottom={infoBottom}
                onFollow={() => followAuthor(item)}
                onOpenProfile={() => openProfile(item)}
                onAudio={() => openAudio(item)}
                onEffect={() => openEffect(item)}
                onLocation={() => {
                  // Resolve "Kyoto, Japan" to the place id instead of a name slug.
                  const known =
                    useLocationStore.getState().locations[slugify(item.location ?? '')] ??
                    findLocationByName(item.location);
                  go(`/explore/location/${known?.id ?? slugify(item.location ?? '')}`);
                }}
              />

              <ReelActions
                reel={item}
                liked={liked}
                saved={saved}
                following={isFollowing(item)}
                bottom={railBottom}
                onOpenProfile={() => openProfile(item)}
                onFollow={() => followAuthor(item)}
                onLike={() => {
                  haptic();
                  toggleLike(item.id);
                }}
                onComment={() => setSheet('comments')}
                onShare={share}
                onSave={() => {
                  haptic();
                  toggleSave(item.id);
                }}
                onMore={() => setSheet('options')}
                onAudio={() => openAudio(item)}
              />

              {active && currentIndex % 5 === 4 && sponsoredAds[0] ? (
                <View style={{ position:'absolute',left:14,right:72,bottom:infoBottom+118,zIndex:6,borderRadius:12,backgroundColor:'rgba(0,0,0,0.82)',padding:12 }}>
                  <Text style={{color:'#FFFFFF',fontSize:10,fontWeight:'900',marginBottom:4}}>SPONSORED</Text>
                  <Text numberOfLines={1} style={{color:'#FFFFFF',fontSize:14,fontWeight:'800'}}>{sponsoredAds[0].title}</Text>
                  {sponsoredAds[0].description ? <Text numberOfLines={2} style={{color:'#E6E6E6',fontSize:11,marginTop:3}}>{sponsoredAds[0].description}</Text> : null}
                  <Pressable onPress={()=>{const ad=sponsoredAds[0];void recordAdEvent(ad.id,'click','REELS').catch(()=>{});void Linking.openURL(ad.cta_url).catch(()=>{});}} style={{alignSelf:'flex-start',marginTop:8,backgroundColor:'#0095F6',borderRadius:7,paddingHorizontal:12,paddingVertical:8}}>
                    <Text style={{color:'#FFFFFF',fontSize:12,fontWeight:'800'}}>{sponsoredAds[0].cta_type.replaceAll('_',' ')}</Text>
                  </Pressable>
                  <Pressable onPress={()=>{const ad=sponsoredAds[0];setSponsoredAds(items=>items.filter(x=>x.id!==ad.id));void recordAdEvent(ad.id,'hide','REELS').catch(()=>{});}} style={{position:'absolute',right:8,top:8,padding:5}}>
                    <Ionicons name="close" size={16} color="#FFFFFF"/>
                  </Pressable>
                </View>
              ) : null}
              {active && item.video ? (
                <View style={[styles.progress, { bottom: tabBarHeight }]}>
                  <ReelProgress progress={progress} paused={sheet !== null} />
                </View>
              ) : null}
            </View>
          );
        }}
      />

      {/* The title and camera sit above the video, like the Reels tab. */}
      <View style={[styles.topBar, { paddingTop: insets.top + 4 }]} pointerEvents="box-none">
        <Pressable
          onPress={() => goBack('/home')}
          style={[styles.topButton, canGoBack ? null : styles.hidden]}
          accessibilityRole="button"
          accessibilityLabel="Back"
          disabled={!canGoBack}>
          <Ionicons name="chevron-back" size={28} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.topTitle}>Reels</Text>
        <View style={styles.topRight}>
          <Pressable
            onPress={toggleMuted}
            style={styles.topButton}
            accessibilityRole="button"
            accessibilityLabel={muted ? 'Unmute reels' : 'Mute reels'}>
            <Ionicons
              name={muted ? 'volume-mute-outline' : 'volume-high-outline'}
              size={24}
              color="#FFFFFF"
            />
          </Pressable>
          <Pressable
            onPress={() => go('/create/reel')}
            style={styles.topButton}
            accessibilityRole="button"
            accessibilityLabel="Create a reel">
            <Ionicons name="camera-outline" size={26} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>


      {currentReel ? (
        <>
          <ReelCommentsSheet
            visible={sheet === 'comments'}
            reelId={currentReel.id}
            totalComments={currentReel.comments}
            onClose={() => setSheet(null)}
          />
          <ReelShareSheet
            visible={sheet === 'share'}
            reel={currentReel}
            onClose={() => setSheet(null)}
          />
          <ReelOptionsSheet
            visible={sheet === 'options'}
            reel={currentReel}
            saved={savedIds.includes(currentReel.id) || currentReel.savedByMe}
            following={isFollowing(currentReel)}
            isOwn={currentReel.username === me}
            onClose={() => setSheet(null)}
            onSave={() => {
              haptic();
              toggleSave(currentReel.id);
              setSheet(null);
            }}
            onNotInterested={() => notInterested(currentReel)}
            onReport={() => report(currentReel)}
            onCopyLink={() => void copyLink(currentReel)}
            onShare={share}
            onAudio={() => openAudio(currentReel)}
            onEffect={() => openEffect(currentReel)}
            effectId={currentReel.effects[0]}
            onProfile={() => openProfile(currentReel)}
            onFollow={() => {
              followAuthor(currentReel);
              setSheet(null);
            }}
            onArchive={() => {
              setSheet(null);
              hideReel(currentReel.id);
              showToast('Reel archived');
            }}
            onDelete={() => deleteCurrent(currentReel)}
          />
        </>
      ) : null}

      <ReelToast />
    </View>
  );
}

/** First load only: a spinner instead of an empty flash. */
function loadingFirstPage(status: string, count: number): boolean {
  return (status === 'idle' || status === 'loading') && count === 0;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  loader: { flex: 1 },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    zIndex: 4,
  },
  topButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hidden: { opacity: 0 },
  topTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  topRight: { flexDirection: 'row', alignItems: 'center' },
  progress: { position: 'absolute', left: 0, right: 0, zIndex: 3 },
  tabBar: { position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 5 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 10 },
  emptyTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  emptyBody: { color: '#D3D3D3', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  emptyButton: {
    marginTop: 8,
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: 8,
    backgroundColor: '#0095F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
