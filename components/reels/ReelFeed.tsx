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
import { useIsFocused } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { useNetInfo } from '@react-native-community/netinfo';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Modal,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  AppState,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { lightHaptic } from '@/lib/haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useProfileStore } from '@/store/profileStore';
import { useFollowStore } from '@/store/followStore';
import { fetchDeliveredAds, type DeliveredAd } from '@/lib/api';
import { ReelAdPage } from '@/components/ads/ReelAdPage';
import { useAdStore } from '@/store/adStore';
import { getReelAdAnchors, recordDisplayedReel, removeReelAdAnchor } from '@/lib/reelAdSession';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { useLocationStore } from '@/store/locationStore';
import { findLocationByName } from '@/lib/mockLocations';
import { useReelsStore } from '@/store/reelsStore';
import { useStaffStore } from '@/store/staffStore';
import { Image as ExpoImage } from 'expo-image';
import { showDeleteError } from '@/utils/deleteError';
import { confirm } from '@/utils/confirm';
import { generateReelLink } from '@/utils/deepLink';
import { go, goBack, goProfileAfterCreate, goReplace } from '@/utils/navigation';
import { reelFromFeedPost, type Reel } from '@/lib/reels';
import { normalizePostPrivacy, postPrivacyLabels, type PostPrivacySettings } from '@/lib/postPrivacy';
import { updatePostPrivacy, type PostAudience } from '@/lib/api';
import { PostPrivacySheet } from '@/components/posts/PostPrivacySheet';
import { ModerationDeleteDialog } from '@/components/posts/ModerationDeleteDialog';
import { useModalTransition } from '@/lib/useModalTransition';
import { orderReels } from '@/lib/exploreViewer';
import { cacheVideo, cancelAllVideoDownloads, hydrateVideoCache } from '@/lib/videoCache';
import { REEL_PLAYER_POOL_SIZE, watchedReelCacheUrl } from '@/lib/media/reelPlayback';
import { reelPlayerSource } from '@/lib/media/reelPlayerSources';
import { activateReel, primeOnDragStart, getReelPlayer, stopReelPlayerPool, syncReelPlayerPool, type ReelPoolEntry } from '@/lib/media/reelPlayerPool';
import { useFeedVideoStore } from '@/store/feedVideoStore';
import { partialProfileFromAuthor, profileRoute } from '@/lib/profileQueries';
import { ensureReelProfile } from '@/lib/reelPeople';
import { ReelTaggedSheet } from './ReelTaggedSheet';
import { notifyScroll } from '@/lib/hooks/useOnScreen';
import { sendRankingSignal } from '@/lib/rankingApi';
import { REEL_NEIGHBOUR_DELAY_MS, RESUME_MEDIA_DELAY_MS } from '@/lib/resumeOptimizer';
import { ReelActions } from './ReelActions';
import { RepostSheet, type RepostSheetMode } from '@/components/posts/RepostSheet';
import { setPostReposted } from '@/lib/feed';
import { ReelCommentsSheet } from './ReelCommentsSheet';
import { ReelGiftSheet } from './ReelGiftSheet';
import { ReelInfo } from './ReelInfo';
import { ReelOptionsSheet } from './ReelOptionsSheet';
import { ReelProgress } from './ReelProgress';
import { ReelSheet, ReelSheetRow } from './ReelSheet';
import { ReelScrim } from './ReelScrim';
import { ReelShareSheet } from './ReelShareSheet';
import { ReelToast } from './ReelToast';
import { createReelPrefetchQueue } from '@/lib/media/reelPrefetchQueue';
import { ReelVideo } from './ReelVideo';

type Sheet = 'comments' | 'share' | 'options' | 'privacy' | 'tags' | null;

/** The speeds the player offers, slow to fast, as the Android player does. */
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2] as const;

type Props = {
  /** Open on this reel (deep link `esogram://reel/456`). */
  initialReelId?: string;
  /** Open with a sheet already up (`esogram://reel/456/comments`). */
  initialSheet?: Sheet;
  /** The Reels tab keeps the tab bar visible over the video. */
  showTabBar?: boolean;
  /**
   * Explore opens the player with its own wall order, so swipe up continues the
   * Explore reels instead of the main Reels feed.
   */
  reelOrder?: string[];
  /**
   * Opened right after a reel was published. Back then opens the profile, so a
   * finished create flow never returns to an editor with nothing in it.
   */
  fromCreate?: boolean;
  /** Profile Reels viewer: show only this account's reels, no ads or extras. */
  profileUsername?: string;
  /** Profile grid order of reel ids; the viewer stops at the end of this list. */
  profileReelOrder?: string[];
  /** Profile viewer: ids pinned on the owner's profile grid. */
  profilePinnedIds?: string[];
  /** Own profile Reels viewer: pin or unpin this reel on the profile. */
  onTogglePinProfile?: (reelId: string, pinned: boolean) => Promise<{ ok: boolean; message?: string }> | void;
  /** Profile viewer: close the modal instead of navigating back. */
  onExit?: () => void;
  /** Profile viewer: close before an allowed external page opens. */
  onBeforeLeave?: () => void;
};



/** One full-screen page in the Reels pager: a reel or a sponsored page. */
type FeedPage =
  | { kind: 'reel'; key: string; reel: Reel; reelIndex: number }
  | { kind: 'ad'; key: string; ad: DeliveredAd; anchorReelId: string; slot: number };

export function ReelFeed({ initialReelId, initialSheet = null, showTabBar = false, reelOrder, fromCreate = false, profileUsername, profileReelOrder, profilePinnedIds, onTogglePinProfile, onExit, onBeforeLeave }: Props) {
  const router = useRouter();
  const profileMode = Boolean(profileUsername);
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  // Height of this player. Each page and the scroll snap use the exact same
  // number, so one swipe always lands on one full video. The window height is
  // the starting value so the pager renders at once; the first layout event
  // replaces it with the measured size. On some web builds that event never
  // arrives, and a zero height would keep every reel (and its player) unmounted.
  const [measuredHeight, setMeasuredHeight] = useState(0);
  const pageHeight = measuredHeight > 0 ? measuredHeight : height;
  // A tablet shows a 9:16 frame centred in the screen, never stretched or cut.
  const frameWidth = Math.min(width, Math.round((pageHeight * 9) / 16));

  const status = useReelsStore((state) => state.status);
  const lastError = useReelsStore((state) => state.lastError);
  const currentIndex = useReelsStore((state) => state.currentIndex);
  const likedIds = useReelsStore((state) => state.likedIds);
  const savedIds = useReelsStore((state) => state.savedIds);
  const muted = useReelsStore((state) => state.muted);
  const adsRemoved = useAdStore((state) => state.adsRemoved);
  const isPremium = useAdStore((state) => state.isPremium);
  const hiddenAds = useAdStore((state) => state.hiddenAds);
  const mutedAdvertisers = useAdStore((state) => state.mutedAdvertisers);
  const runtimeAdConfig = useAdStore((state) => state.runtimeConfig);
  const dataSaver = useFeedVideoStore((state) => state.dataSaver);
  const load = useReelsStore((state) => state.load);
  const setCurrentIndex = useReelsStore((state) => state.setCurrentIndex);
  const toggleLike = useReelsStore((state) => state.toggleLike);
  const toggleSave = useReelsStore((state) => state.toggleSave);
  const [repostOverrides, setRepostOverrides] = useState<Record<string, { reposted: boolean; count: number }>>({});
  const [repostSheet, setRepostSheet] = useState<{ reel: Reel; mode: RepostSheetMode } | null>(null);
  const updateRepost = (reel: Reel, next: boolean) => {
    const current = repostOverrides[reel.id] ?? { reposted: Boolean(reel.repostedByMe), count: Number(reel.reposts ?? 0) };
    const optimistic = { reposted: next, count: Math.max(0, current.count + (current.reposted === next ? 0 : next ? 1 : -1)) };
    setRepostOverrides((all) => ({ ...all, [reel.id]: optimistic }));
    return optimistic;
  };
  const commitRepost = (reel: Reel, next: boolean) => {
    const before = repostOverrides[reel.id] ?? { reposted: Boolean(reel.repostedByMe), count: Number(reel.reposts ?? 0) };
    updateRepost(reel, next);
    setPostReposted(reel.id, next)
      .then((answer) => {
        setRepostOverrides((all) => ({ ...all, [reel.id]: { reposted: answer.reposted, count: answer.repost_count } }));
      })
      .catch(() => {
        setRepostOverrides((all) => ({ ...all, [reel.id]: before }));
        showToast('Could not update repost');
      });
  };
  const toggleMuted = useReelsStore((state) => state.toggleMuted);
  const markViewed = useReelsStore((state) => state.markViewed);
  const hideReel = useReelsStore((state) => state.hideReel);
  const removeReel = useReelsStore((state) => state.removeReel);
  const mergeReels = useReelsStore((state) => state.mergeReels);
  const hiddenIds = useReelsStore((state) => state.hiddenIds);
  const pendingDeleteIds = useReelsStore((state) => state.pendingDeleteIds);
  const showToast = useReelsStore((state) => state.showToast);

  const downloadReel = useCallback(async (reel: Reel) => {
    setSheet(null);
    const source = typeof reel.video === 'string' ? reel.video : '';
    if (!source) {
      showToast('This reel has no video to download');
      return;
    }
    try {
      if (Platform.OS === 'web') {
        const link = document.createElement('a');
        link.href = source;
        link.download = `esogram-reel-${reel.id}.mp4`;
        link.target = '_blank';
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
        link.remove();
        showToast('Download started');
        return;
      }
      const FileSystem = await import('expo-file-system/legacy');
      const MediaLibrary = await import('expo-media-library');
      const permission = await MediaLibrary.requestPermissionsAsync(true);
      if (!permission.granted) {
        showToast('Allow photo access to download');
        return;
      }
      const target = `${FileSystem.cacheDirectory ?? ''}reel-${reel.id}.mp4`;
      const downloaded = await FileSystem.downloadAsync(source, target);
      await MediaLibrary.saveToLibraryAsync(downloaded.uri);
      showToast('Reel saved to your phone');
    } catch {
      showToast('Could not download this reel');
    }
  }, [showToast]);

  // False while another screen sits on top of the player, so the video stops.
  const focused = useIsFocused();
  const { type: connectionType, isConnected, isInternetReachable } = useNetInfo();
  const [appActive, setAppActive] = useState(() => AppState.currentState === 'active' || AppState.currentState === null);
  // True once the app has returned from the background: restore the reel on
  // screen first, then its neighbours after that starts.
  const resumeStagger = useRef(false);
  const [prefetch] = useState(createReelPrefetchQueue);

  const me = useProfileStore((state) => state.me);
  const canModerate = useStaffStore((state) => state.hasAccess) === true;
  const checkStaff = useStaffStore((state) => state.check);
  const followingMap = useProfileStore((state) => state.following);
  const followUser = useFollowStore((state) => state.followUser);
  const unfollowUser = useFollowStore((state) => state.unfollowUser);

  const allReels = useReelsStore((state) => state.reels);
  const cachedPosts = useFeedVideoStore((state) => state.cachedPosts);
  const cachedPost = cachedPosts[initialReelId ?? ''];
  const initialReel = useMemo(
    () => cachedPost && !hiddenIds.includes(cachedPost.id) && !pendingDeleteIds.includes(cachedPost.id)
      && cachedPost.media.some((media) => media.type === 'video') ? reelFromFeedPost(cachedPost) : null,
    [cachedPost, hiddenIds, pendingDeleteIds]
  );
  const profileUsers = useProfileStore((state) => state.users);
  const blockedUsers = useProfileStore((state) => state.blocked);
  // Reels from private accounts are for followers only. This is the same gate
  // the profile and post screens use, applied before the first page renders.
  const reels = useMemo(() => {
    const idSet = profileMode && profileReelOrder?.length ? new Set(profileReelOrder) : null;
    const source =
      initialReel && !allReels.some((reel) => reel.id === initialReel.id) ? [initialReel, ...allReels] : allReels;
    const visible = source.filter((reel) => {
      if (profileMode && reel.username !== profileUsername) return false;
      if (idSet && !idSet.has(reel.id) && reel.id !== initialReelId) return false;
      if (blockedUsers.includes(reel.username)) return false;
      const author = profileUsers[reel.username];
      if (!author?.isPrivate) return true;
      if (reel.username === me) return true;
      return (followingMap[me] ?? []).includes(reel.username);
    });
    if (!profileMode || !profileReelOrder?.length) return visible;
    const known = new Map(visible.map((reel) => [reel.id, reel]));
    const ordered: Reel[] = [];
    const seen = new Set<string>();
    for (const id of profileReelOrder) {
      const reel = known.get(id);
      if (!reel || seen.has(id)) continue;
      seen.add(id);
      ordered.push(reel);
    }
    // Keep the tapped reel even if the profile order has not caught up yet.
    if (initialReelId && !seen.has(initialReelId)) {
      const tapped = known.get(initialReelId);
      if (tapped) ordered.unshift(tapped);
    }
    return ordered;
  }, [
    allReels,
    blockedUsers,
    followingMap,
    initialReel,
    initialReelId,
    me,
    profileMode,
    profileReelOrder,
    profileUsers,
    profileUsername,
  ]);

  const [sheet, setSheet] = useState<Sheet>(null);
  const [moderationReel, setModerationReel] = useState<Reel | null>(null);
  const moderationTransition = useModalTransition();
  useEffect(() => {
    void checkStaff();
  }, [checkStaff]);
  useEffect(() => {
    if (sheet === 'options') void checkStaff();
  }, [checkStaff, sheet]);
  const [privacyReelId, setPrivacyReelId] = useState<string | null>(null);
  const [reelPrivacy, setReelPrivacy] = useState<PostPrivacySettings>(() => normalizePostPrivacy(null));
  const changeReelPrivacy = (reelId: string, patch: Partial<PostPrivacySettings>) => {
    setReelPrivacy((previous) => normalizePostPrivacy({ ...previous, ...patch }));
    setPrivacyReelId(reelId);
    void updatePostPrivacy(reelId, patch)
      .then(async () => {
        // A reel made private leaves the pinned list at once.
        const wasPinned = Boolean(
          profilePinnedIds?.includes(reelId) || useReelsStore.getState().reels.find((item) => item.id === reelId)?.pinned
        );
        if (patch.audience && patch.audience !== 'EVERYONE' && wasPinned && onTogglePinProfile) {
          const result = await Promise.resolve(onTogglePinProfile(reelId, false));
          if (result && !result.ok) showToast(result.message || 'Could not update pin. Try again.');
        }
      })
      .catch(() => showToast('Could not save privacy settings'));
  };
  const [commentReel, setCommentReel] = useState<Reel | null>(null);
  const openComments = (reel: Reel) => {
    if (reel.allowComments === false) return;
    setCommentReel(reel);
    setSheet('comments');
  };
  // The gift sheet is separate: the reel keeps playing under it.
  const [giftOpen, setGiftOpen] = useState(false);
  // The "For you" menu at the top left: everyone, or the people I follow.
  const [mode, setMode] = useState<'forYou' | 'following'>('forYou');
  const [feedMenu, setFeedMenu] = useState(false);
  const listRef = useRef<FlatList<FeedPage>>(null);
  const [progress, setProgress] = useState(0);
  // Id of the reel that has really started. Prefetch waits for it, so downloads
  // do not compete with the first video the user is waiting to see.
  const [startedId, setStartedId] = useState<string | null>(null);
  const [cacheReadyId, setCacheReadyId] = useState<string | null>(null);
  // Playback speed for every reel in this session. 1 is normal.
  const [speed, setSpeed] = useState(1);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [scrolling, setScrolling] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  // Bumped when the player pool assigns new reels or the disk map hydrates.
  const [poolVersion, setPoolVersion] = useState(0);
  const [cacheVersion, setCacheVersion] = useState(0);
  const [adSessionVersion, setAdSessionVersion] = useState(0);
  const [sponsoredAds,setSponsoredAds]=useState<DeliveredAd[]>([]);
  const opened = useRef(false);
  const scrollOffsetRef = useRef(0);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPageHeightRef = useRef(0);

  // "Following" keeps only the accounts I follow (and my own reels).
  const visibleReels = useMemo(() => {
    if (profileMode || mode === 'forYou') return reels;
    const followed = followingMap[me] ?? [];
    return reels.filter((reel) => reel.username === me || followed.includes(reel.username));
  }, [mode, reels, followingMap, me, profileMode]);

  // Explore hands over its wall order: those reels, in that order. Reels from
  // the grid that are not in the main Reels store are built from the video
  // posts the grid cached, so swiping through Search never jumps to an
  // unrelated feed.
  const list = useMemo(() => {
    if (profileMode || !reelOrder?.length) return visibleReels;
    const followed = followingMap[me] ?? [];
    return orderReels<Reel>({
      visible: visibleReels,
      order: reelOrder,
      cachedPosts,
      getId: (reel) => reel.id,
      toReel: reelFromFeedPost,
      canShow: (post) => {
        const username = post.author.username;
        if (blockedUsers.includes(username)) return false;
        const author = profileUsers[username];
        if (author?.isPrivate && username !== me && !followed.includes(username)) return false;
        if (mode === 'following' && username !== me && !followed.includes(username)) return false;
        return true;
      },
    });
  }, [visibleReels, reelOrder, cachedPosts, blockedUsers, profileUsers, followingMap, me, mode, profileMode]);

  // Ads that the user has not hidden or muted. The pager adds an ad page only
  // when one of these is available.
  const availableAds = useMemo(
    () =>
      sponsoredAds.filter((ad) => {
        // Staff keep full ad visibility so they can monitor campaigns.
        if (canModerate) return true;
        if (hiddenAds.includes(ad.id)) return false;
        const label = String(ad.advertiser_label || 'Advertiser');
        return !mutedAdvertisers.includes(label);
      }),
    [canModerate, hiddenAds, mutedAdvertisers, sponsoredAds]
  );

  // The pager: reels in order, with a full-screen ad page only at session
  // anchors, after the configured number of organic reels (8 by default). No anchor is added without an
  // available ad, so the list never shows an empty or placeholder ad page.
  // Premium accounts never see ads. Admin and moderator accounts still do.
  const showAds = !profileMode && runtimeAdConfig?.placements.reelsEnabled !== false && (canModerate || (!adsRemoved && !isPremium));
  const reelsAdFrequency = runtimeAdConfig?.placements.reelsEvery ?? 8;
  const pages = useMemo<FeedPage[]>(() => {
    const result: FeedPage[] = [];
    const anchors = getReelAdAnchors();
    list.forEach((reel, reelIndex) => {
      result.push({ kind: 'reel', key: `reel-${reel.id}`, reel, reelIndex });
      if (!showAds || availableAds.length === 0) return;
      const slot = anchors.get(reel.id);
      if (slot === undefined) return;
      const ad = availableAds[slot % availableAds.length];
      if (!ad) return;
      result.push({ kind: 'ad', key: `ad-${reel.id}`, ad, anchorReelId: reel.id, slot });
    });
    return result;
  }, [adSessionVersion, availableAds, list, showAds]);

  const startPage = useMemo(() => {
    if (!initialReelId) return 0;
    const index = pages.findIndex((page) => page.kind === 'reel' && page.reel.id === initialReelId);
    return index >= 0 ? index : 0;
  }, [initialReelId, pages]);

  // Before the opening effect runs, the visible page is the requested reel
  // (startPage), never page 0. This marks the tapped reel as seen, not the first.
  const pageIndexForView = opened.current ? pageIndex : startPage;
  const currentPage = pages[Math.min(pageIndexForView, Math.max(0, pages.length - 1))];
  const currentReel = currentPage?.kind === 'reel' ? currentPage.reel : undefined;
  const commentTarget = commentReel ?? currentReel;

  // The player window: current reel, next 3 and previous 2. Neighbours join
  // only after the current reel has really started, so they never slow its
  // first frame. The range queue warms further ahead without adding players.
  const poolEntries = useMemo<ReelPoolEntry[]>(() => {
    if (pages.length === 0) return [];
    const entries: ReelPoolEntry[] = [];
    const seen = new Set<string>();
    const add = (page: FeedPage | undefined): boolean => {
      if (!page || page.kind !== 'reel') return false;
      const reel = page.reel;
      if (seen.has(reel.id) || reel.sensitive || !reel.video) return false;
      const source = reelPlayerSource(reel);
      if (!source) return false;
      seen.add(reel.id);
      entries.push({ key: reel.id, source });
      return true;
    };
    const index = Math.min(pageIndexForView, Math.max(0, pages.length - 1));
    const visible = pages[index];
    const isReelPage = visible?.kind === 'reel' && !visible.reel.sensitive && Boolean(visible.reel.video);
    if (isReelPage) add(visible);
    if (isReelPage && startedId === null) return entries;
    let ahead = 0;
    for (let cursor = index + 1; cursor < pages.length && ahead < 3 && entries.length < REEL_PLAYER_POOL_SIZE; cursor += 1) {
      if (add(pages[cursor])) ahead += 1;
    }
    if (!isReelPage) {
      // On an ad page, preload the next three reels instead of the ad.
      for (let cursor = index; cursor < pages.length && ahead < 3 && entries.length < REEL_PLAYER_POOL_SIZE; cursor += 1) {
        if (pages[cursor]?.kind === 'reel' && add(pages[cursor])) ahead += 1;
      }
    }
    let behind = 0;
    for (let cursor = index - 1; cursor >= 0 && behind < 2 && entries.length < REEL_PLAYER_POOL_SIZE; cursor -= 1) {
      if (add(pages[cursor])) behind += 1;
    }
    return entries;
  }, [cacheVersion, pageIndexForView, pages, startedId]);

  const poolSignature = useMemo(
    () => poolEntries.map((entry) => `${entry.key}:${JSON.stringify(entry.source)}`).join('|'),
    [poolEntries]
  );

  useEffect(() => {
    if (!focused || !appActive) {
      stopReelPlayerPool();
      setPoolVersion((value) => value + 1);
      return;
    }
    if (resumeStagger.current) {
      resumeStagger.current = false;
      // Restore the reel on screen alone, so coming back from another app
      // does not start several native players and their audio at one moment.
      const current = poolEntries.filter((entry) => entry.key === currentReel?.id);
      syncReelPlayerPool(current.length ? current : poolEntries.slice(0, 1));
      setPoolVersion((value) => value + 1);
      const timer = setTimeout(() => {
        if (AppState.currentState !== 'active') return;
        syncReelPlayerPool(poolEntries);
        setPoolVersion((value) => value + 1);
      }, REEL_NEIGHBOUR_DELAY_MS);
      return () => clearTimeout(timer);
    }
    syncReelPlayerPool(poolEntries);
    setPoolVersion((value) => value + 1);
  }, [appActive, focused, poolSignature]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeReelKey = focused && appActive && sheet === null ? currentReel?.id ?? null : null;
  useLayoutEffect(() => {
    activateReel(activeReelKey);
    if (!activeReelKey) prefetch.setPausedForPlayback(true);
  }, [activeReelKey, prefetch]);

  useEffect(() => {
    let resumeTimer: ReturnType<typeof setTimeout> | null = null;
    const subscription = AppState.addEventListener('change', (state) => {
      if (resumeTimer) { clearTimeout(resumeTimer); resumeTimer = null; }
      if (state !== 'active') {
        resumeStagger.current = true;
        prefetch.setPausedForPlayback(true);
        stopReelPlayerPool();
        cancelAllVideoDownloads();
        setAppActive(false);
        return;
      }
      // Paint the visible screen first, then bring the players back.
      resumeTimer = setTimeout(() => {
        resumeTimer = null;
        if (AppState.currentState === 'active') setAppActive(true);
      }, RESUME_MEDIA_DELAY_MS);
    });
    return () => {
      if (resumeTimer) clearTimeout(resumeTimer);
      subscription.remove();
    };
  }, [prefetch]);

  useEffect(() => () => {
    stopReelPlayerPool();
    prefetch.update([]);
    prefetch.setPausedForPlayback(true);
    cancelAllVideoDownloads();
  }, [prefetch]);

  useEffect(() => {
    const horizon = connectionType === 'wifi' ? 14 : 8;
    const urls = !activeReelKey || dataSaver || isConnected === false || isInternetReachable === false ? [] :
      pages.slice(pageIndexForView + 1).filter((page) => page.kind === 'reel').slice(0, horizon).flatMap((page) =>
        page.kind === 'reel' && !page.reel.sensitive && typeof page.reel.lowVideo === 'string' ? [page.reel.lowVideo] : []);
    prefetch.update(urls);
  }, [activeReelKey, connectionType, dataSaver, isConnected, isInternetReachable, pageIndexForView, pages, prefetch]);

  useEffect(() => {
    if (startedId === null) return;
    // Refresh pool sources now that background downloads may have completed.
    setCacheVersion((value) => value + 1);
  }, [startedId]);

  const safeBottom = Math.max(insets.bottom, 8);
  const tabBarHeight = showTabBar ? safeBottom + 54 : 0;
  const controlsBottom = (showTabBar ? tabBarHeight : safeBottom) + 12;

  useEffect(() => {
    if (status === 'idle') void load();
    // Load the url -> file map once, so cached reels start from disk.
    void hydrateVideoCache().then(() => setCacheVersion((value) => value + 1));
  }, [status, load, profileMode, showAds]);

  // Refresh ad content on every visit so admin edits appear without restarting.
  useEffect(() => {
    if (!focused || !showAds) return;
    let active = true;
    void fetchDeliveredAds('REELS')
      .then((result) => { if (active) setSponsoredAds(result.ads ?? []); })
      .catch(() => {});
    return () => { active = false; };
  }, [focused, showAds]);

  // Closing the Reel returns to the feed with the mute choice made here, so
  // the feed video keeps playing muted or unmuted as the viewer left it.
  useEffect(
    () => () => {
      useFeedVideoStore.getState().setMuted(useReelsStore.getState().muted);
    },
    []
  );

  // Cache the watched reel after most of it has played. Neighbours are
  // buffered by their players rather than downloaded as complete extra files.
  useEffect(() => {
    const url = watchedReelCacheUrl(currentReel, cacheReadyId, dataSaver, focused);
    if (url) void cacheVideo(url);
  }, [cacheReadyId, currentReel, dataSaver, focused]);

  // The still frames of the first reels load before a swipe, so the next reel
  // never shows a black frame while its video starts.
  useEffect(() => {
    list.slice(0, 12).forEach((reel) => {
      const uri = typeof reel.poster === 'string' ? reel.poster : undefined;
      if (uri) void ExpoImage.prefetch(uri).catch(() => {});
    });
  }, [list]);

  // A deep link opens on its reel page, once the pager has that reel.
  useEffect(() => {
    if (opened.current || pages.length === 0) return;
    opened.current = true;
    const page = initialReelId
      ? pages.find((item) => item.kind === 'reel' && item.reel.id === initialReelId)
      : undefined;
    const targetPage = page ? pages.indexOf(page) : 0;
    const reelIndex = page && page.kind === 'reel' ? page.reelIndex : 0;
    setPageIndex(targetPage);
    setCurrentIndex(reelIndex);
    if (initialSheet) {
      setCommentReel(null);
      setSheet(initialSheet);
    }
  }, [pages, initialReelId, initialSheet, setCurrentIndex]);

  useEffect(() => {
    setProgress(0);
    // A new page is on screen: the gift sheet belongs to the old reel.
    setGiftOpen(false);
    if (currentPage?.kind === 'reel') {
      markViewed(currentPage.reel.id);
    }
  }, [currentPage, markViewed]);

  // Count only an organic reel that is actually the settled page. Re-seeing
  // the same reel does not count again, and the session module keeps this
  // progress across a refresh or reopen.
  useEffect(() => {
    if (profileMode || !showAds || currentPage?.kind !== 'reel') return;
    const { anchored } = recordDisplayedReel(currentPage.reel.id, availableAds.length > 0 && showAds, reelsAdFrequency);
    if (anchored) setAdSessionVersion((value) => value + 1);
  }, [availableAds.length, currentPage, profileMode, showAds, reelsAdFrequency]);
  const impressionId = focused && appActive && !profileMode ? currentReel?.id : undefined;
  useEffect(() => {
    if (impressionId) sendRankingSignal({ postId: impressionId, signal: 'impression' });
  }, [impressionId]);

  useEffect(() => {
    if (list.length > 0 && currentIndex >= list.length) {
      setCurrentIndex(list.length - 1);
    }
  }, [currentIndex, list.length, setCurrentIndex]);
  useEffect(() => {
    if (pages.length === 0 || pageIndex < pages.length) return;
    const next = pages.length - 1;
    setPageIndex(next);
    const page = pages[next];
    if (page?.kind === 'reel') setCurrentIndex(page.reelIndex);
  }, [pageIndex, pages, setCurrentIndex]);
  /*
   * The settled offset is the active reel. Full-height paging makes this exact,
   * and unlike `onViewableItemsChanged` it cannot report row 1 after a deep
   * link has already jumped to row 3.
   */
  const scrollSettled = useRef(false);
  const dragging = useRef(false);
  const dragStartOffset = useRef(0);
  const primed = useRef(false);
  useEffect(() => {
    // The first scroll event can arrive before `initialScrollIndex` has moved
    // the list, and it reports row 0. Let the first layout settle first.
    scrollSettled.current = false;
    const timer = setTimeout(() => {
      scrollSettled.current = true;
    }, 450);
    return () => clearTimeout(timer);
  }, [initialReelId]);

  const clearSettleTimer = () => {
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  };
  const settleToOffset = (offset: number) => {
    if (!scrollSettled.current || pageHeight <= 0) return;
    const raw = Math.round(offset / pageHeight);
    const index = Math.max(0, Math.min(pages.length - 1, raw));
    const settled = pages[index];
    if (index !== pageIndex) {
      prefetch.setPausedForPlayback(true);
      activateReel(focused && appActive && sheet === null && settled?.kind === 'reel' ? settled.reel.id : null);
      setPageIndex(index);
      const page = pages[index];
      if (page?.kind === 'reel') setCurrentIndex(page.reelIndex);
    }
    setScrolling(false);
  };
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    // An ad video measures its place in the window on every scroll.
    notifyScroll();
    scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
    // A mouse wheel, trackpad or keyboard scroll on web sends scroll events
    // but no drag or momentum end events. Settle the page once the scrolling
    // stops, so the visible reel becomes the one that plays.
    if (dragging.current) {
      const delta = scrollOffsetRef.current - dragStartOffset.current;
      if (!primed.current && pageHeight > 0 && Math.abs(delta) >= pageHeight * 0.12) {
        primed.current = true;
        primeOnDragStart(pages.map((page) => page.kind === 'reel' ? page.reel.id : null), delta > 0 ? 1 : -1);
      }
      return;
    }
    clearSettleTimer();
    settleTimerRef.current = setTimeout(() => settleToOffset(scrollOffsetRef.current), 100);
  };
  const onScrollBeginDrag = () => {
    dragging.current = true;
    dragStartOffset.current = scrollOffsetRef.current;
    primed.current = false;
    scrollSettled.current = true;
    clearSettleTimer();
    setScrolling(true);
  };
  const onScrollEndDrag = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    dragging.current = false;
    scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
    clearSettleTimer();
    // Fallback for a drag that does not start momentum on some devices.
    settleTimerRef.current = setTimeout(() => {
      if (scrollSettled.current) settleToOffset(scrollOffsetRef.current);
    }, 100);
  };
  const onMomentumScrollBegin = () => {
    clearSettleTimer();
  };
  const onMomentumScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    clearSettleTimer();
    scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
    settleToOffset(event.nativeEvent.contentOffset.y);
  };

  useEffect(() => () => clearSettleTimer(), []);

  // Keep the same reel centred when the screen size or orientation changes.
  useEffect(() => {
    if (pageHeight <= 0) return;
    const previous = lastPageHeightRef.current;
    lastPageHeightRef.current = pageHeight;
    if (previous > 0 && previous !== pageHeight) {
      const offset = pageHeight * pageIndex;
      scrollOffsetRef.current = offset;
      listRef.current?.scrollToOffset({ offset, animated: false });
    }
  }, [pageHeight, pageIndex]);
  const missing = status === 'ready' && reels.length === 0;
  const notFound =
    status === 'ready' &&
    Boolean(initialReelId) &&
    !reels.some((reel) => reel.id === initialReelId);
  const emptyFollowing = status === 'ready' && mode === 'following' && list.length === 0 && reels.length > 0;
  const showError = missing && Boolean(lastError);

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
    if (!likedIds[reel.id]) {
      toggleLike(reel.id);
    }
    haptic();
  };

  const copyLink = async (reel: Reel) => {
    await Clipboard.setStringAsync(generateReelLink(reel.id));
    setSheet(null);
    showToast('Link copied');
  };

  const followAuthor = (reel: Reel) => {
    if (!guardRestrictedAction('follow')) return;
    ensureReelProfile({
      username: reel.username,
      userId: reel.authorId,
      displayName: reel.authorDisplayName,
      avatarUrl: typeof reel.avatar === 'string' ? reel.avatar : '',
      isVerified: reel.isVerified,
      isPrivate: reel.authorIsPrivate,
    });
    if (isFollowing(reel)) {
      unfollowUser(reel.username);
      showToast(`Unfollowed ${reel.username}`);
      return;
    }
    const result = followUser(reel.username);
    showToast(
      result === 'requested'
        ? `Follow request sent to ${reel.username}`
        : result === 'following'
          ? `Following ${reel.username}`
          : `Could not follow ${reel.username}`
    );
  };

  const deleteCurrent = async (reel: Reel) => {
    if (reel.username !== me) {
      moderationTransition.afterClose(() => setSheet(null), () => setModerationReel(reel));
      return;
    }
    setSheet(null);
    if (!await confirm({ title: 'Delete reel?', message: 'This reel will be removed from your profile and from Reels.', confirmLabel: 'Delete', destructive: true })) return;
    // A reel opened from the feed can still be in the cache only.
    mergeReels([reel]);
    if (!await removeReel(reel.id)) showDeleteError('reel');
  };

  const openAudio = (reel: Reel) => {
    setSheet(null);
    onBeforeLeave?.();
    go(`/reels/audio/${encodeURIComponent(reel.audio.id)}`);
  };

  const openEffect = (reel: Reel) => {
    setSheet(null);
    if (profileMode) return;
    go(`/reels/effects/${reel.effects[0] ?? 'glitter'}`);
  };

  const openProfile = (reel: Reel) => {
    setSheet(null);
    sendRankingSignal({ postId: reel.id, creatorId: reel.authorId, signal: 'profile_tap' });
    // Inside the profile viewer the owner link stays on this profile.
    if (profileMode) return;
    const author = profileUsers[reel.username];
    go(profileRoute(partialProfileFromAuthor({
      userId: author?.id ?? reel.authorId,
      username: reel.username,
      displayName: author?.displayName ?? reel.authorDisplayName,
      avatarUrl: author?.avatar ?? reel.avatar,
      isVerified: author?.isVerified ?? reel.isVerified,
    })));
  };

  const notInterested = (reel: Reel) => {
    setSheet(null);
    hideReel(reel.id);
    sendRankingSignal({ postId: reel.id, creatorId: reel.authorId, signal: 'not_interested' });
  };

  const interested = (reel: Reel) => {
    setSheet(null);
    sendRankingSignal({ postId: reel.id, creatorId: reel.authorId, signal: 'interested' });
    showToast('More like this in your feed');
  };

  const report = (reel: Reel) => {
    setSheet(null);
    onBeforeLeave?.();
    go(`/report/reel/${reel.id}`);
  };

  // The share sheet carries the public link and the DM list.
  const share = () => {
    setSheet('share');
  };

  // A blocked sound-on autoplay falls back to muted, like a first launch.
  const autoplayBlocked = useCallback(() => {
    if (!useReelsStore.getState().muted) useReelsStore.getState().setMuted(true);
  }, []);

  const canGoBack = useMemo(() => router.canGoBack(), [router]);

  /** A just-published reel leads to the profile; any other reel goes back. */
  const leavePlayer = useCallback(() => {
    if (onExit) {
      onExit();
      return;
    }
    if (!fromCreate) {
      goBack('/home');
      return;
    }
    if (me) goProfileAfterCreate(me);
    else goReplace('/profile');
  }, [fromCreate, me, onExit]);

  // The phone's own Back button does the same after a publish.
  useEffect(() => {
    if (!fromCreate) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (me) goProfileAfterCreate(me);
      else goReplace('/profile');
      return true;
    });
    return () => sub.remove();
  }, [fromCreate, me]);

  // A deep link already has its reel from the feed cache, so the player must
  // not wait for the rest of the Reels feed to arrive.
  if (loadingFirstPage(status, list.length)) {
    return (
      <View style={styles.root}>
        <ActivityIndicator color="#FFFFFF" style={styles.loader} />
      </View>
    );
  }

  if (missing || notFound || emptyFollowing) {
    return (
      <View style={styles.root}>
        <View style={[styles.topBar, { paddingTop: insets.top + 4 }]}>
          <Pressable
            onPress={() => (profileMode ? leavePlayer() : goBack('/reels'))}
            style={styles.topButton}
            accessibilityRole="button"
            accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={28} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.topTitle}>{profileMode ? profileUsername : 'Reels'}</Text>
          <View style={styles.topButton} />
        </View>
        <View style={styles.empty}>
          <Ionicons name="film-outline" size={48} color="#D3D3D3" />
          <Text style={styles.emptyTitle}>
            {showError ? 'Could not load reels' : notFound ? 'This reel is not available' : emptyFollowing ? 'No reels from accounts you follow' : 'No reels yet'}
          </Text>
          <Text style={styles.emptyBody}>
            {profileMode
              ? showError
                ? lastError
                : 'This profile has no reels to play here.'
              : showError ? lastError : notFound
                ? 'The link may have expired, or the reel was removed.'
                : emptyFollowing ? 'See reels from everyone instead.'
                : 'Record a reel and it will play here.'}
          </Text>
          <Pressable
            onPress={() => (profileMode ? leavePlayer() : showError ? void load() : notFound ? go('/reels') : emptyFollowing ? setMode('forYou') : go('/create/reel'))}
            style={styles.emptyButton}
            accessibilityRole="button"
            accessibilityLabel={profileMode ? 'Back to profile' : showError ? 'Retry loading reels' : notFound ? 'Open Reels' : emptyFollowing ? 'Show all reels' : 'Create a reel'}>
            <Text style={styles.emptyButtonText}>
              {profileMode ? 'Back to profile' : showError ? 'Try again' : notFound ? 'Open Reels' : emptyFollowing ? 'Show all reels' : 'Create a reel'}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View
      style={styles.root}
      onLayout={(event) => {
        const next = Math.max(1, Math.round(event.nativeEvent.layout.height));
        if (next !== measuredHeight) setMeasuredHeight(next);
      }}>
      <FlatList
        ref={listRef}
        data={pages}
        extraData={poolVersion}
        keyExtractor={(item) => item.key}
        initialScrollIndex={startPage}
        // Native paging snaps to one full viewport per swipe (also on fast
        // swipes) and snaps back when a small drag is released.
        pagingEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={Platform.OS === 'android' ? pageHeight : undefined}
        disableIntervalMomentum={Platform.OS === 'android'}
        decelerationRate="fast"
        getItemLayout={(_, index) => ({ length: pageHeight, offset: pageHeight * index, index })}
        style={{ height: pageHeight, width: frameWidth, alignSelf: 'center' }}
        // The next reel mounts at once and starts buffering, so a swipe plays
        // at once instead of opening a new player and waiting.
        windowSize={3}
        maxToRenderPerBatch={2}
        initialNumToRender={2}
        updateCellsBatchingPeriod={50}
        removeClippedSubviews
        onScroll={onScroll}
        scrollEventThrottle={16}
        onScrollBeginDrag={onScrollBeginDrag}
        onScrollEndDrag={onScrollEndDrag}
        onMomentumScrollBegin={onMomentumScrollBegin}
        onMomentumScrollEnd={onMomentumScrollEnd}
        onEndReached={profileMode ? undefined : () => void useReelsStore.getState().loadMore()}
        onEndReachedThreshold={0.5}
        renderItem={({ item: page, index }) => {
          // The requested page can play on its first render, before the store
          // synchronizes its index in the opening effect. No video plays while
          // the list is moving; only the snapped, centred page plays.
          const isCurrent = index === pageIndexForView;
          const active = isCurrent && !scrolling;
          if (page.kind === 'ad') {
            return (
              <View style={{ height: pageHeight, width: frameWidth, alignSelf: 'center', backgroundColor: '#000000' }}>
                <ReelAdPage
                  ad={page.ad}
                  active={active && focused && sheet === null}
                  muted={muted}
                  topInset={insets.top}
                  bottomInset={showTabBar ? tabBarHeight : insets.bottom}
                  onHidden={(adId) => {
                    removeReelAdAnchor(page.anchorReelId);
                    if (adId) setSponsoredAds((items) => items.filter((ad) => ad.id !== adId));
                    setAdSessionVersion((value) => value + 1);
                  }}
                />
              </View>
            );
          }
          const rawItem = page.reel;
          const item = privacyReelId === rawItem.id ? {
            ...rawItem,
            allowComments: reelPrivacy.allowComments,
            allowReuse: reelPrivacy.allowReuse,
            privacyLabels: postPrivacyLabels(reelPrivacy),
          } : rawItem;
          const liked = Boolean(likedIds[item.id] ?? item.likedByMe);
          const canGift = Boolean(me && item.authorId && item.username !== me);
          const saved = Boolean(savedIds.includes(item.id) || item.savedByMe);
          return (
            <View style={{ height: pageHeight, width: frameWidth, alignSelf: 'center', backgroundColor: '#000000' }}>
              <ReelVideo
                reel={item}
                player={getReelPlayer(item.id)}
                active={active && activeReelKey === item.id}
                onBufferingChange={active ? prefetch.setPausedForPlayback : undefined}
                muted={muted}
                ducked={active && giftOpen}
                rate={speed}
                onToggleMute={toggleMuted}
                onLongPress={() => {
                  if (!active) return;
                  lightHaptic();
                  setSheet('options');
                }}
                onDoubleTapLike={() => likeCurrent(item)}
                onStarted={active ? () => setStartedId(item.id) : undefined}
                onProgress={
                  active
                    ? (value) => {
                        setProgress(value);
                        if (value >= 0.9) setCacheReadyId(item.id);
                      }
                    : undefined
                }
                onAutoplayBlocked={autoplayBlocked}
              />

              {active && item.tagPins.length > 0 ? (
                <ReelTagOverlay
                  pins={item.tagPins}
                  elapsed={(progress || 0) * (item.duration || 15)}
                  onPress={(username) => {
                    if (!profileMode) router.push(`/profile/${username}` as never);
                  }}
                />
              ) : null}

              <ReelScrim edge="top" height={insets.top + 110} maxOpacity={0.6} />
              <ReelScrim edge="bottom" height={Math.round(pageHeight * 0.58)} maxOpacity={0.86} />

              <ReelInfo
                reel={item}
                following={isFollowing(item)}
                bottom={controlsBottom}
                onGift={canGift ? () => setGiftOpen(true) : undefined}
                onFollow={() => {
                  if (!isFollowing(item)) sendRankingSignal({ postId: item.id, creatorId: item.authorId, signal: 'follow' });
                  followAuthor(item);
                }}
                onOpenProfile={() => openProfile(item)}
                onComments={() => openComments(item)}
                onAudio={() => openAudio(item)}
                onPeople={() => setSheet('tags')}
                lockLinks={profileMode}
                onLocation={() => {
                  if (profileMode) return;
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
                reposted={(repostOverrides[item.id] ?? { reposted: Boolean(item.repostedByMe) }).reposted}
                reposts={(repostOverrides[item.id] ?? { count: Number(item.reposts ?? 0) }).count}
                onRepost={() => {
                  haptic();
                  const active = (repostOverrides[item.id] ?? { reposted: Boolean(item.repostedByMe) }).reposted;
                  setRepostSheet({ reel: item, mode: active ? 'remove' : 'confirm' });
                }}
                bottom={controlsBottom}
                pageHeight={pageHeight}
                onOptions={() => setSheet('options')}
                allowComments={item.allowComments !== false}
                onLike={() => {
                  haptic();
                  toggleLike(item.id);
                }}
                onComment={() => openComments(item)}
                onShare={share}
                onSave={() => {
                  haptic();
                  toggleSave(item.id);
                }}
                onAudio={() => openAudio(item)}
              />

              <RepostSheet
                visible={repostSheet?.reel.id === item.id}
                mode={repostSheet?.reel.id === item.id ? repostSheet.mode : 'confirm'}
                username={item.username}
                avatar={item.avatar}
                caption={item.caption}
                media={item.poster}
                onClose={() => setRepostSheet(null)}
                onConfirm={() => {
                  const reel = repostSheet?.reel;
                  if (!reel) return;
                  commitRepost(reel, true);
                  setRepostSheet({ reel, mode: 'success' });
                }}
                onRemove={() => {
                  const reel = repostSheet?.reel;
                  if (reel) commitRepost(reel, false);
                  setRepostSheet(null);
                }}
                onViewFeed={() => {
                  setRepostSheet(null);
                  router.push('/' as never);
                }}
              />

              {active && item.video ? (
                <View style={[styles.progress, { bottom: tabBarHeight }]}>
                  <ReelProgress progress={progress} paused={sheet !== null} />
                </View>
              ) : null}
            </View>
          );
        }}
      />

      {/* Top row: the feed name on the left, the camera on the right, as on
          Instagram. A deep link keeps a back arrow; the tab does not need one. */}
      <View style={[styles.topBar, { paddingTop: insets.top + 4 }]} pointerEvents="box-none">
        {profileMode || (!showTabBar && (canGoBack || fromCreate)) ? (
          <Pressable
            onPress={leavePlayer}
            style={styles.topButton}
            accessibilityRole="button"
            accessibilityLabel="Back to profile">
            <Ionicons name="chevron-back" size={28} color="#FFFFFF" />
          </Pressable>
        ) : null}
        {profileMode ? (
          <View style={styles.feedButton}>
            <Text style={styles.topTitle}>@{profileUsername}</Text>
          </View>
        ) : (
          <Pressable
            onPress={() => setFeedMenu(true)}
            style={styles.feedButton}
            accessibilityRole="button"
            accessibilityLabel={`Choose the reels feed. Now: ${mode === 'following' ? 'Following' : 'For you'}`}>
            <Text style={styles.topTitle}>Reels</Text>
            <Ionicons name="chevron-down" size={18} color="#FFFFFF" />
          </Pressable>
        )}
        <View style={styles.topRight}>
          <Pressable
            onPress={() => setSpeedOpen(true)}
            style={styles.speedButton}
            accessibilityRole="button"
            accessibilityLabel={`Playback speed, ${speed}x`}>
            <Text style={styles.speedText}>{speed}x</Text>
          </Pressable>
          {!profileMode ? (
            <Pressable
              onPress={() => go('/create/reel')}
              style={styles.topButton}
              accessibilityRole="button"
              accessibilityLabel="Create a reel">
              <Ionicons name="camera-outline" size={28} color="#FFFFFF" />
            </Pressable>
          ) : (
            <View style={styles.topButton} />
          )}
        </View>
      </View>

      {/* For you / Following. A tap starts again at the first reel. */}
      <Modal
        visible={feedMenu}
        transparent
        animationType="fade"
        onRequestClose={() => setFeedMenu(false)}>
        <Pressable style={styles.menuBackdrop} onPress={() => setFeedMenu(false)} />
        <View style={[styles.menu, { top: insets.top + 52 }]}>
          {(
            [
              { key: 'forYou', label: 'For you' },
              { key: 'following', label: 'Following' },
            ] as const
          ).map((option) => (
            <Pressable
              key={option.key}
              onPress={() => {
                setMode(option.key);
                setFeedMenu(false);
                setScrolling(false);
                clearSettleTimer();
                setPageIndex(0);
                setCurrentIndex(0);
                scrollOffsetRef.current = 0;
                listRef.current?.scrollToOffset({ offset: 0, animated: false });
              }}
              style={styles.menuRow}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === option.key }}>
              <Text style={[styles.menuLabel, mode === option.key && styles.menuLabelOn]}>
                {option.label}
              </Text>
              {mode === option.key ? (
                <Ionicons name="checkmark" size={18} color="#FFFFFF" />
              ) : null}
            </Pressable>
          ))}
        </View>
      </Modal>


      {sheet === 'comments' && commentTarget ? (
        <ReelCommentsSheet
          key={commentTarget.id}
          visible
          reelId={commentTarget.id}
          totalComments={commentTarget.comments}
          author={commentTarget.username}
          lockProfiles={profileMode}
          onClose={() => { setCommentReel(null); setSheet(null); }}
        />
      ) : null}

      {moderationReel ? (
        <ModerationDeleteDialog
          visible
          kind="reel"
          username={moderationReel.username}
          onClose={() => setModerationReel(null)}
          onDelete={async (reason, note) => {
            mergeReels([moderationReel]);
            const deleted = await removeReel(moderationReel.id, reason, note);
            if (!deleted) showDeleteError('reel');
            return deleted;
          }}
        />
      ) : null}
      {currentReel ? (
        <>
          <ReelShareSheet
            visible={sheet === 'share'}
            reel={currentReel}
            onClose={() => setSheet(null)}
          />
          <ReelOptionsSheet
            visible={sheet === 'options'}
            onDismiss={moderationTransition.onDismiss}
            reel={currentReel}
            saved={savedIds.includes(currentReel.id) || currentReel.savedByMe}
            following={isFollowing(currentReel)}
            isOwn={currentReel.username === me}
            canModerate={canModerate}
            onClose={() => setSheet(null)}
            onSave={() => {
              haptic();
              toggleSave(currentReel.id);
              setSheet(null);
            }}
            onNotInterested={() => notInterested(currentReel)}
            onInterested={() => interested(currentReel)}
            onReport={() => report(currentReel)}
            onCopyLink={() => void copyLink(currentReel)}
            onShare={share}
            onDownload={() => void downloadReel(currentReel)}
            onAudio={() => openAudio(currentReel)}
            onEffect={() => openEffect(currentReel)}
            effectId={currentReel.effects[0]}
            onProfile={() => openProfile(currentReel)}
            onEdit={() => {
              setSheet(null);
              onBeforeLeave?.();
              router.push(`/reel/edit-caption?reelId=${encodeURIComponent(currentReel.id)}` as never);
            }}
            onPrivacy={() => {
              setReelPrivacy(normalizePostPrivacy({
                audience: (currentReel.audience === 'FRIENDS' ? 'FRIENDS' : currentReel.audience === 'SUBSCRIBERS' ? 'SUBSCRIBERS' : currentReel.audience === 'ONLY_ME' ? 'ONLY_ME' : 'EVERYONE') as PostAudience,
                allowComments: currentReel.allowComments !== false,
                allowReuse: currentReel.allowReuse === true,
                contentDisclosure: currentReel.contentDisclosure ?? 'none',
                aiGenerated: currentReel.aiGenerated === true,
                subscriberPreviewSeconds: currentReel.subscriberPreviewSeconds ?? 0,
              }));
              setPrivacyReelId(currentReel.id);
              setSheet('privacy');
            }}
            pinned={Boolean(profilePinnedIds?.includes(currentReel.id) || currentReel.pinned)}
            onTogglePin={
              profileMode && currentReel.username === me && onTogglePinProfile
                ? () => {
                    setSheet(null);
                    const desired = !Boolean(profilePinnedIds?.includes(currentReel.id) || currentReel.pinned);
                    void Promise.resolve(onTogglePinProfile(currentReel.id, desired))
                      .then((result) => {
                        if (result && !result.ok) showToast(result.message || 'Could not update pin. Try again.');
                        else showToast(desired ? 'Pinned to profile' : 'Unpinned from profile');
                      })
                      .catch((error) => showToast(error instanceof Error ? error.message : 'Could not update pin. Try again.'));
                  }
                : undefined
            }
            onFollow={() => {
              followAuthor(currentReel);
              setSheet(null);
            }}
            onArchive={() => {
              setSheet(null);
              hideReel(currentReel.id);
              showToast('Reel archived');
            }}
            onDelete={() => void deleteCurrent(currentReel)}
            muted={muted}
            onToggleMute={() => {
              toggleMuted();
              setSheet(null);
            }}
          />
          <ReelTaggedSheet
            visible={sheet === 'tags'}
            people={currentReel.tagPins}
            onClose={() => setSheet(null)}
          />
          {currentReel.username === me ? (
            <PostPrivacySheet
              visible={sheet === 'privacy'}
              settings={reelPrivacy}
              onChange={(patch) => changeReelPrivacy(currentReel.id, patch)}
              onClose={() => setSheet(null)}
            />
          ) : null}
        </>
      ) : null}

      <ReelSheet
        visible={speedOpen}
        onClose={() => setSpeedOpen(false)}
        title="Playback speed"
        subtitle={`Now ${speed}x`}>
        {SPEEDS.map((option) => (
          <ReelSheetRow
            key={option}
            icon={<Ionicons name="speedometer-outline" size={21} color="#FFFFFF" />}
            label={option === 1 ? 'Normal' : `${option}x`}
            value={option === speed ? 'Selected' : undefined}
            onPress={() => {
              setSpeed(option);
              setSpeedOpen(false);
            }}
          />
        ))}
      </ReelSheet>

      <ReelToast />

      {/* Gifts: the sheet covers the bottom half and leaves the reel playing. */}
      {currentReel && giftOpen ? (
        <ReelGiftSheet
          reelId={currentReel.id}
          creator={currentReel.username}
          onClose={() => setGiftOpen(false)}
        />
      ) : null}
    </View>
  );
}

/** Timed Reel tag pins: appear at tag.time and follow track keyframes. */
function ReelTagOverlay({ pins, elapsed, onPress }: {
  pins: Reel['tagPins'];
  elapsed: number;
  onPress: (username: string) => void;
}) {
  const visible = pins
    .map((pin) => {
      const start = pin.time ?? 0;
      const track = [...(pin.track ?? [])]
        .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.x) && Number.isFinite(point.y))
        .sort((a, b) => a.t - b.t);
      const end = track.length > 1 ? Math.max(start, track[track.length - 1].t) + 2 : start + 3;
      if (elapsed < start || elapsed > end) return null;
      let x = pin.x;
      let y = pin.y;
      if (track.length === 1) {
        x = track[0].x;
        y = track[0].y;
      } else if (track.length > 1) {
        if (elapsed <= track[0].t) {
          x = track[0].x;
          y = track[0].y;
        } else if (elapsed >= track[track.length - 1].t) {
          x = track[track.length - 1].x;
          y = track[track.length - 1].y;
        } else {
          const nextIndex = track.findIndex((point) => point.t >= elapsed);
          const from = track[nextIndex - 1];
          const to = track[nextIndex];
          const span = Math.max(0.001, to.t - from.t);
          const ratio = (elapsed - from.t) / span;
          x = from.x + (to.x - from.x) * ratio;
          y = from.y + (to.y - from.y) * ratio;
        }
      }
      return { pin, x, y };
    })
    .filter((item): item is { pin: Reel['tagPins'][number]; x: number; y: number } => Boolean(item));
  if (!visible.length) return null;
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {visible.map(({ pin, x, y }) => (
        <Pressable
          key={pin.username}
          onPress={() => onPress(pin.username)}
          style={[styles.tagPin, { left: `${Math.max(4, Math.min(86, x * 100))}%`, top: `${Math.max(8, Math.min(82, y * 100))}%` }]}
          accessibilityRole="button"
          accessibilityLabel={`Open ${pin.username} profile`}>
          <Text style={styles.tagPinText}>@{pin.username}</Text>
        </Pressable>
      ))}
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
  tagPin: {
    position: 'absolute',
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  tagPinText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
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
  feedButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: 8,
  },
  topTitle: { color: '#FFFFFF', fontSize: 19, fontWeight: '700' },
  topRight: { flexDirection: 'row', alignItems: 'center' },
  speedButton: {
    minHeight: 32,
    minWidth: 44,
    paddingHorizontal: 8,
    marginRight: 2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  menuBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  menu: {
    position: 'absolute',
    left: 12,
    minWidth: 190,
    backgroundColor: '#1C1C1E',
    borderRadius: 12,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#333333',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  menuLabel: { color: '#D3D3D3', fontSize: 15, fontWeight: '600' },
  menuLabelOn: { color: '#FFFFFF', fontWeight: '700' },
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
