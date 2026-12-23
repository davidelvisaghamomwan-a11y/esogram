import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Image,
  LayoutAnimation,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  Share,
  Linking,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useFonts } from 'expo-font';
import { fonts2026, fonts2026Assets } from '@/src/theme/fonts2026';
import { useFocusEffect, useRouter } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { followersOf, profileStoreReady, useProfileStore } from '@/store/profileStore';
import { useVerifiedStore } from '@/store/verifiedStore';
import { useStoryStore } from '@/store/storyStore';
import { isStoryLive, liveStories } from '@/lib/storyNavigation';
import { canSeeCloseFriendsContent } from '@/store/closeFriendsStore';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { useSuspendedStore } from '@/store/suspendedStore';
import { useTabStore } from '@/store/tabStore';
import { useFeedViewStore } from '@/store/feedViewStore';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { TOUCH_TARGET, useLayout, WEB_ASIDE_BREAKPOINT, WEB_ASIDE_WIDTH, WEB_COMPACT_NAV_WIDTH, WEB_FEED_WIDTH, WEB_NAV_BREAKPOINT, WEB_NAV_WIDTH, WEB_WIDE_NAV_BREAKPOINT } from '@/lib/layout';
import { Icon } from '@/components/Icon';
import { Ionicons } from '@expo/vector-icons';
import { PostCard } from '@/components/PostCard';
import { RestrictedBanner } from '@/components/suspended/RestrictedBanner';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { openCreateCamera } from '@/src/navigation/createFlow';
import { PostSkeleton } from '@/components/posts/PostSkeleton';
import { useVideoVisibility } from '@/lib/hooks/useVideoVisibility';
import { notifyScroll } from '@/lib/hooks/useOnScreen';
import { StoryTray } from '@/components/StoryTray';
import { AiCharacterPostCard } from '@/components/feed/AiCharacterPostCard';
import { aiCharacters as aiCharactersApi } from '@/lib/aiCharactersApi';
import { NativeAdCard } from '@/components/ads/NativeAdCard';
import { AdBanner } from '@/components/ads/AdBanner';
import { FeedToast } from '@/components/feed/FeedToast';
import { ProfileUpgradeCard } from '@/components/feed/ProfileUpgradeCard';
import { UPGRADE_CARD_INDEX, canShowUpgradeCard, dismissUpgradeCard, readUpgradeCardDismissedAt } from '@/lib/upgradeCard';
import { PLACEMENTS } from '@/config/ads';
import { SuggestedSection } from '@/components/suggested/SuggestedSection';
import { SuggestedReels } from '@/components/feed/SuggestedReels';
import { shouldPreserveHomeFeed } from '@/lib/suggestedReels';
import { useReelsStore } from '@/store/reelsStore';
import { WebHomeAside } from '@/components/feed/WebHomeAside';
import { useSuggestedStore } from '@/store/suggestedStore';
import {
  fetchSessionUser,
  fetchLiveSessions,
  submitPlatformReport,
  fetchDeliveredAds,
  recordAdEvent,
} from '@/lib/api';
import { createFeedSessionSeed, isFeedApiConfigured, loadFollowingFeedPage, loadHomeFeed, setPostLiked, setPostSaved } from '@/lib/feed';
import { readLocalSeenFeedIds, recordFeedImpressions } from '@/lib/feedSeen';
import { readCachedAi, readCachedHome, syncHomeCache, writeCachedAi, writeCachedHome } from '@/lib/feedCache';
import { takeAndroidHomePage, takeAndroidHomeProfile } from '@/lib/androidHomeLaunch';
import { cacheMediaSource, freshSection, readBackgroundContent } from '@/lib/backgroundContentCache';
import { readAndroidHomePreview, registerAndroidHomeRefresh } from '@/lib/androidHomeBackground';
import { mergeHomeCharacterPosts } from '@/lib/homeCharacterFeed';
import { nextFeedImageUris, nextFeedVideoToPrepare } from '@/lib/media/feedPlayback';
import { archivePostEverywhere, deletePostOptimistically } from '@/lib/postRemoval';
import { shouldRefreshHomeAfterBackground } from '@/lib/homeRefreshPolicy';
import { RESUME_DEFER_MS } from '@/lib/resumeOptimizer';
import { useFeedStore } from '@/store/feedStore';
import { useStaffStore } from '@/store/staffStore';
import { useFeedVideoStore } from '@/store/feedVideoStore';
import { useDmStore } from '@/store/dmStore';
import { useNotificationStore, useUnreadNotifications } from '@/store/notificationStore';
import { registerForPushToken } from '@/lib/notificationApi';
import { Image as ExpoImage } from 'expo-image';

// Same page size as the Android feed: 10 posts, then more on scroll.
const PAGE_SIZE = 10;
// Fetch additional character pages as the rest of the feed grows.
const AI_POST_EVERY = 3;
const AI_POST_FIRST = 6;
const hasAiContent = (post) => Boolean(post.media_url) || Boolean(post.media_urls?.length) || Boolean(post.body?.trim());

const Home = () => {
  const [fontsLoaded] = useFonts(fonts2026Assets);
  const { t } = useLanguage();
  const theme = useTheme();
  const { gutter, contentMax, safeBottom, width } = useLayout();
  const desktopWeb = Platform.OS === 'web' && width >= WEB_NAV_BREAKPOINT;
  const showWebAside = desktopWeb && width >= WEB_ASIDE_BREAKPOINT;
  const feedContentMax = desktopWeb ? Math.min(contentMax, WEB_FEED_WIDTH) : contentMax;
  const desktopNavWidth = width >= WEB_WIDE_NAV_BREAKPOINT ? WEB_NAV_WIDTH : WEB_COMPACT_NAV_WIDTH;
  const desktopMenuLeft = desktopNavWidth + Math.max(0, (width - desktopNavWidth - (showWebAside ? WEB_ASIDE_WIDTH : 0) - feedContentMax) / 2) + gutter;
  const router = useRouter();

  const [posts, setPosts] = useState([]);
  const [startupPreview, setStartupPreview] = useState(null);
  const [stories, setStories] = useState([]);
  // A post deleted on another screen (its own page, the profile grid) adds its
  // id to this list, and the feed drops it without a reload.
  const hiddenPostIds = useFeedStore((state) => state.hiddenIds);
  const pendingDeleteIds = useFeedStore((state) => state.pendingDeleteIds);
  const captionEdits = useFeedStore((state) => state.captions);
  const staffAccess = useStaffStore((state) => state.hasAccess);
  const checkStaff = useStaffStore((state) => state.check);
  useEffect(() => {
    void checkStaff();
  }, [checkStaff]);
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const suggestionOwnerId = users[me]?.id;
  // Subscription state for the in-feed Profile Upgrade card. The card is only
  // eligible for signed-in users who are not subscribed or verified.
  const verifiedReady = useVerifiedStore((state) => state.statusReady);
  const verifiedActive = useVerifiedStore((state) => state.isVerified);
  const hasActiveSubscription = useVerifiedStore((state) => Boolean(state.subscription));
  const [upgradeDismissedAt, setUpgradeDismissedAt] = useState(undefined);
  const upgradeCardUnlockedRef = useRef(false);
  const [upgradeCardUnlocked, setUpgradeCardUnlocked] = useState(false);
  useEffect(() => {
    void useVerifiedStore.getState().hydrate();
  }, []);
  useEffect(() => {
    let active = true;
    readUpgradeCardDismissedAt()
      .then((value) => { if (active) setUpgradeDismissedAt(value); })
      .catch(() => { if (active) setUpgradeDismissedAt(null); });
    return () => { active = false; };
  }, [me]);
  const unlockUpgradeCard = useCallback(() => {
    if (upgradeCardUnlockedRef.current) return;
    upgradeCardUnlockedRef.current = true;
    setUpgradeCardUnlocked(true);
  }, []);
  const handleDismissUpgradeCard = useCallback(() => {
    const now = Date.now();
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setUpgradeDismissedAt(now);
    void dismissUpgradeCard(now).catch(() => {});
  }, []);
  const handleUpgradeProfile = useCallback(() => {
    router.push({ pathname: '/settings/verified/subscribe', params: { source: 'home_feed_card' } });
  }, [router]);
  useEffect(() => {
    let active = true;
    if (me && suggestionOwnerId) {
      void useSuggestedStore.getState().hydrate().then(() => {
        const profile = useProfileStore.getState();
        if (active && profile.me === me && profile.users[me]?.id === suggestionOwnerId) {
          void useSuggestedStore.getState().refreshSuggested(true);
        }
      });
    }
    return () => { active = false; };
  }, [me, suggestionOwnerId]);
  // Blocked accounts never appear in the feed. The list is live, so a block
  // from a profile removes that author's posts at once, without a reload.
  const blockedUsers = useProfileStore((state) => state.blocked);
  const setAuthenticatedProfile = useProfileStore((state) => state.setAuthenticatedProfile);
  const resetProfile = useProfileStore((state) => state.reset);
  // Muted posts leave the feed; muted stories leave the ring. The switches are
  // independent, so a person can be muted for stories only.
  const mutedAccounts = useBlockMuteStore((state) => state.muted);
  const mutedPosts = useMemo(
    () => new Set(mutedAccounts.filter((row) => row.mutePosts).map((row) => row.username)),
    [mutedAccounts]
  );
  const mutedStories = useMemo(
    () => new Set(mutedAccounts.filter((row) => row.muteStory).map((row) => row.username)),
    [mutedAccounts]
  );
  // The header chevron opens the feed menu: Following or Favorites, plus For you when another view is active.
  // Unread messages badge on the DM button, like the one on the inbox rows.
  const threads = useDmStore((state) => state.threads);
  const unreadMessages = useMemo(
    () =>
      threads
        .filter((thread) => !thread.archived && !thread.request)
        .reduce((sum, thread) => sum + (thread.unread || 0), 0),
    [threads]
  );
  // Unread activity badge on the notification heart and the Home alert bar.
  const unreadNotifications = useUnreadNotifications();
  // Load Activity once on Home and refresh it on focus, so the bar is current.
  useEffect(() => {
    const store = useNotificationStore.getState();
    if (store.status === 'idle') void store.hydrate();
  }, []);
  useFocusEffect(
    useCallback(() => {
      const store = useNotificationStore.getState();
      if (store.status === 'ready' && !store.refreshing) void store.refresh();
    }, [])
  );
  const feedView = useFeedViewStore((state) => state.view);
  const favoriteAccounts = useFeedViewStore((state) => state.favorites);
  const setFeedView = useFeedViewStore((state) => state.setView);
  const hydrateFeedView = useFeedViewStore((state) => state.hydrate);
  const feedViewReady = useFeedViewStore((state) => Platform.OS !== 'android' || state.ready);
  const [feedMenuOpen, setFeedMenuOpen] = useState(false);
  useEffect(() => {
    void hydrateFeedView();
  }, [hydrateFeedView]);
  // A deactivated/deleted account on this device stays out of the feed too.
  const goneAccounts = useAccountDeleteStore((state) => state.gone);
  const publicStatuses = useSuspendedStore((state) => state.publicStatuses);
  const following = useProfileStore((state) => state.following);
  const followingSet = useMemo(() => new Set(following?.[me] ?? []), [following, me]);
  // The story store is local-first: merge it into the tray so a just-posted
  // story and the seeded Close Friends stories keep their green ring.
  const storyBuckets = useStoryStore((state) => state.stories);
  const deletedStoryIds = useStoryStore((state) => state.deletedIds);
  const pendingStoryIds = useStoryStore((state) => state.pendingDeleteIds);
  const seenStories = useStoryStore((state) => state.seen);
  const seenOrder = useStoryStore((state) => state.seenOrder ?? {});
  const [liveSessions, setLiveSessions] = useState([]);
  const [sponsoredAds, setSponsoredAds] = useState([]);
  // Fictional AI character posts: their photos show on Home under the stories.
  // `aiPosts` holds every AI post fetched so far, not only the ones on screen.
  const [aiCharacterList, setAiCharacterList] = useState([]);
  const [aiPosts, setAiPosts] = useState([]);
  // The Worker pages 30 AI posts at a time; this is the cursor for the next page.
  const aiCursor = useRef(null);
  const aiLoading = useRef(false);
  // Bumped when the first AI page reloads, so an older page in flight cannot
  // put the old AI posts back.
  const aiGeneration = useRef(0);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  // Set when GET /api/home fails, so the empty view can name the reason.
  const [feedError, setFeedError] = useState(null);

  // Home only renders when someone is signed in, so the token reaches the
  // account that should receive the pushes. A repeat call replaces the row.
  useEffect(() => {
    void registerForPushToken().catch(() => {});
  }, []);

  // The Studio publishes AI character posts. Their photos are part of the feed,
  // not hidden in the Studio. The first AI
  // page also loads on pull-to-refresh, so a new Studio post shows at once and
  // paging starts again from the newest post. A failed request leaves the AI
  // posts already on screen.
  const loadAiFirstPage = useCallback(async () => {
    aiGeneration.current += 1;
    const generation = aiGeneration.current;
    let networkDone = false;
    // Show the saved character posts at once, then replace them with fresh ones.
    if (me) {
      void readCachedAi(me).then((cached) => {
        if (!cached || networkDone || generation !== aiGeneration.current) return;
        setAiCharacterList((current) => current.length ? current : cached.characters);
        setAiPosts((current) => current.length ? current : cached.posts);
        if (cached.next) aiCursor.current = cached.next;
      }).catch(() => {});
    }
    try {
      const [directory, page] = await Promise.all([aiCharactersApi.list(), aiCharactersApi.posts()]);
      networkDone = true;
      // A newer reload won the race; drop this older answer.
      if (generation !== aiGeneration.current) return;
      const characters = Array.isArray(directory.characters) ? directory.characters : [];
      const characterPosts = (Array.isArray(page.posts) ? page.posts : []).filter(hasAiContent);
      setAiCharacterList(characters);
      setAiPosts(characterPosts);
      aiCursor.current = page.next ?? null;
      if (me) writeCachedAi(me, { characters, posts: characterPosts, next: page.next ?? null });
    } catch {
      networkDone = true;
      // Keep what Home already shows.
    }
  }, [me]);
  useFocusEffect(useCallback(() => {
    // Back from a suggested reel keeps the loaded feed, so AI posts stay put too.
    if (shouldPreserveHomeFeed()) return undefined;
    void loadAiFirstPage();
    return () => { aiGeneration.current += 1; };
  }, [loadAiFirstPage]));
  const [refreshing, setRefreshing] = useState(false);
  // Bumped when the suggested reels should take a fresh order.
  const [suggestedRefresh, setSuggestedRefresh] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [note, setNote] = useState('');
  const localStories = useMemo(() => {
    const latestByUser = new Map();
    for (const [username, list] of Object.entries(storyBuckets ?? {})) {
      // The tray is only your story and people you follow.
      if (username !== me && !followingSet.has(username)) continue;
      const visible = liveStories(list).filter(
        (story) => story.audience !== 'close_friends' || story.visibilityVerified || canSeeCloseFriendsContent(username, me)
      );
      const latest = visible[visible.length - 1];
      if (!latest) continue;
      latestByUser.set(username, {
        id: latest.id,
        author: {
          id: username,
          username,
          avatar: users[username]?.avatar ?? latest.image ?? '',
        },
        image: latest.image,
        createdAt: latest.createdAt,
        expiresAt: new Date(new Date(latest.createdAt).getTime() + 86_400_000).toISOString(),
        seen: visible.every((story) => Boolean(seenStories[story.id] || (story.remoteId && seenStories[story.remoteId]))),
        isMine: username === me,
        audience: latest.audience,
        visibilityVerified: latest.visibilityVerified,
      });
    }
    return [...latestByUser.values()];
  }, [followingSet, me, seenStories, storyBuckets, users]);

  const trayStories = useMemo(() => {
    const byUser = new Map(localStories.map((story) => [story.author.username, story]));
    const now = Date.now();
    for (const story of stories) {
      const username = story.author.username;
      if (username !== me && !followingSet.has(username)) continue;
      if (deletedStoryIds.includes(story.id) || pendingStoryIds.includes(story.id) || byUser.has(username)) continue;
      if (!isStoryLive(story, now)) continue;
      // Seen state is local-first, so the ring changes without a new fetch.
      byUser.set(username, { ...story, seen: Boolean(story.seen || seenStories[story.id]) });
    }
    return [...byUser.values()];
  }, [followingSet, localStories, me, seenStories, stories, deletedStoryIds, pendingStoryIds]);

  const [myId, setMyId] = useState(null);
  const noteTimer = useRef(null);
  const recordedAdImpressions = useRef(new Set());
  // The tab bar bumps this counter when Home is tapped while it is already on
  // screen: Instagram scrolls the feed to the top instead of reloading it.
  const listRef = useRef(null);
  // Last feed offset, so Back from a suggested reel lands on the same spot.
  // A cold start always begins at the top of the feed.
  const homeScrollOffset = useRef(0);
  const seenHashtagPosts = useRef(null);
  const feedGeneration = useRef(0);
  const feedOwner = useRef({ username: me, id: suggestionOwnerId });
  const [newHashtagPosts, setNewHashtagPosts] = useState(0);
  const queuedHome = useRef(null);
  const [newHomeCount, setNewHomeCount] = useState(0);
  // Cold start refreshes to the latest page at the top. A background pause of
  // 60+ seconds refreshes the same way; a shorter pause keeps the scroll.
  const coldStartRefresh = useRef(true);
  const resumeRefreshDue = useRef(false);
  const backgroundedAt = useRef(null);
  const resumeRefreshTimer = useRef(null);
  const homeFocused = useRef(false);
  const feedViewReadyRef = useRef(feedViewReady);
  feedViewReadyRef.current = feedViewReady;
  const refreshHomeOnResume = useRef(() => {});

  useEffect(() => { seenHashtagPosts.current = null; setNewHashtagPosts(0); }, [me]);
  // Local seen cache: keeps seen videos out of the unseen tiers on re-entry.
  useEffect(() => {
    let alive = true;
    if (!me) {
      setSeenFeedIds([]);
      return () => { alive = false; };
    }
    void readLocalSeenFeedIds(me).then((ids) => {
      if (!alive || !ids.length) return;
      setSeenFeedIds((previous) => Array.from(new Set([...ids, ...previous])));
    }).catch(() => {});
    return () => { alive = false; };
  }, [me]);
  useEffect(() => {
    if (feedOwner.current.username === me && feedOwner.current.id === suggestionOwnerId) return;
    feedOwner.current = { username: me, id: suggestionOwnerId };
    followingSeedRef.current = createFeedSessionSeed();
    setSeenFeedIds([]);
    setPosts([]);
    setStartupPreview(null);
    queuedHome.current = null;
    setNewHomeCount(0);
    setStories([]);
    setLiveSessions([]);
    setSponsoredAds([]);
    setCursor(null);
    setFeedError(null);
    setLoading(true);
  }, [me, suggestionOwnerId]);
  const homeTick = useTabStore((state) => state.scrollTicks.home);
  const { visibleId, onViewableItemsChanged, viewabilityConfig } = useVideoVisibility();
  const currentViewportPost = useRef(null);
  currentViewportPost.current = visibleId;
  const postsOnScreen = useRef(posts);
  postsOnScreen.current = posts;
  // Following feed seed: new on cold start and on explicit refresh.
  const followingSeedRef = useRef(createFeedSessionSeed());
  const [seenFeedIds, setSeenFeedIds] = useState([]);
  const seenFeedIdsRef = useRef(seenFeedIds);
  seenFeedIdsRef.current = seenFeedIds;
  const [startedVideoId, setStartedVideoId] = useState(null);
  const videoDataSaver = useFeedVideoStore((state) => state.dataSaver);
  const videoAutoplay = useFeedVideoStore((state) => state.autoplay);
  const videoPrefsReady = useFeedVideoStore((state) => state.preferencesHydrated);
  useEffect(() => {
    if (!visibleId) setStartedVideoId(null);
  }, [visibleId]);

  const recordSeenIds = useCallback((ids) => {
    if (!me || !Array.isArray(ids) || !ids.length) return;
    recordFeedImpressions(me, ids);
    setSeenFeedIds((previous) => {
      const set = new Set(previous);
      let changed = false;
      for (const id of ids) {
        if (!set.has(id)) {
          set.add(id);
          changed = true;
        }
      }
      return changed ? Array.from(set) : previous;
    });
  }, [me]);


  const showNote = useCallback((message) => {
    setNote(message);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote(''), 2600);
  }, []);

  useEffect(() => {
    if (homeTick > 0) listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, [homeTick]);

  useEffect(() => () => {
    if (noteTimer.current) clearTimeout(noteTimer.current);
  }, []);

  const labels = {
    likes: t.home.likes,
    viewAll: t.home.viewAll,
    comments: t.home.comments,
    today: t.home.today,
    daysAgo: t.home.daysAgo,
    minutesAgo: t.home.minutesAgo,
    hoursAgo: t.home.hoursAgo,
    addComment: t.home.addComment,
    more: t.home.more,
    likedBy: t.home.likedBy,
    and: t.home.and,
    others: t.home.others,
    sponsored: t.home.sponsored,
    savePost: t.home.savePost,
    unsavePost: t.home.unsavePost,
    sharePost: t.home.sharePost,
    report: t.home.report,
    deletePost: t.home.deletePost,
    cancel: t.home.cancel,
    reported: t.home.reported,
    play: t.home.play,
    pause: t.home.pause,
    mute: t.home.mute,
    unmute: t.home.unmute,
  };

  useEffect(() => {
    queuedHome.current = null;
    setNewHomeCount(0);
  }, [feedView]);

  const scrollHomeToTop = useCallback(() => {
    queuedHome.current = null;
    setNewHomeCount(0);
    homeScrollOffset.current = 0;
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);

  const applyFeedOffset = useCallback((offset) => {
    if (!Number.isFinite(offset) || offset <= 0) return;
    homeScrollOffset.current = offset;
    requestAnimationFrame(() => {
      listRef.current?.scrollToOffset({ offset, animated: false });
    });
  }, []);

  const loadFirstPage = useCallback(async (options) => {
    const forceLatest = options?.forceLatest === true;
    const generation = ++feedGeneration.current;
    let networkDone = false;
    const isCurrent = () => {
      const profile = useProfileStore.getState();
      return generation === feedGeneration.current && profile.me === me && profile.users[me]?.id === suggestionOwnerId;
    };
    // Show the saved page at once, then replace it with fresh posts.
    if (isFeedApiConfigured && me) {
      void (async () => {
        const background = feedView === 'forYou' ? await readBackgroundContent() : null;
        const page = freshSection(background?.home);
        if (background && page) {
          const uploads = page.posts.map((post) => ({
            ...post,
            author: { ...post.author, avatar: cacheMediaSource(background, post.author.avatar) },
            media: post.media.map((item) => item.type === 'image'
              ? { ...item, url: cacheMediaSource(background, item.url) }
              : { ...item, thumbnail: cacheMediaSource(background, item.thumbnail) }),
          }));
          return { ...page, posts: uploads, stories: page.stories.filter((story) => Date.parse(story.expiresAt) > Date.now()) };
        }
        return readCachedHome(me, feedView);
      })().then((cached) => {
        if (!cached || networkDone || !isCurrent()) return;
        setPosts((current) => current.length ? current : cached.posts.filter((post) => !hiddenPostIds.includes(post.id)));
        setStories((current) => current.length ? current : cached.stories);
        if (cached.cursor) setCursor(cached.cursor);
        setLoading(false);
      }).catch(() => {});
    }
    try {
      const following = feedView === 'following';
      const pageRequest = following
        ? loadFollowingFeedPage({
            cursor: null,
            limit: PAGE_SIZE,
            sessionSeed: followingSeedRef.current,
            excludeIds: seenFeedIdsRef.current,
          })
        : (takeAndroidHomePage(feedView, PAGE_SIZE) ?? loadHomeFeed(null, PAGE_SIZE, feedView));
      const storySync = useStoryStore.getState().syncFromServer().catch(() => {});
      void fetchLiveSessions().catch(() => []).then((liveNow) => {
        if (isCurrent()) setLiveSessions(liveNow);
      });
      void fetchDeliveredAds('FEED').catch(() => ({ ads: [] })).then((adResult) => {
        if (isCurrent()) setSponsoredAds(Array.isArray(adResult?.ads) ? adResult.ads : []);
      });
      const page = await pageRequest;
      networkDone = !page.error;
      if (!isCurrent()) return;
      const safePosts = Array.isArray(page?.posts) ? page.posts.filter((post) => post && typeof post.id === 'string' && post.author && typeof post.author.username === 'string' && Array.isArray(post.media)) : [];
      const hashtagIds = safePosts.filter((post) => post.source === 'followedHashtag').map((post) => post.id);
      if (feedView === 'forYou' && !page.error && seenHashtagPosts.current) setNewHashtagPosts(hashtagIds.filter((id) => !seenHashtagPosts.current.has(id)).length);
      if (feedView === 'forYou' && !page.error) seenHashtagPosts.current = new Set(hashtagIds);
      const safeStories = Array.isArray(page?.stories) ? page.stories.filter((story) => story && typeof story.id === 'string' && story.author && typeof story.author.username === 'string') : [];
      const filtered = safePosts.filter((post) => !hiddenPostIds.includes(post.id));
      if (!page.error) {
        const previous = postsOnScreen.current;
        const visibleIndex = previous.findIndex((post) => post.id === currentViewportPost.current);
        const previousIds = new Set(previous.map((post) => post.id));
        const anchor = filtered.findIndex((post) => post.id === currentViewportPost.current);
        const incoming = anchor > 0 ? filtered.slice(0, anchor).filter((post) => !previousIds.has(post.id)).length : 0;
        if (!forceLatest && Platform.OS !== 'web' && visibleIndex > 0 && incoming > 0) {
          queuedHome.current = filtered;
          setNewHomeCount(incoming);
        } else {
          queuedHome.current = null;
          setNewHomeCount(0);
          setPosts(filtered);
          if (forceLatest) scrollHomeToTop();
        }
      } else {
        setPosts((current) => current.length ? current : filtered);
      }
      // A failed request shows its reason, not a bare "No posts yet".
      setFeedError(page.error ?? null);
      // Keep the story tray in sync before adding the feed's story rows, but
      // do not hold the posts while that separate request is pending.
      void storySync.then(() => {
        if (isCurrent() && feedView !== 'following') setStories(safeStories);
      });
      setCursor(page.cursor);
      if (me && page.source === 'd1' && !page.error) {
        writeCachedHome(me, feedView, { posts: safePosts, stories: safeStories, cursor: page.cursor });
      }
    } catch {
      networkDone = true;
      if (isCurrent()) showNote('Could not refresh the feed. Pull down to try again.');
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [feedView, hiddenPostIds, me, suggestionOwnerId, scrollHomeToTop, showNote]);

  // Refresh Home sections in place after a long background pause. The loaded
  // feed and scroll position stay visible while fresh data arrives.
  const refreshHomeSections = useCallback((includeAi, forceLatest = false) => {
    if (forceLatest) scrollHomeToTop();
    setSuggestedRefresh((value) => value + 1);
    void loadFirstPage(forceLatest ? { forceLatest: true } : undefined);
    if (includeAi) void loadAiFirstPage();
    void useSuggestedStore.getState().refreshSuggested(true).catch(() => {});
    void useReelsStore.getState().refresh().catch(() => {});
  }, [loadAiFirstPage, loadFirstPage, scrollHomeToTop]);
  // Resume refreshes only the feed page; AI, suggested and reels refresh wait
  // for their own screens so the return from background stays light.
  refreshHomeOnResume.current = () => refreshHomeSections(false);

  // Tabs keep Home mounted while users open the post composer. Refresh
  // whenever Home regains focus so newly published D1 posts appear immediately.
  // A cold start forces the latest page at the top. A resume after 60+ seconds
  // in the background does the same; under 60 seconds does nothing, so the
  // loaded posts and scroll position stay as they were.
  useFocusEffect(
    useCallback(() => {
      homeFocused.current = true;
      if (!feedViewReady) {
        return () => { homeFocused.current = false; };
      }
      if (shouldPreserveHomeFeed()) {
        // Back from a suggested reel: keep the loaded posts and the scroll
        // position. Only the suggested reels get a new order.
        setSuggestedRefresh((value) => value + 1);
        const offset = homeScrollOffset.current;
        if (offset > 0) {
          requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset, animated: false }));
        }
      } else if (resumeRefreshDue.current) {
        resumeRefreshDue.current = false;
        coldStartRefresh.current = false;
        refreshHomeSections(false);
      } else {
        const coldStart = coldStartRefresh.current;
        coldStartRefresh.current = false;
        void loadFirstPage(coldStart ? { forceLatest: true } : undefined);
      }
      return () => {
        homeFocused.current = false;
        feedGeneration.current += 1;
      };
    }, [feedViewReady, loadFirstPage, refreshHomeSections])
  );

  // Track background time while Home is mounted. Only a pause of 60 seconds
  // or more refreshes Home; a shorter pause keeps the current feed and scroll.
  useEffect(() => {
    let previous = AppState.currentState ?? 'active';
    let lastSwitchAt = 0;
    const subscription = AppState.addEventListener('change', (state) => {
      const now = Date.now();
      // Android can send the same state twice on one resume; handle it once.
      if (state === previous && now - lastSwitchAt < 400) return;
      lastSwitchAt = now;
      if (state === 'background' && previous !== 'background') {
        backgroundedAt.current = now;
        if (resumeRefreshTimer.current) { clearTimeout(resumeRefreshTimer.current); resumeRefreshTimer.current = null; }
      } else if (state === 'active' && previous !== 'active') {
        const since = backgroundedAt.current;
        backgroundedAt.current = null;
        if (shouldRefreshHomeAfterBackground(since, now)) {
          if (homeFocused.current && feedViewReadyRef.current) {
            // Paint the existing feed and scroll position first; refresh after.
            if (resumeRefreshTimer.current) clearTimeout(resumeRefreshTimer.current);
            resumeRefreshTimer.current = setTimeout(() => {
              resumeRefreshTimer.current = null;
              if (AppState.currentState === 'active') refreshHomeOnResume.current();
            }, RESUME_DEFER_MS);
          } else resumeRefreshDue.current = true;
        }
      }
      previous = state;
    });
    return () => {
      subscription.remove();
      if (resumeRefreshTimer.current) { clearTimeout(resumeRefreshTimer.current); resumeRefreshTimer.current = null; }
    };
  }, []);

  // Android uses the scheduled refresh and its Data and storage toggle.
  // Preserve the existing cache refresh on other platforms.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background' && me) void syncHomeCache(me, feedView).catch(() => {});
    });
    return () => subscription.remove();
  }, [me, feedView]);

  useEffect(() => {
    const ad=sponsoredAds[0];
    if (!ad || posts.length < 3 || recordedAdImpressions.current.has(ad.id)) return;
    recordedAdImpressions.current.add(ad.id);
    void recordAdEvent(ad.id,'impression','FEED').catch(()=>{});
  }, [sponsoredAds,posts.length]);

  // The viewer id decides which posts show Delete; suggestions are real
  // accounts from the Worker, never a hard-coded list.
  useEffect(() => {
    let alive = true;
    profileStoreReady
      .then(() => {
        if (!alive) return null;
        const state = useProfileStore.getState();
        const before = state.users[state.me];
        return (takeAndroidHomeProfile() ?? fetchSessionUser()).then((user) => ({ user, before, username: state.me }));
      })
      .then((result) => {
        if (!alive || !result) return;
        const { user, before, username } = result;
        const current = useProfileStore.getState();
        const currentUser = current.users[current.me];
        // A later account switch or edit must win over this older request.
        if (current.me !== username && (!user || currentUser?.id !== user.id)) return;
        setMyId(user?.id ?? null);
        if (user) {
          setAuthenticatedProfile({
            id: user.id,
            username: user.username,
            displayName: user.displayName,
            avatar: typeof user.avatar === 'string' ? user.avatar : '',
            bio: before?.id === user.id && currentUser?.id === user.id && before.bio !== currentUser.bio
              ? currentUser.bio : user.bio,
            website: user.website,
            gender: user.gender ?? null,
            pronouns: user.pronouns ?? null,
            // Staff accounts arrive verified, so their tick shows at once.
            isVerified: Boolean(user.isVerified),
          });
          if ((Platform.OS === 'android' || Platform.OS === 'ios') && !user.usernameNeedsChange) {
            void registerAndroidHomeRefresh().catch(() => {});
            void readAndroidHomePreview().then((photos) => {
              const profile = useProfileStore.getState();
              if (alive && profile.users[profile.me]?.id === user.id) {
                setStartupPreview({ owner: user.id, photos });
              }
            }).catch(() => {});
          }
          // An account made before the username rule changed must choose a new
          // handle before it can use the app. Staff never get this flag.
          if (user.usernameNeedsChange) router.replace('/username/fix');
          // Ask the Worker too: a moderator or the administrator is verified by
          // role, and this keeps the tick after a stored state says otherwise.
          if (user.isVerified) useVerifiedStore.getState().refreshStatus().catch(() => {});
        } else {
          resetProfile();
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [resetProfile, setAuthenticatedProfile]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    followingSeedRef.current = createFeedSessionSeed();
    setSuggestedRefresh((value) => value + 1);
    try {
      await Promise.all([
        loadFirstPage(),
        // The AI posts reload too, so a new Studio post joins the mix at once.
        loadAiFirstPage(),
        useSuggestedStore.getState().refreshSuggested(true),
        useReelsStore.getState().refresh(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [loadAiFirstPage, loadFirstPage]);

  const handleLoadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = feedView === 'following'
        ? await loadFollowingFeedPage({
            cursor,
            limit: PAGE_SIZE,
            sessionSeed: followingSeedRef.current,
            excludeIds: Array.from(new Set([
              ...seenFeedIdsRef.current,
              ...postsOnScreen.current.map((post) => post.id),
            ])),
          })
        : await loadHomeFeed(cursor, PAGE_SIZE, feedView);
      setPosts((current) => {
        const existing = new Set(current.map((post) => post.id));
        const incoming = page.posts.filter(
          (post) => !existing.has(post.id) && !hiddenPostIds.includes(post.id)
        );
        return [...current, ...incoming];
      });
      setCursor(page.cursor);
    } catch {
      showNote('Could not load more posts. Scroll again to retry.');
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, feedView, hiddenPostIds, loadingMore, showNote]);

  const handleToggleLike = useCallback(async (post) => {
    if (!guardRestrictedAction('like')) return;
    const liked = !post.likedByMe;
    setPosts((current) =>
      current.map((item) =>
        item.id === post.id
          ? { ...item, likedByMe: liked, likes: Math.max(0, item.likes + (liked ? 1 : -1)) }
          : item
      )
    );
    try {
      await setPostLiked(post.id, liked);
    } catch {
      setPosts((current) =>
        current.map((item) =>
          item.id === post.id
            ? { ...item, likedByMe: post.likedByMe, likes: post.likes }
            : item
        )
      );
    }
  }, []);

  const handleToggleSave = useCallback(async (post) => {
    const saved = !post.savedByMe;
    setPosts((current) =>
      current.map((item) => (item.id === post.id ? { ...item, savedByMe: saved } : item))
    );
    try {
      await setPostSaved(post.id, saved);
    } catch {
      setPosts((current) =>
        current.map((item) =>
          item.id === post.id ? { ...item, savedByMe: post.savedByMe } : item
        )
      );
    }
  }, []);

  // Preload photos and video posters, without downloading videos as images.
  useEffect(() => {
    if (!visibleId) return;
    nextFeedImageUris(posts, visibleId).forEach((uri) => {
      ExpoImage.prefetch(uri).catch(() => {});
    });
  }, [posts, visibleId]);

  useEffect(() => {
    if (!hiddenPostIds.length) return;
    setPosts((current) => {
      const next = current.filter((item) => !hiddenPostIds.includes(item.id));
      return next.length === current.length ? current : next;
    });
  }, [hiddenPostIds]);

  // Deleting is a soft delete on the Worker: the post leaves the feed and the
  // profile grid, and its row stays in the account archive.
  const handleDeletePost = useCallback(
    (post) => {
      Alert.alert(t.home.deleteTitle, 'Move it to your archive, or delete it for good.', [
        { text: t.home.cancel, style: 'cancel' },
        {
          text: 'Archive',
          onPress: () => {
            setPosts((current) => current.filter((item) => item.id !== post.id));
            // The post travels with the call, so the archive can draw it.
            archivePostEverywhere(post);
            showNote('Post moved to your archive');
          },
        },
        {
          text: t.home.deletePost,
          style: 'destructive',
          onPress: async () => {
            const deleted = await deletePostOptimistically(post.id);
            showNote(deleted ? t.home.deleted : t.home.deleteFailed);
          },
        },
      ]);
    },
    [showNote, t.home]
  );

  // Staff can remove an AI character post from Home for everyone.
  const handleDeleteAiPost = useCallback(
    (post) => {
      Alert.alert('Delete this post?', 'This post will be removed for everyone.', [
        { text: t.home.cancel, style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            // The AI route removes the post, replies and media from the database directly.
            const deleted = await deletePostOptimistically(post.id, aiCharactersApi.removePost);
            if (deleted) {
              setAiPosts((current) => current.filter((item) => item.id !== post.id));
              setPosts((current) => current.filter((item) => item.id !== post.id));
              showNote('Post deleted by moderator');
            } else {
              showNote(t.home.deleteFailed);
            }
          },
        },
      ]);
    },
    [showNote, t.home]
  );

  const handleOpenStory = useCallback(
    // The viewer route takes the name as a path segment, not a query.
    (story) => router.push(`/story/${encodeURIComponent(story.author.username)}`),
    [router]
  );
  const handleOpenOwnStory = useCallback(() => {
    router.push(`/story/${encodeURIComponent(me)}`);
  }, [me, router]);
  const handleAddStory = useCallback(() => {
    // The "Your story" plus opens the same Create picker as the centre +,
    // with Story mode already selected.
    openCreateCamera('story');
  }, []);
  const handleOpenComments = useCallback(
    (post) => router.push(`/comments?postId=${encodeURIComponent(post.id)}`),
    [router]
  );
  const handleOpenProfile = useCallback(
    (post) => router.push(`/profile?user=${encodeURIComponent(post.author.username)}`),
    [router]
  );
  const handleReport = useCallback(
    (post) => {
      const reasons = ['spam', 'harassment', 'hate', 'nudity', 'violence', 'scam', 'impersonation', 'self_harm', 'other'];
      Alert.alert('Report post', 'Why are you reporting this post?', [
        ...reasons.map((reason) => ({
          text: reason.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase()),
          onPress: async () => {
            try {
              await submitPlatformReport({
                content_type: post.media?.some((item) => item.type === 'video') ? 'reel' : 'post',
                content_id: post.id,
                target_user_id: post.author?.id,
                reason,
              });
              showNote(t.home.reported);
            } catch (error) {
              showNote(error?.message || 'Could not submit report. Please try again.');
            }
          },
        })),
        { text: t.home.cancel, style: 'cancel' },
      ]);
    },
    [showNote, t.home.cancel, t.home.reported]
  );
  const handleShare = useCallback(
    async (post) => {
      try {
        await Share.share({
          message: `${post.author.username} on Esogram: ${post.caption}`,
        });
      } catch {
        showNote(t.home.shareFailed);
      }
    },
    [showNote, t.home.shareFailed]
  );

  const footer = loadingMore ? (
    <ActivityIndicator style={styles.loadingMore} color={theme.textMuted} />
  ) : (
    <View style={{ height: 8 }} />
  );

  const followingList = useMemo(() => following?.[me] ?? [], [following, me]);
  // Everyone who follows me: the Followers view shows only their posts.
  const followerList = useMemo(
    () => followersOf({ users, following }, me),
    [users, following, me]
  );
  // The dropdown decides which posts reach the list; blocked, muted and gone
  // accounts are filtered out first, as before.
  const feedPosts = useMemo(() => {
    // A caption edited from this screen is newer than the page that loaded it.
    const withEdits = posts.map((post) =>
      captionEdits[post.id] ? { ...post, caption: captionEdits[post.id] } : post
    );
    const shown = withEdits.filter((post) => {
      // A feed post carries its author under `author`, not at the top level.
      const author = post.author?.username ?? '';
      if (hiddenPostIds.includes(post.id) || pendingDeleteIds.includes(post.id)) return false;
      if (blockedUsers.includes(author)) return false;
      if (mutedPosts.has(author)) return false;
      if (goneAccounts[author]) return false;
      if (publicStatuses[author]?.status === 'suspended') return false;
      if (feedView === 'following') {
        return author === me || followingList.includes(author);
      }
      if (feedView === 'followers') return followerList.includes(author);
      if (feedView === 'favorites') return favoriteAccounts.includes(author);
      return true;
    });
    // Keep the server's newest-first order stable. Randomizing here made
    // posts jump around whenever likes, saves or other state changed.
    return shown;
  }, [
    posts,
    captionEdits,
    hiddenPostIds,
    pendingDeleteIds,
    blockedUsers,
    mutedPosts,
    goneAccounts,
    publicStatuses,
    feedView,
    followingList,
    followerList,
    favoriteAccounts,
    me,
  ]);
  const aiAuthors = useMemo(
    () => Object.fromEntries(aiCharacterList.map((character) => [character.id, character])),
    [aiCharacterList]
  );
  // Fetch older character pages as the rest of the feed grows.
  const aiWanted = Math.max(AI_POST_FIRST, Math.ceil(feedPosts.length / AI_POST_EVERY));
  // Fetch the next AI page when the loaded AI posts cannot fill the mix yet.
  // A failed request keeps the AI posts already on screen.
  const loadMoreAi = useCallback(async (wanted) => {
    if (aiLoading.current || !aiCursor.current) return;
    aiLoading.current = true;
    const generation = aiGeneration.current;
    try {
      let pool = aiPosts;
      let cursor = aiCursor.current;
      while (pool.length < wanted && cursor) {
        const page = await aiCharactersApi.posts(undefined, cursor);
        // A refresh started after this page; its first page is the truth now.
        if (generation !== aiGeneration.current) return;
        const known = new Set(pool.map((post) => post.id));
        pool = [...pool, ...(page.posts ?? []).filter((post) => hasAiContent(post) && !known.has(post.id))];
        cursor = page.next ?? null;
        setAiPosts(pool);
      }
      aiCursor.current = cursor;
    } catch {
      // The next scroll tries again.
    } finally {
      aiLoading.current = false;
    }
  }, [aiPosts]);
  useEffect(() => {
    if (aiPosts.length < aiWanted) void loadMoreAi(aiWanted);
  }, [aiPosts.length, aiWanted, loadMoreAi]);
  // Keep normal posts in the server's order and insert character posts by date.
  // The same post may already have been returned by the normal feed.
  const feedItems = useMemo(() => {
    const eligible = aiPosts.filter((post) => {
      const author = aiAuthors[post.character_id]?.handle;
      if (!author || hiddenPostIds.includes(post.id) || pendingDeleteIds.includes(post.id)) return false;
      if (blockedUsers.includes(author) || mutedPosts.has(author) || goneAccounts[author] || publicStatuses[author]?.status === 'suspended') return false;
      if (feedView === 'following') return author === me || followingList.includes(author);
      if (feedView === 'followers') return author === me || followerList.includes(author);
      if (feedView === 'favorites') return favoriteAccounts.includes(author);
      return true;
    });
    return mergeHomeCharacterPosts(feedPosts, eligible, aiAuthors, new Set(posts.map((post) => post.id)));
  }, [feedPosts, posts, aiPosts, aiAuthors, hiddenPostIds, pendingDeleteIds, blockedUsers, mutedPosts, goneAccounts, publicStatuses, feedView, me, followingList, followerList, favoriteAccounts]);
  // A video counts as seen after 1.5 s in the viewport or when scrolled past.
  const visibleFeedPostId = useMemo(() => {
    if (!visibleId || visibleId === 'profile-upgrade-card') return null;
    return feedItems.some((item) => item.id === visibleId && item.type === 'post') ? visibleId : null;
  }, [feedItems, visibleId]);
  useEffect(() => {
    if (!visibleFeedPostId) return undefined;
    let reported = false;
    const report = () => {
      if (reported) return;
      reported = true;
      recordSeenIds([visibleFeedPostId]);
    };
    const timer = setTimeout(report, 1500);
    return () => {
      clearTimeout(timer);
      report();
    };
  }, [recordSeenIds, visibleFeedPostId]);
  // The promo card appears only after deep scrolling, at most once per session,
  // and never for verified or recently dismissed accounts.
  const showUpgradeCard = upgradeCardUnlocked
    && feedItems.length > UPGRADE_CARD_INDEX
    && canShowUpgradeCard({
      verifiedStatusReady: verifiedReady,
      isVerified: verifiedActive,
      hasActiveSubscription,
      dismissedAt: upgradeDismissedAt,
    });
  const listData = useMemo(() => {
    if (!showUpgradeCard) return feedItems;
    const next = [...feedItems];
    next.splice(UPGRADE_CARD_INDEX, 0, { id: 'profile-upgrade-card', type: 'upgrade' });
    return next;
  }, [feedItems, showUpgradeCard]);
  const cachedPhotos = feedView === 'forYou' && startupPreview?.owner === suggestionOwnerId
    ? (startupPreview?.photos ?? []).filter(({ id, username }) =>
        !hiddenPostIds.includes(id) && !pendingDeleteIds.includes(id) && !blockedUsers.includes(username) &&
        !mutedPosts.has(username) && !goneAccounts[username] && publicStatuses[username]?.status !== 'suspended')
    : [];
  const preparedVideoId = Platform.OS === 'android' && videoPrefsReady
    ? nextFeedVideoToPrepare(feedItems, visibleId, startedVideoId, videoDataSaver, videoAutoplay)
    : null;
  const viewName =
    feedView === 'following'
      ? 'Following'
      : feedView === 'followers'
        ? 'Followers'
        : feedView === 'favorites'
          ? 'Favorites'
          : 'For you';
  const emptyText = feedError
    ? `Could not load the feed. ${feedError}`
    : feedView === 'following'
      ? 'No posts from the accounts you follow yet.'
      : feedView === 'followers'
        ? 'No posts from your followers yet.'
        : feedView === 'favorites'
          ? favoriteAccounts.length
            ? 'No posts from your favorite accounts yet.'
            : 'No favorite accounts yet. Open a post, tap the three dots and choose Add to favorites.'
          : t.home.noPosts;

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: theme.background }]}
      edges={['top']}>
      {!desktopWeb ? <View
        style={[
          styles.header,
          { borderBottomColor: theme.border, backgroundColor: theme.background },
        ]}>
        <Pressable
          onPress={() => setFeedMenuOpen(true)}
          style={styles.brandRow}
          accessibilityRole="button"
          accessibilityLabel={`Choose the feed. Now: ${viewName}`}>
          {/* Original Esogram wordmark, styled with the app's registered headline face. */}
          <Text style={[styles.feedTitle, { color: theme.text, fontFamily: fontsLoaded ? fonts2026.sansHeadline : undefined, fontStyle: 'normal', fontSize: 24 }]} numberOfLines={1}>
            {viewName}
          </Text>
          <Image
            source={require('@/assets/images/down-arrow.png')}
            style={[styles.caret, { tintColor: theme.text }]}
          />
        </Pressable>
        <View style={styles.headerActions}>
          <Pressable
            onPress={() => router.push('/notifications')}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel={
              unreadNotifications > 0 ? `Notifications, ${unreadNotifications} new` : 'Notifications'
            }>
            <Ionicons
              name={unreadNotifications > 0 ? 'heart' : 'heart-outline'}
              size={28}
              color={theme.text}
            />
            {unreadNotifications > 0 ? (
              <View style={[styles.badge, { backgroundColor: theme.dmUnread }]}>
                <Text style={[styles.badgeText, { color: theme.onAccent }]}>
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </Text>
              </View>
            ) : null}
          </Pressable>
          <Pressable
            onPress={() => router.push('/direct/inbox')}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel={
              unreadMessages > 0 ? `Messages, ${unreadMessages} unread` : 'Messages'
            }>
            <Ionicons name="paper-plane-outline" size={28} color={theme.text} />
            {unreadMessages > 0 ? (
              <View style={[styles.badge, { backgroundColor: theme.dmUnread }]}>
                <Text style={[styles.badgeText, { color: theme.onAccent }]}>
                  {unreadMessages > 9 ? '9+' : unreadMessages}
                </Text>
              </View>
            ) : null}
          </Pressable>
        </View>
      </View> : null}
      {unreadNotifications > 0 ? (
        <Pressable
          onPress={() => router.push('/notifications')}
          style={[
            styles.notificationBar,
            { backgroundColor: theme.surface, borderBottomColor: theme.border },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`${unreadNotifications} new notifications. Open activity.`}>
          <Ionicons name="heart" size={16} color={theme.accent} />
          <Text style={[styles.notificationBarText, { color: theme.text }]} numberOfLines={1}>
            {unreadNotifications} new notification{unreadNotifications === 1 ? '' : 's'}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
        </Pressable>
      ) : null}
      <RestrictedBanner />
      {note ? (
        <Text style={[styles.note, { color: theme.textMuted, borderBottomColor: theme.border }]}>
          {note}
        </Text>
      ) : null}

      <View style={desktopWeb ? styles.webFeedRow : styles.feedRow}>
      <FlatList
        ref={listRef}
        data={listData}
        onScrollToIndexFailed={({ index, averageItemLength }) => {
          listRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: true });
          setTimeout(() => listRef.current?.scrollToIndex({ index, animated: true }), 300);
        }}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        windowSize={5}
        maxToRenderPerBatch={4}
        initialNumToRender={4}
        removeClippedSubviews
        // Ad videos measure their place in the window on every scroll.
        onScroll={(event) => {
          homeScrollOffset.current = event.nativeEvent.contentOffset.y;
          if (homeScrollOffset.current > 1500) unlockUpgradeCard();
          notifyScroll();
        }}
        scrollEventThrottle={16}
        style={[styles.list, desktopWeb && styles.webFeedList, desktopWeb && { maxWidth: feedContentMax }]}
        contentContainerStyle={[
          styles.listContent,
          { width: '100%', maxWidth: feedContentMax, alignSelf: 'center', paddingBottom: 8 + safeBottom },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={theme.textMuted}
          />
        }
        ListHeaderComponent={
          <View>
            {desktopWeb ? (
              <Pressable
                onPress={() => setFeedMenuOpen(true)}
                style={[styles.desktopFeedHeader, { paddingHorizontal: gutter }]}
                accessibilityRole="button"
                accessibilityLabel={`Choose the feed. Now: ${viewName}`}>
                <Text style={[styles.desktopFeedTitle, { color: theme.text }]}>{viewName}</Text>
                <Image source={require('@/assets/images/down-arrow.png')} style={[styles.caret, { tintColor: theme.text }]} />
              </Pressable>
            ) : null}
            {newHashtagPosts > 0 ? <View style={{ flexDirection: 'row', justifyContent: 'space-between', padding: 12, backgroundColor: theme.surface }}><Text style={{ color: theme.text }}>{newHashtagPosts} new posts from hashtags you follow</Text><Pressable accessibilityRole="button" onPress={() => { const index = feedItems.findIndex((row) => row.type === 'post' && row.post.source === 'followedHashtag'); if (index >= 0) listRef.current?.scrollToIndex({ index, animated: true }); setNewHashtagPosts(0); }}><Text style={{ color: theme.accent }}>View</Text></Pressable></View> : null}
            {liveSessions.length > 0 ? (
              <View style={{ paddingTop: 12, paddingBottom: 8 }}>
                <Text style={{ color: theme.text, fontSize: 14, fontWeight: '800', paddingHorizontal: gutter, marginBottom: 10 }}>Live now</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: gutter, gap: 14 }}>
                  {liveSessions.map((item) => (
                    <Pressable key={item.id} onPress={() => router.push(`/live/${item.id}`)} style={{ width: 66, alignItems: 'center', gap: 5 }}>
                      <View style={{ width: 58, height: 58, borderRadius: 29, borderWidth: 3, borderColor: theme.heartAccent, padding: 2, alignItems: 'center', justifyContent: 'center' }}>
                        {item.creator?.avatar_url ? <Image source={{ uri: item.creator.avatar_url }} style={{ width: 48, height: 48, borderRadius: 24 }} /> : <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: theme.skeleton, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: theme.text, fontWeight: '900' }}>{(item.creator?.username || 'E').slice(0, 1).toUpperCase()}</Text></View>}
                      </View>
                      <Text style={{ color: theme.heartAccent, fontSize: 10, fontWeight: '900' }}>LIVE</Text>
                      <Text numberOfLines={1} style={{ color: theme.text, fontSize: 11, maxWidth: 66 }}>{item.creator?.username || 'Creator'}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null}
            <StoryTray
              me={me}
              mutedUsernames={mutedStories}
              followingUsernames={followingSet}
              seenOrder={seenOrder}
              stories={trayStories.filter((story) => {
                const username = story.author.username;
                if (username !== me && !followingSet.has(username)) return false;
                if (!isStoryLive(story)) return false;
                if (publicStatuses[username]?.status === 'suspended') return false;
                if (
                  story.audience === 'close_friends' &&
                  !story.visibilityVerified &&
                  !canSeeCloseFriendsContent(username, me)
                ) {
                  return false;
                }
                // Private ring rule: strangers do not see the ring at all.
                const author = users?.[username];
                if (!author?.isPrivate) return true;
                if (username === me) return true;
                return followingSet.has(username);
              })}
              yourStoryLabel={t.home.yourStory}
              yourAvatar={users[me]?.avatar}
              yourUsername={me}
              yourCloseFriendsStory={Boolean(
                storyBuckets[me]?.some(
                  (story) =>
                    story.audience === 'close_friends' &&
                    Date.now() - new Date(story.createdAt).getTime() < 86_400_000
                )
              )}
              onPressStory={handleOpenStory}
              onPressOwnStory={handleOpenOwnStory}
              onAddStory={handleAddStory}
            />
          </View>
        }
        ListFooterComponent={footer}
        ListEmptyComponent={
          loading ? (
            cachedPhotos.length ? (
              <View>
                <Text style={{ color: theme.textMuted, paddingHorizontal: gutter, paddingVertical: 8 }}>From last refresh</Text>
                {cachedPhotos.map(({ id, username, localUri }) => (
                  <View key={id}>
                    <Text style={{ color: theme.text, paddingHorizontal: gutter, paddingVertical: 8 }}>@{username}</Text>
                    <ExpoImage source={{ uri: localUri }} style={{ width: '100%', aspectRatio: 4 / 5 }}
                      contentFit="cover" accessibilityLabel={`Cached photo by ${username}`} />
                  </View>
                ))}
              </View>
            ) : (
              <View>
                <PostSkeleton />
                <PostSkeleton />
                <PostSkeleton />
              </View>
            )
          ) : (
            <>
            <View style={styles.emptyWrap}>
              <Text style={[styles.empty, { color: theme.textMuted }]}>{emptyText}</Text>
              {feedView !== 'forYou' ? (
                <Pressable
                  onPress={() => setFeedView('forYou')}
                  style={[styles.emptyAction, { borderColor: theme.border }]}
                  accessibilityRole="button">
                  <Text style={[styles.emptyActionText, { color: theme.text }]}>
                    Show For You feed
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => void handleRefresh()}
                style={[styles.emptyAction, { borderColor: theme.border }]}
                accessibilityRole="button">
                <Text style={[styles.emptyActionText, { color: theme.text }]}>Reload the feed</Text>
              </Pressable>
            </View>
            <SuggestedSection variant="feed" />
            </>
          )
        }
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        renderItem={({ item, index }) => (
          <View>
            {item.type === 'upgrade' ? (
              <ProfileUpgradeCard
                username={me ?? ''}
                avatar={users[me]?.avatar}
                subtitle={t.home.upgradeSubtitle}
                ctaLabel={t.home.upgradeCta}
                notNowLabel={t.home.upgradeNotNow}
                dismissLabel={t.home.upgradeDismiss}
                onUpgrade={handleUpgradeProfile}
                onDismiss={handleDismissUpgradeCard}
              />
            ) : item.type === 'ai' ? (
              <AiCharacterPostCard
                post={item.post}
                author={item.author}
                isVisible={visibleId === item.id}
                canDelete={staffAccess === true}
                onDelete={handleDeleteAiPost}
              />
            ) : (
              <PostCard
                post={item.post}
                labels={labels}
                isVisible={visibleId === item.id}
                mediaWidth={desktopWeb ? feedContentMax : undefined}
                prepareVideo={preparedVideoId === item.post.id}
                onPlaybackStarted={setStartedVideoId}
                onToggleLike={handleToggleLike}
                onToggleSave={handleToggleSave}
                onOpenComments={handleOpenComments}
                onOpenProfile={handleOpenProfile}
                onShare={handleShare}
                onReport={handleReport}
                canDelete={Boolean(myId) && item.post.author.id === myId}
                onDelete={handleDeletePost}
              />
            )}
            {/* Suggested reels: between the first and second post of For you. */}
            {index === 0 && feedView === 'forYou' ? (
              <SuggestedReels refreshToken={suggestedRefresh} />
            ) : null}
            {/* Native ad every fifth post, as a post with an Ad badge. */}
            {(index + 1) % PLACEMENTS.feedEvery === 0 ? (
              <View style={{ marginVertical: 8 }}>
                <NativeAdCard
                  ad={sponsoredAds[0] ?? null}
                  placement="feed"
                  onHidden={() => {
                    const ad = sponsoredAds[0];
                    if (ad) setSponsoredAds((items) => items.filter((item) => item.id !== ad.id));
                  }}
                />
              </View>
            ) : null}
            {index === 2 || (feedItems.length < 3 && index === feedItems.length - 1) ? (
              <SuggestedSection variant="feed" />
            ) : null}
          </View>
        )}
        onEndReached={() => { void handleLoadMore(); void loadMoreAi(aiPosts.length + 1); }}
        onEndReachedThreshold={0.6}
      />
      {newHomeCount > 0 ? (
        <Pressable accessibilityRole="button"
          style={{ position: 'absolute', alignSelf: 'center', top: 8, zIndex: 2, backgroundColor: theme.accent,
            borderRadius: 24, paddingHorizontal: 16, minHeight: 48, justifyContent: 'center' }}
          onPress={() => {
            if (queuedHome.current) setPosts(queuedHome.current);
            queuedHome.current = null;
            setNewHomeCount(0);
            listRef.current?.scrollToOffset({ offset: 0, animated: true });
          }}>
          <Text style={{ color: theme.onAccent }}>{newHomeCount} new posts</Text>
        </Pressable>
      ) : null}
      {showWebAside ? <WebHomeAside /> : null}
      </View>

      {/* Bottom banner: 320x50, dismissible, above the tab bar. */}
      <AdBanner placement="feed" />

      {/* Feed feedback: "Link copied", "Saved to Saved", "Post hidden". */}
      <FeedToast />

      <Modal
        visible={feedMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setFeedMenuOpen(false)}>
        <Pressable style={styles.menuBackdrop} onPress={() => setFeedMenuOpen(false)}>
          <View
            style={[
              styles.menuSheet,
              { backgroundColor: theme.elevated, borderColor: theme.borderStrong, shadowColor: theme.mediaBackground },
              desktopWeb && { left: desktopMenuLeft },
            ]}>
            {[
              ...(feedView !== 'forYou' ? [{ key: 'forYou', title: 'For you', icon: 'compass-outline' }] : []),
              { key: 'following', title: 'Following', icon: feedView === 'following' ? 'people' : 'people-outline' },
              { key: 'favorites', title: 'Favorites', icon: feedView === 'favorites' ? 'star' : 'star-outline' },
            ].map((option) => {
              const active = feedView === option.key;
              return (
                <Pressable
                  key={option.key}
                  onPress={() => {
                    setFeedView(option.key);
                    setFeedMenuOpen(false);
                  }}
                  style={styles.menuRow}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`${option.title} feed`}>
                  <Text style={[styles.menuTitle, { color: theme.text }, active && styles.menuTitleActive]}>{option.title}</Text>
                  <Ionicons name={option.icon} size={24} color={theme.text} />
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>

    </SafeAreaView>
  );
};

export default Home;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  desktopFeedHeader: { minHeight: TOUCH_TARGET, flexDirection: 'row', alignItems: 'center', gap: 8 },
  desktopFeedTitle: { fontSize: 16, fontWeight: '700' },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  feedTitle: {
    fontSize: 24,
    lineHeight: 29,
    fontWeight: '800',
    fontStyle: 'italic',
    letterSpacing: -1.15,
  },
  caret: {
    width: 14,
    height: 14,
    resizeMode: 'contain',
  },
  badge: {
    position: 'absolute',
    top: 6,
    right: 6,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 10, fontWeight: '700' },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    minHeight: TOUCH_TARGET,
    gap: 6,
  },
  // Heart and message icons use the same 48dp box and 28dp glyph, centred.
  iconButton: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: {
    fontSize: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  notificationBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    minHeight: TOUCH_TARGET,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  notificationBarText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  menuBackdrop: { flex: 1 },
  menuSheet: {
    position: 'absolute',
    top: 58,
    left: 12,
    width: 290,
    maxWidth: '86%',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    paddingVertical: 6,
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: 18,
    paddingVertical: 8,
  },
  menuTitle: { fontSize: 17, fontWeight: '500' },
  menuTitleActive: { fontWeight: '700' },
  list: {
    flex: 1,
  },
  feedRow: { flex: 1 },
  webFeedRow: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'stretch' },
  webFeedList: { flexGrow: 1, flexShrink: 1 },
  listContent: {
    flexGrow: 1,
  },
  loadingMore: {
    marginVertical: 16,
  },
  empty: {
    marginTop: 40,
    textAlign: 'center',
    fontSize: 14,
    paddingHorizontal: 24,
  },
  emptyWrap: { alignItems: 'center', paddingBottom: 24 },
  emptyAction: {
    marginTop: 12,
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyActionText: { fontSize: 14, fontWeight: '600' },
  suggestedBlock: {
    paddingTop: 8,
  },
  sectionTitle: {
    fontWeight: 'bold',
    fontSize: 16,
    paddingTop: 18,
    paddingBottom: 6,
  },
  suggestionCard: {
    width: 150,
    maxWidth: '45%',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    marginHorizontal: 6,
    marginVertical: 10,
    paddingVertical: 16,
    paddingHorizontal: 12,
    minHeight: 190,
    justifyContent: 'center',
    alignItems: 'center',
  },
  suggestionIdentity: {
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  suggestionAvatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggestionName: {
    fontWeight: 'bold',
    marginTop: 10,
    paddingHorizontal: 4,
    maxWidth: '100%',
  },
  suggestionInitial: {
    fontSize: 32,
    fontWeight: '700',
  },
  followButton: {
    borderRadius: 8,
    paddingHorizontal: 16,
    minHeight: 40,
    minWidth: 96,
    marginTop: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followLabel: {
    fontWeight: 'bold',
  },
});
