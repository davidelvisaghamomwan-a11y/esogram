import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { cacheMediaUri, freshSection, readBackgroundContent } from '@/lib/backgroundContentCache';
/**
 * The profile screen, shared by both routes that show a profile:
 *
 *   app/(tabs)/profile.tsx            -> /profile          (current user)
 *   app/profile/[username]/index.tsx  -> /profile/:username (deep link target)
 *
 * Deep links that land here:
 *   esogram://profile/alex_travels
 *   esogram://profile/alex_travels?tab=reels
 *   https://esogram.app/profile/alex_travels
 *
 * The header (`components/ProfileHeader`), tabs (`components/ProfileTabs`) and
 * grid (`components/ProfileGrid`) are separate components. This screen owns the
 * sheets and the navigation, so every tap lands on a route.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { BlurView } from 'expo-blur';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Image, Modal, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { lightHaptic } from '@/lib/haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { type HighlightSummary } from '@/lib/highlightApi';
import { useHighlightDeletionStore } from '@/store/highlightDeletionStore';
import { showDeleteError } from '@/utils/deleteError';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { AdBanner } from '@/components/ads/AdBanner';
import { ApiError, apiRequest, deletePost, fetchPostById, fetchSessionUser, setPostPinned, signOut, type ProfileGridPage } from '@/lib/api';
import { MAX_PROFILE_PINS, orderProfileItems } from '@/lib/profilePins';
import { loadProfileReels } from '@/lib/media/profileReels';
import { refreshOwnBio } from '@/lib/profileBio';
import { PROFILE_PREFETCH_THRESHOLD_PX } from '@/lib/profileFast';
import { RESUME_DEFER_MS } from '@/lib/resumeOptimizer';
import {
  PROFILE_GRID_LIMIT,
  PROFILE_STALE_MS,
  fetchProfileGridPageFor,
  fetchProfileMetadataFor,
  flattenProfileGridPages,
  invalidateProfileGridQueries,
  invalidateProfileQueries,
  normalizePartialProfile,
  partialProfileFromParams,
  profileKeyFor,
  profileLookup,
  profilePlaceholder,
  updateProfileQueries,
  type PartialProfile,
  type ProfileQueryData,
} from '@/lib/profileQueries';
import { savePickedAvatar } from '@/lib/profileAvatar';
import { feedPostFromRow, loadUserReposts, type FeedPost, type PostRow } from '@/lib/feed';
import { profileGridThumbnail } from '@/lib/profileGrid';
import { fetchPostTags, fetchTaggedPosts } from '@/lib/tagApi';
import type { Tag } from '@/lib/mockTags';
import { useTagStore } from '@/store/tagStore';
import { useTagHideStore } from '@/store/tagHideStore';
import { useReelsStore } from '@/store/reelsStore';
import { mapProfilePost, useFeedStore } from '@/store/feedStore';
import type { ProfileUser } from '@/lib/profileData';
import { ShareSheet } from '@/components/share/ShareSheet';
import { syncDirectorySuggestions } from '@/lib/profileDirectory';
import { ProfileQrSheet } from '@/components/profile/ProfileQrSheet';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { useGiftStore } from '@/store/giftStore';
import { useLiveStore } from '@/store/liveStore';
import { useSettingsStore } from '@/store/settingsStore';
import { canSeeCloseFriendsContent, useCloseFriendsStore } from '@/store/closeFriendsStore';
import { useBlockedStore } from '@/store/blockedStore';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { useFollowStore } from '@/store/followStore';
import { formatScheduleTime } from '@/lib/mockLive';
import {
  generateHighlightLink,
  generateLinkInBioLink,
  generateProfileLink,
} from '@/utils/deepLink';
import { go, goBack, goReplace } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SESSION_STORAGE_KEY } from '@/lib/session';
import { clearSecureTokens } from '@/lib/secureTokens';
import { useAccountStore } from '@/store/accountStore';
import { useNotificationStore } from '@/store/notificationStore';
import { removePostEverywhere } from '@/lib/postRemoval';
import { ProfileHeader } from '@/components/ProfileHeader';
import { RestrictedBanner } from '@/components/suspended/RestrictedBanner';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { LockedProfile } from '@/components/profile/LockedProfile';
import { UserNotFound } from '@/components/profile/UserNotFound';
import { GoneProfile } from '@/components/profile/GoneProfile';
import { SuspendedProfile } from '@/components/profile/SuspendedProfile';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { useSuspendedStore } from '@/store/suspendedStore';
import { BlockConfirmSheet } from '@/components/BlockConfirmSheet';
import { usePostNotificationsStore } from '@/store/postNotificationsStore';
import { useStoryStore } from '@/store/storyStore';
import { ProfileTabs, type ProfileTabKey } from '@/components/ProfileTabs';
import { ProfileGrid, type GridItem } from '@/components/ProfileGrid';
import { PostsViewer } from '@/components/profile/PostsViewer';
import { ReelFeed } from '@/components/reels/ReelFeed';
import { StatusBar } from 'expo-status-bar';
import { SuggestedSection } from '@/components/suggested/SuggestedSection';
import { ListRow, Notice, PrimaryButton, Sheet, useNotice } from '@/components/profile/ui';
import { fonts2026 } from '@/src/theme/fonts2026';

// Fast profile: 12 slim tiles per page, with the next page prefetched ahead.
const GRID_PAGE_SIZE = PROFILE_GRID_LIMIT;

/** Server media types are photo/video/reel; only photo belongs in Grid. */
function sliderIsPhoto(type: string | undefined): boolean {
  return type !== 'video' && type !== 'reel';
}

/** A bundled asset, a number or a remote object; the grid only needs a URL. */
function sourceUri(source: unknown): string {
  if (typeof source === 'string') return source;
  if (typeof source === 'object' && source !== null && 'uri' in source) {
    return String((source as { uri?: string }).uri ?? '');
  }
  return '';
}

function findStoredAccount(users: Record<string, ProfileUser>, handle?: string | null): ProfileUser | undefined {
  const cleanHandle = String(handle ?? '').trim().replace(/^@+/, '');
  if (!cleanHandle) return undefined;
  return (
    users[cleanHandle] ??
    users[cleanHandle.toLowerCase()] ??
    Object.values(users).find(
      (user) => user.id === cleanHandle || user.username.toLowerCase() === cleanHandle.toLowerCase()
    )
  );
}

export function ProfileScreen() {
  const params = useLocalSearchParams<{
    username?: string;
    user?: string;
    userId?: string;
    displayName?: string;
    avatarUrl?: string;
    isVerified?: string;
    tab?: string;
    publishedPostId?: string;
  }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const theme = useTheme();
  const { contentMax } = useLayout();
  const scrollRef = useRef<ScrollView>(null);

  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following);
  // Accounts that were deactivated or deleted on this device stay hidden even
  // when an older profile row still exists in profileStore (multi-account).
  const goneAccounts = useAccountDeleteStore((state) => state.gone);
  const posts = useProfileStore((state) => state.posts);
  // A post deleted or archived anywhere leaves the viewer too.
  const hiddenIds = useFeedStore((state) => state.hiddenIds);
  const pendingDeleteIds = useFeedStore((state) => state.pendingDeleteIds);
  const hiddenFeedIds = useMemo(() => [...hiddenIds, ...pendingDeleteIds], [hiddenIds, pendingDeleteIds]);
  const reels = useProfileStore((state) => state.reels);
  // Reels that came from the Worker live in their own store.
  const storeReels = useReelsStore((state) => state.reels);
  // A tag the person removed (or hid) stays off their Tagged tab.
  const hiddenTagged = useTagHideStore((state) => state.hidden);
  const loadReels = useReelsStore((state) => state.load);
  // Upcoming Live: the soonest reminder kept by the live store.
  const ownerId = users[me]?.id;
  const nextLive = useLiveStore((state) =>
    state.scheduled
      .filter((item) => ownerId && item.ownerId === ownerId && new Date(item.startsAt).getTime() > Date.now())
      .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())[0]
  );
  const blockedList = useProfileStore((state) => state.blocked);
  const hasBlockedMe = useBlockedStore((state) => state.hasBlockedMe);

  // Safety Center actions. They write to profileStore/settingsStore, so the
  // feed, comments and DM screens react at once.
  const muteUser = useBlockMuteStore((state) => state.muteUser);
  const mutedFor = useBlockMuteStore((state) => state.mutedFor);
  const restricted = useSettingsStore((state) => state.restricted);
  const closeFriendList = useSettingsStore((state) => state.closeFriends);
  const toggleRestricted = useSettingsStore((state) => state.toggleInList);

  const requested = params.username ?? params.user;
  const paramUsername = typeof requested === 'string' ? requested.trim().replace(/^@+/, '') : '';
  const paramUserId = typeof params.userId === 'string' ? params.userId.trim() : '';
  const routePartial = useMemo(() => {
    const partial = normalizePartialProfile(partialProfileFromParams(params as Record<string, unknown>)) ?? {};
    if (paramUsername && !partial.username) partial.username = paramUsername;
    if (paramUserId && !partial.userId) partial.userId = paramUserId;
    return partial;
  }, [params, paramUsername, paramUserId]);
  const ownAccount = findStoredAccount(users, me);
  const profileSeedPartial: PartialProfile = useMemo(() => {
    const partial: PartialProfile = { ...routePartial };
    if (!partial.username && !partial.userId) {
      if (ownAccount) {
        partial.userId = ownAccount.id;
        partial.username = ownAccount.username;
        partial.displayName = ownAccount.displayName || undefined;
        partial.avatarUrl = typeof ownAccount.avatar === 'string' ? ownAccount.avatar || undefined : undefined;
        partial.isVerified = Boolean(ownAccount.isVerified);
      } else if (me) {
        partial.username = me;
      }
    }
    const known = findStoredAccount(users, partial.username) ?? (partial.userId ? findStoredAccount(users, partial.userId) : undefined);
    if (known) {
      if (!partial.userId) partial.userId = known.id;
      if (!partial.displayName && known.displayName) partial.displayName = known.displayName;
      if (!partial.avatarUrl && typeof known.avatar === 'string' && known.avatar) partial.avatarUrl = known.avatar;
      if (partial.isVerified === undefined) partial.isVerified = Boolean(known.isVerified);
    }
    return partial;
  }, [routePartial, ownAccount, me, users]);
  // Key from route params only, so syncing the fetched id into the store
  // never changes the query key (and never refetches) after the first load.
  const profileKey = profileKeyFor(routePartial) || (paramUsername || me || '').toLowerCase();
  const profileLookupValue = profileLookup(profileSeedPartial);
  // Header query: placeholderData from route params paints the header at once;
  // the slim metadata arrives in the background and fills in counts and bio.
  const retryProfileQuery = useCallback(
    (failureCount: number, error: unknown) =>
      !(error instanceof ApiError && (error.status === 404 || error.status === 403)) && failureCount < 2,
    []
  );
  const profileQuery = useQuery({
    queryKey: ['profile', profileKey],
    queryFn: () => fetchProfileMetadataFor(profileSeedPartial),
    placeholderData: profilePlaceholder(profileSeedPartial),
    staleTime: PROFILE_STALE_MS,
    enabled: Boolean(profileLookupValue),
    retry: retryProfileQuery,
  });
  const profileData: ProfileQueryData | undefined = profileQuery.data;
  const metadataLoaded =
    profileQuery.isSuccess && !profileQuery.isPlaceholderData && typeof profileData?.bio === 'string';
  const resolvedUsername =
    profileData?.username || profileSeedPartial.username || paramUsername || (paramUserId ? profileSeedPartial.username : '') || me || '';
  const storeAccount =
    findStoredAccount(users, resolvedUsername) ??
    findStoredAccount(users, paramUserId) ??
    (paramUsername ? findStoredAccount(users, paramUsername) : undefined);
  const account: ProfileUser | undefined = useMemo(() => {
    if (!storeAccount && !resolvedUsername && !profileSeedPartial.userId && !profileSeedPartial.username) return undefined;
    const usernameValue = resolvedUsername || profileSeedPartial.username || profileSeedPartial.userId || '';
    const fallback: ProfileUser = storeAccount ?? {
      id: profileData?.id || profileSeedPartial.userId || usernameValue,
      username: usernameValue,
      displayName: '',
      avatar: '',
      bio: '',
      website: null,
      pronouns: '',
      gender: '',
      isPrivate: false,
      isVerified: false,
      links: [],
    };
    return {
      ...fallback,
      id: profileData?.id || fallback.id,
      username: usernameValue || fallback.username,
      displayName:
        typeof profileData?.displayName === 'string' && profileData.displayName
          ? profileData.displayName
          : profileSeedPartial.displayName || fallback.displayName || usernameValue,
      avatar: profileData?.avatarUrl || fallback.avatar || profileSeedPartial.avatarUrl || '',
      bio: typeof profileData?.bio === 'string' ? profileData.bio : fallback.bio,
      isPrivate: Boolean(profileData?.isPrivate ?? fallback.isPrivate),
      isVerified: Boolean(profileData?.isVerified ?? profileSeedPartial.isVerified ?? fallback.isVerified),
    };
  }, [storeAccount, resolvedUsername, profileSeedPartial, profileData]);
  const username = account?.username || resolvedUsername || paramUsername || me;
  const isMe = Boolean(me && username) && username.toLowerCase() === me.toLowerCase();
  const isFollowingAccount = isMe
    ? false
    : typeof profileData?.isFollowing === 'boolean'
      ? profileData.isFollowing
      : (following[me] ?? []).some((handle) => handle.toLowerCase() === username.toLowerCase());
  const isPrivateAccount = Boolean(profileData?.isPrivate ?? account?.isPrivate ?? false);
  const privateLocked = !isMe && isPrivateAccount && !isFollowingAccount;
  const profileErrorStatus = profileQuery.error instanceof ApiError ? profileQuery.error.status : undefined;
  const accountUnavailable = profileErrorStatus === 404 || profileErrorStatus === 403;
  // The grid endpoint enforces privacy itself, so a slow or failed header reply
  // must not stop photos from loading. The lock still replaces the grid when
  // the header confirms a private account that this viewer does not follow.
  const gridEnabled = Boolean(profileLookupValue) && !privateLocked && !accountUnavailable;
  // Grid query: slim pages (id, thumbUrl, type, duration), 12 tiles per page.
  const gridQuery = useInfiniteQuery({
    queryKey: ['profile-posts', profileKey],
    queryFn: ({ pageParam }) => fetchProfileGridPageFor(profileSeedPartial, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    staleTime: PROFILE_STALE_MS,
    enabled: gridEnabled,
    retry: retryProfileQuery,
  });
  const slimGridItems = useMemo(() => flattenProfileGridPages(gridQuery.data?.pages), [gridQuery.data?.pages]);
  const publishedPostId = isMe && typeof params.publishedPostId === 'string' ? params.publishedPostId : null;
  const publishedPost = useFeedStore((state) =>
    publishedPostId
      ? state.posts.find((post) => post.id === publishedPostId && post.author.username === username)
      : undefined
  );
  const [hasModeratorAccess, setHasModeratorAccess] = useState(false);
  const gone = goneAccounts[username];
  const publicStanding = useSuspendedStore((state) => state.publicStatuses[username]);
  const { notice, show } = useNotice();
  const giftSentEvent = useGiftStore((state) => state.sentEvent);
  const [giftToast, setGiftToast] = useState('');

  // After the Send Gift sheet slides down, confirm on the profile for 2 seconds.
  useEffect(() => {
    if (!giftSentEvent) return;
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    const showTimer = setTimeout(() => {
      setGiftToast(`Gift sent to @${giftSentEvent.receiver}`);
      hideTimer = setTimeout(() => setGiftToast(''), 2000);
    }, 320);
    return () => {
      clearTimeout(showTimer);
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, [giftSentEvent]);

  const initialTab: ProfileTabKey =
    params.tab === 'reels' ? 'reels' : params.tab === 'tagged' ? 'tagged' : params.tab === 'reposts' ? 'reposts' : 'posts';
  const [tab, setTab] = useState<ProfileTabKey>(initialTab);
  const [visibleGridCount, setVisibleGridCount] = useState(GRID_PAGE_SIZE);
  // Optimistic profile pins. The server grid stays the source of truth on load.
  const [pinOverrides, setPinOverrides] = useState<Record<string, boolean>>({});
  const [recentPinIds, setRecentPinIds] = useState<string[]>([]);
  const [pinSheetItem, setPinSheetItem] = useState<GridItem | null>(null);
  const [profileReelsLoading, setProfileReelsLoading] = useState(false);
  const [profileReelsError, setProfileReelsError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);
  // Tagged tab: other people's posts that carry this account as a tagged
  // person. GET /api/profile/:username/tagged leaves out a removed or hidden tag.
  const [taggedTiles, setTaggedTiles] = useState<GridItem[]>([]);
  const [taggedFeed, setTaggedFeed] = useState<FeedPost[]>([]);
  const [taggedLoading, setTaggedLoading] = useState(false);
  const [taggedLoaded, setTaggedLoaded] = useState(false);
  // Reposts tab: the original posts this account reposted, newest first.
  const [repostTiles, setRepostTiles] = useState<GridItem[]>([]);
  const [repostFeed, setRepostFeed] = useState<FeedPost[]>([]);
  const [repostLoading, setRepostLoading] = useState(false);
  const [repostLoaded, setRepostLoaded] = useState(false);
  // Another account: the follow options sheet, the photo at full size and the
  // facts sheet behind "About this account".
  const [followSheet, setFollowSheet] = useState(false);
  const [syncedAvatar, setSyncedAvatar] = useState<{ username: string; remote: string; uri: string } | null>(null);
  useEffect(() => {
    let active = true;
    if (isMe) void readBackgroundContent().then((data) => {
      const uri = freshSection(data?.profileAvatar);
      if (active && data && uri) setSyncedAvatar({ username, remote: uri, uri: cacheMediaUri(data, uri) });
    }).catch(() => {});
    return () => { active = false; };
  }, [isMe, username]);
  const avatarOverride = isMe && syncedAvatar?.username === username &&
    (!account?.avatar || account.avatar === syncedAvatar.remote) ? syncedAvatar.uri : undefined;
  const [avatarPhotoOpen, setAvatarPhotoOpen] = useState(false);
  const [aboutSheet, setAboutSheet] = useState(false);
  const notificationsOn = usePostNotificationsStore((state) => Boolean(state.on[username]));

  // Keep the legacy profileStore row in step with the cached slim metadata so
  // highlights, deep links and older screens see the fresh name, avatar and bio.
  useEffect(() => {
    if (!profileData || profileQuery.isPlaceholderData || typeof profileData.bio !== 'string') return;
    const state = useProfileStore.getState();
    const handle = String(profileData.username || resolvedUsername || '').trim();
    if (!handle) return;
    const existing = findStoredAccount(state.users, handle);
    const key = state.users[handle] ? handle : existing?.username ?? handle;
    const base: ProfileUser = existing ?? {
      id: profileData.id || handle,
      username: handle,
      displayName: profileData.displayName || handle,
      avatar: profileData.avatarUrl || '',
      bio: '',
      website: null,
      pronouns: '',
      gender: '',
      isPrivate: false,
      isVerified: false,
      links: [],
    };
    const next: ProfileUser = {
      ...base,
      id: profileData.id || base.id,
      username: handle,
      displayName: profileData.displayName || base.displayName,
      avatar: profileData.avatarUrl || base.avatar,
      bio: profileData.bio,
      isPrivate: Boolean(profileData.isPrivate),
      isVerified: Boolean(profileData.isVerified),
    };
    const changed =
      base.id !== next.id ||
      base.username !== next.username ||
      base.displayName !== next.displayName ||
      base.avatar !== next.avatar ||
      base.bio !== next.bio ||
      base.isPrivate !== next.isPrivate ||
      base.isVerified !== next.isVerified;
    if (changed) {
      useProfileStore.setState({ users: { ...state.users, [key]: next } });
    }
  }, [profileData, profileQuery.isPlaceholderData, resolvedUsername]);

  const retryFailedProfile = useCallback(() => {
    if (profileQuery.isError) void profileQuery.refetch();
    if (gridEnabled && gridQuery.isError) void gridQuery.refetch();
  }, [gridEnabled, gridQuery.isError, gridQuery.refetch, profileQuery.isError, profileQuery.refetch]);

  // A temporary network or session fault must heal by itself: retry the failed
  // profile queries when the screen is focused again or the app comes back.
  useFocusEffect(
    useCallback(() => {
      retryFailedProfile();
      return undefined;
    }, [retryFailedProfile])
  );

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const subscription = AppState.addEventListener('change', (state) => {
      if (timer) { clearTimeout(timer); timer = null; }
      if (state !== 'active') return;
      // Only a failed query retries, and only after the visible profile paints.
      timer = setTimeout(() => {
        timer = null;
        if (AppState.currentState === 'active') retryFailedProfile();
      }, RESUME_DEFER_MS);
    });
    return () => {
      if (timer) clearTimeout(timer);
      subscription.remove();
    };
  }, [retryFailedProfile]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (isMe && account?.id) {
        void refreshOwnBio(username, account.id, () => active).catch(() => {});
      }
      return () => { active = false; };
    }, [account?.id, isMe, username])
  );

  const handleRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshToken((value) => value + 1);
    const tasks: Promise<unknown>[] = [];
    if (profileLookupValue) tasks.push(profileQuery.refetch());
    if (gridEnabled) tasks.push(gridQuery.refetch());
    if (isMe && account?.id) {
      tasks.push(refreshOwnBio(username, account.id, () => true).catch(() => {}));
    }
    try {
      await Promise.allSettled(tasks);
    } finally {
      setRefreshing(false);
    }
  }, [account?.id, gridEnabled, gridQuery, isMe, profileLookupValue, profileQuery, refreshing, username]);

  // Each profile/tab starts with 15 tiles; scrolling reveals the next batch.
  useEffect(() => {
    setVisibleGridCount(GRID_PAGE_SIZE);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [username, tab]);

  // Another profile can be opened while this screen is mounted (`router.push`).
  useFocusEffect(
    useCallback(() => {
      setTab(params.tab === 'reels' ? 'reels' : params.tab === 'tagged' ? 'tagged' : params.tab === 'reposts' ? 'reposts' : 'posts');
    }, [params.tab])
  );

  // Ask the Worker whether this signed-in identity has moderator access.
  // The server checks the verified Firebase identity; the client never grants
  // itself admin access based on a locally cached email or username.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (!isMe) {
        setHasModeratorAccess(false);
        return () => { active = false; };
      }
      apiRequest<{ has_access?: boolean }>('/api/moderation/access')
        .then((data) => { if (active) setHasModeratorAccess(data?.has_access === true); })
        .catch(() => { if (active) setHasModeratorAccess(false); });
      return () => { active = false; };
    }, [isMe])
  );

  const myPosts = useMemo(
    () =>
      account
        ? posts.filter(
            (post) =>
              post.username === account.username &&
              (post.audience !== 'only_me' || post.username === me) &&
              (post.audience !== 'close_friends' ||
                canSeeCloseFriendsContent(account.username, me))
          )
        : [],
    [account, me, posts]
  );
  // Only this account's Reels: the Worker rows first, then device reels. Pinned
  // reels come first (newest pin first), then newest first. Photos and
  // carousel posts never appear on this tab.
  const myReels = useMemo(() => {
    if (!account) return [];
    const name = account.username;
    // A Reel is a video: a photo with no video is not on this tab.
    const fromServer = storeReels
      .filter((reel) => reel.username === name && Boolean(reel.video) && !pendingDeleteIds.includes(reel.id))
      .map((reel) => ({
        id: reel.id,
        views: reel.views ?? 0,
        createdAt: reel.createdAt,
        image: sourceUri(reel.poster),
        videoUrl: reel.video,
        duration: Math.max(1, Math.round(reel.duration ?? 15)) * 1000,
        pinned: Boolean(reel.pinned),
        pinnedAt: reel.pinnedAt ?? null,
      }));
    const seen = new Set(fromServer.map((reel) => reel.id));
    const fromDevice = reels
      .filter((reel) => reel.username === name && !seen.has(reel.id) && Boolean(reel.video) && !pendingDeleteIds.includes(reel.id))
      .map((reel) => ({
        id: reel.id,
        views: reel.views ?? 0,
        createdAt: reel.createdAt,
        image: sourceUri(reel.image),
        videoUrl: reel.video,
        duration: 15_000,
        pinned: false,
        pinnedAt: null as string | null,
      }));
    return orderProfileItems([...fromServer, ...fromDevice], isMe ? pinOverrides : {}, isMe ? recentPinIds : []).map((reel) => ({
      ...reel,
      pinned: isMe ? (pinOverrides[reel.id] ?? Boolean(reel.pinned)) : Boolean(reel.pinned),
    }));
  }, [account, reels, storeReels, pendingDeleteIds, isMe, pinOverrides, recentPinIds]);
  const myReelOrder = useMemo(() => myReels.map((reel) => reel.id), [myReels]);
  const accountName = account?.username;

  // Read this profile's videos, including those outside the global feed page.
  useEffect(() => {
    let alive = true;
    if (tab !== 'reels' || !accountName) return () => { alive = false; };
    const viewer = me;
    const isCurrent = () => alive && useProfileStore.getState().me === viewer;
    setProfileReelsLoading(true);
    setProfileReelsError(false);
    void (async () => {
      if (useReelsStore.getState().status !== 'ready' || useReelsStore.getState().loadedFor !== viewer) {
        await loadReels();
        if (isCurrent() && useReelsStore.getState().loadedFor !== viewer) await loadReels();
      }
      if (!isCurrent()) return;
      await loadProfileReels(accountName, isCurrent, (items) => {
        useReelsStore.getState().addProfileReels(viewer, items);
      });
    })().catch(() => {
      if (isCurrent()) setProfileReelsError(true);
    }).finally(() => {
      if (isCurrent()) setProfileReelsLoading(false);
    });
    return () => { alive = false; };
  }, [accountName, loadReels, me, refreshToken, tab]);

  const [taggedFocus, setTaggedFocus] = useState(0);
  useFocusEffect(useCallback(() => {
    setTaggedFocus((value) => value + 1);
  }, []));

  // Tagged tab: other people's posts that tag this account.
  useEffect(() => {
    let alive = true;
    if (tab !== 'tagged' || !accountName) {
      return () => {
        alive = false;
      };
    }
    setTaggedLoading(true);
    setTaggedLoaded(false);
    setTaggedTiles([]);
    setTaggedFeed([]);
    fetchTaggedPosts(accountName)
      .then((result) => {
        if (!alive || !result.ok) return;
        const rows = (Array.isArray(result.data) ? result.data : []) as PostRow[];
        const feed = rows.map(feedPostFromRow);
        setTaggedFeed(feed);
        setTaggedTiles(
          feed.map((post) => ({
            key: `tagged-${post.id}`,
            id: post.id,
            type: 'post' as const,
            carousel: post.media.length > 1,
            video: post.media[0]?.type === 'video',
            sensitive: post.sensitive,
            image: profileGridThumbnail(post),
          }))
        );
        // The tag chips: real names at their real points on the first tiles.
        void Promise.all(
          feed.slice(0, 12).map((post) =>
            fetchPostTags(post.id)
              .then((answer) => ({
                postId: post.id,
                tags: answer.ok && Array.isArray(answer.data) ? (answer.data as Tag[]) : [],
              }))
              .catch(() => ({ postId: post.id, tags: [] as Tag[] }))
          )
        ).then((answers) => {
          if (!alive) return;
          const byPost = new Map(answers.map((entry) => [entry.postId, entry.tags]));
          for (const [postId, tags] of byPost) {
            useTagStore.getState().setTags(postId, tags);
          }
          setTaggedFeed((current) =>
            current.map((post) => {
              const tags = byPost.get(post.id) ?? [];
              return tags.length
                ? { ...post, taggedUsers: tags.map((tag) => tag.username) }
                : post;
            })
          );
        });
      })
      .catch(() => {})
      .finally(() => {
        if (alive) {
          setTaggedLoaded(true);
          setTaggedLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [taggedFocus, accountName, me, refreshToken, tab]);

  // Reposts tab follows the same grid tiles as Tagged, but the rows are the
  // original creator's posts with the reposter kept separate.
  useEffect(() => {
    let alive = true;
    if (tab !== 'reposts' || !accountName) return () => { alive = false; };
    setRepostLoading(true);
    setRepostLoaded(false);
    loadUserReposts(accountName)
      .then((feed) => {
        if (!alive) return;
        setRepostFeed(feed);
        setRepostTiles(
          feed.map((post) => ({
            key: `repost-${post.id}`,
            id: post.id,
            type: 'post' as const,
            carousel: post.media.length > 1,
            video: post.media[0]?.type === 'video',
            sensitive: post.sensitive,
            image: profileGridThumbnail(post),
          }))
        );
      })
      .catch(() => {})
      .finally(() => {
        if (alive) {
          setRepostLoaded(true);
          setRepostLoading(false);
        }
      });
    return () => { alive = false; };
  }, [accountName, me, tab]);

  const [accountSheet, setAccountSheet] = useState(false);
  const [safetySheet, setSafetySheet] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [shareSheet, setShareSheet] = useState(false);

  // Share to friends reads the profile directory; fill it from the Worker
  // when the sheet opens so a fresh web login can find people.
  useEffect(() => {
    if (shareSheet) void syncDirectorySuggestions();
  }, [shareSheet]);
  const [highlightSheet, setHighlightSheet] = useState<(HighlightSummary & { reload: () => void }) | null>(null);
  const [switchSheet, setSwitchSheet] = useState(false);
  const [blockSheetOpen, setBlockSheetOpen] = useState(false);
  const [muteSheetOpen, setMuteSheetOpen] = useState(false);
  // A grid photo opens here, on the profile, instead of on the post page.
  // Full post rows are fetched lazily by id when a tile is tapped; grid pages
  // themselves carry only thumbnails.
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerStartId, setViewerStartId] = useState<string | null>(null);
  const [viewerPostIds, setViewerPostIds] = useState<string[]>([]);
  const [viewerPostMap, setViewerPostMap] = useState<Record<string, FeedPost>>({});
  const viewerPostCache = useRef<Record<string, FeedPost>>({});
  const pendingViewerReopen = useRef(false);
  const [viewerLoadingPostId, setViewerLoadingPostId] = useState<string | null>(null);
  const [reelsViewerOpen, setReelsViewerOpen] = useState(false);
  const [reelsViewerStartId, setReelsViewerStartId] = useState<string | null>(null);
  const pendingReelsReopen = useRef(false);
  const syncViewerGridRef = useRef<() => void>(() => {});
  const deletingPostIds = useRef(new Set<string>());
  const [pendingDeletions, setPendingDeletions] = useState<string[]>([]);

  // Switching profiles or accounts starts with the server pin state only.
  useEffect(() => {
    setPinOverrides({});
    setRecentPinIds([]);
    setPinSheetItem(null);
  }, [username, me]);

  // Runs after every render; the callback below returns at once unless the
  // profile viewer needs new grid pages added to its list.
  useEffect(() => {
    syncViewerGridRef.current();
  });

  const closeViewer = useCallback(() => {
    pendingViewerReopen.current = false;
    setViewerOpen(false);
    setViewerStartId(null);
  }, []);

  const closeReelsViewer = useCallback(() => {
    pendingReelsReopen.current = false;
    setReelsViewerOpen(false);
    setReelsViewerStartId(null);
  }, []);

  /** Close the modal before an allowed external page opens; reopen on return. */
  const suspendViewerForRoute = useCallback(() => {
    if (!viewerStartId) return;
    pendingViewerReopen.current = true;
    setViewerOpen(false);
  }, [viewerStartId]);

  const suspendReelsForRoute = useCallback(() => {
    if (!reelsViewerStartId) return;
    pendingReelsReopen.current = true;
    setReelsViewerOpen(false);
  }, [reelsViewerStartId]);

  useFocusEffect(
    useCallback(() => {
      if (pendingViewerReopen.current && viewerStartId) {
        pendingViewerReopen.current = false;
        setViewerOpen(true);
      }
      if (pendingReelsReopen.current && reelsViewerStartId) {
        pendingReelsReopen.current = false;
        setReelsViewerOpen(true);
      }
    }, [viewerStartId, reelsViewerStartId])
  );

  const deleteProfilePost = async (post: FeedPost) => {
    if (!me || post.author.username !== me || deletingPostIds.current.has(post.id)) return;
    deletingPostIds.current.add(post.id);
    try {
      const accepted = await confirm({
        title: 'Permanently delete post?',
        message: 'This removes the post and its photos and videos for everyone. You can’t undo this.',
        confirmLabel: 'Delete',
        destructive: true,
      });
      if (!accepted) return;

      closeViewer();
      setPendingDeletions((ids) => [...ids, post.id]);
      try {
        await deletePost(post.id);
        removePostEverywhere(post.id);
        updateProfileQueries({ userId: account?.id, username }, (previous) =>
          previous && typeof previous.postsCount === 'number'
            ? { ...previous, postsCount: Math.max(0, previous.postsCount - 1) }
            : previous
        );
        invalidateProfileQueries();
        invalidateProfileGridQueries();
        show('Post permanently deleted');
      } catch {
        show('Could not confirm deletion. Try again.');
      } finally {
        setPendingDeletions((ids) => ids.filter((id) => id !== post.id));
      }
    } finally {
      deletingPostIds.current.delete(post.id);
    }
  };

  /** Avatar on your own profile opens the photo picker (PUT /users/me/avatar). */
  const pickAvatar = useCallback(async () => {
    const owner = useProfileStore.getState();
    const ownerId = owner.users[owner.me]?.id;
    if (!owner.me || !ownerId) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      show('Photo access is needed to change your photo.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (result.canceled || !result.assets[0]) return;
    try {
      const status = await savePickedAvatar(result.assets[0], owner.me, ownerId);
      if (status === 'saved') show('Profile photo updated');
      if (status === 'local') show('Photo saved on this device only.');
    } catch {
      show('Could not upload photo. Check the photo format, size and connection.');
    }
  }, [show]);

  const openAvatar = () => {
    if (!account) return;
    if (isMe) {
      void pickAvatar();
      return;
    }
    // Another profile: a live story opens the viewer, otherwise the photo.
    const stories = useStoryStore.getState().stories[account.username] ?? [];
    if (stories.length > 0) {
      go(`/story/${account.username}`);
      return;
    }
    setAvatarPhotoOpen(true);
  };

  /** Posts counter: back to the top of this screen, where the grid starts. */
  const openPosts = () => {
    setTab('posts');
    router.setParams({ tab: 'posts' });
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const changeTab = (next: ProfileTabKey) => {
    setTab(next);
    // Keeps the URL shareable: /profile/:username?tab=reels
    router.setParams({ tab: next });
  };

  const shareProfile = async () => {
    if (!account) return;
    const url = generateProfileLink(account.username);
    setShareSheet(false);
    try {
      await Share.share({ message: `${account.displayName} (@${account.username}) on Esogram\n${url}`, url });
    } catch {
      show('Could not open the share sheet.');
    }
  };

  const copyProfileLink = async () => {
    if (!account) return;
    await Clipboard.setStringAsync(generateProfileLink(account.username));
    setShareSheet(false);
    show('Link copied');
  };

  const shareHighlight = async (highlight: HighlightSummary) => {
    if (!account) return;
    setHighlightSheet(null);
    await Share.share({
      message: `See “${highlight.title}” by @${account.username}\n${generateHighlightLink(account.username, highlight.id)}`,
    });
  };

  /**
   * Block from the profile menu. The shared sheet asks first and offers
   * "Also unfollow". On confirm the account disappears from the feed at once.
   */
  const blockAccount = () => {
    setSafetySheet(false);
    setBlockSheetOpen(true);
  };

  const restrictedUsername = account?.username;
  const restrictAccount = () => {
    if (!restrictedUsername) return;
    toggleRestricted('restricted', restrictedUsername);
    const nowRestricted = !restricted.includes(restrictedUsername);
    show(
      nowRestricted
        ? `@${restrictedUsername} restricted. Their comments wait for your approval.`
        : `@${restrictedUsername} unrestricted.`
    );
  };

  const confirmLogOut = async () => {
    setAccountSheet(false);
    const ok = await confirm({
      title: 'Log out?',
      message: 'You will need to log in again to use this account.',
      confirmLabel: 'Log Out',
      destructive: true,
    });
    if (!ok) return;
    await signOut().catch(() => {});
    await useAccountStore.getState().logout();
    const nextAccount = useAccountStore.getState().active();
    await AsyncStorage.removeItem(SESSION_STORAGE_KEY).catch(() => {});
    if (!nextAccount) await clearSecureTokens();
    useNotificationStore.setState({ toast: null });
    if (nextAccount) {
      try {
        await fetchSessionUser();
      } catch (err) {
        if (err instanceof ApiError && err.code === 'two_factor_required') {
          goReplace('/login');
          return;
        }
      }
      goReplace(`/profile/${nextAccount.username}`);
      return;
    }
    goReplace('/login');
  };

  if (!account) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <View style={styles.missing}>
          <Ionicons name="person-circle-outline" size={64} color={theme.textMuted} />
          <Text style={[styles.missingTitle, { color: theme.text }]}>Profile not found</Text>
          <Text style={[styles.missingText, { color: theme.textMuted }]}>@{username} does not exist.</Text>
          <PrimaryButton label="Back" onPress={() => go('/profile')} />
        </View>
      </SafeAreaView>
    );
  }

  /*
   * A deactivated profile says so. A pending or permanent deletion looks like
   * any missing account, so a visitor learns nothing about the reason.
   */
  if (!isMe && publicStanding?.status === 'suspended') {
    return <SuspendedProfile account={account} />;
  }

  if (!isMe && gone) {
    if (gone.status === 'deactivated') return <GoneProfile username={account.username} />;
    return (
      <UserNotFound
        title="User not found"
        body="The link may be broken, or the account no longer exists. Check that the link you clicked is correct."
        onBack={() => goBack('/home')}
      />
    );
  }

  /*
   * They blocked me: never show their profile, posts or stats. The same page as
   * a deleted account keeps the block private. `Go back` returns to the feed.
   */
  if (hasBlockedMe.includes(account.username)) {
    return <UserNotFound />;
  }

  /*
   * I blocked them: the normal profile link shows "User not found", so a shared
   * link cannot reveal the block. The Blocked accounts row opens the private
   * preview at /profile/:username/blocked instead.
   */
  if (blockedList.includes(account.username)) {
    return <UserNotFound onBack={() => goBack('/home')} />;
  }

  // A remote block, a deleted account or any other unavailable profile shows
  // a quiet empty state, never a spinner or a half-drawn grid.
  if (accountUnavailable || profileData?.isBlockedByMe) {
    return (
      <UserNotFound
        title={profileErrorStatus === 403 ? 'Account unavailable' : undefined}
        body={profileErrorStatus === 403 ? 'This account is not available right now.' : undefined}
        onBack={() => goBack('/home')}
      />
    );
  }

  /*
   * Privacy gate: a private account that you do not follow shows the lock,
   * never the header actions, highlights, tabs or grid. The grid query is
   * disabled for this state, so no thumbnail request is sent.
   */
  if (privateLocked) {
    return <LockedProfile account={account} />;
  }

  const gridLoading =
    tab === 'posts'
      ? (!metadataLoaded && !profileQuery.isError) ||
        (gridEnabled && gridQuery.isPending) ||
        gridQuery.isFetchingNextPage
      : false;

  // Posts tab: slim grid pages from the Worker (id, thumbUrl, type, duration).
  // A just-published post and offline device posts stay on top until the
  // server page includes them; no full post rows are fetched for thumbnails.
  const postTiles: GridItem[] = (() => {
    const hidden = new Set([...hiddenFeedIds, ...pendingDeletions]);
    const seen = new Set<string>();
    const result: GridItem[] = [];
    // Grid is photo-only. Pure videos and reels never enter it. A mixed
    // carousel has at least one photo, so it stays in Grid with its mark.
    const hasPhoto = (slides: { type?: string }[] | undefined) =>
      !slides?.length || slides.some((slide) => sliderIsPhoto(slide.type));
    const add = (item: GridItem) => {
      if (item.video || !item.id || seen.has(item.id) || hidden.has(item.id)) return;
      seen.add(item.id);
      result.push(item);
    };
    if (publishedPost && hasPhoto(publishedPost.media) && !slimGridItems.some((item) => item.id === publishedPost.id)) {
      add({
        key: `post-${publishedPost.id}`,
        id: publishedPost.id,
        type: 'post',
        carousel: publishedPost.media.length > 1,
        video: false,
        sensitive: publishedPost.sensitive,
        audience: publishedPost.audience === 'only_me' ? 'ONLY_ME' : undefined,
        image: profileGridThumbnail(publishedPost),
        pinned: false,
        pinnedAt: null,
        createdAt: publishedPost.createdAt,
      });
    }
    for (const item of slimGridItems) {
      add({
        key: `post-${item.id}`,
        id: item.id,
        type: 'post',
        carousel: item.carousel === true,
        audience: item.audience,
        privacyLabels: item.privacyLabels,
        video: false,
        image: item.thumbUrl,
        pinned: Boolean(item.pinned),
        pinnedAt: item.pinnedAt ?? null,
        createdAt: item.createdAt,
      });
    }
    if (isMe) {
      for (const post of myPosts) {
        if (seen.has(post.id) || hidden.has(post.id) || !hasPhoto(post.media)) continue;
        const mapped = mapProfilePost(post);
        add({
          key: `post-${post.id}`,
          id: post.id,
          type: 'post',
          carousel: (post.media?.length ?? 1) > 1,
          video: false,
          image: post.media?.length ? profileGridThumbnail(mapped) : post.image,
          pinned: false,
          pinnedAt: null,
          createdAt: post.createdAt ? String(post.createdAt) : undefined,
        });
      }
    }
    return result;
  })();
  // Pinned photos first, newest pin first; after an unpin the post returns to
  // its usual newest-first position. Visitors already receive this order.
  const orderedPostTiles: GridItem[] = (
    isMe ? orderProfileItems(postTiles, pinOverrides, recentPinIds) : postTiles
  ).map((item) => ({
    ...item,
    pinned: isMe ? (pinOverrides[item.id] ?? Boolean(item.pinned)) : Boolean(item.pinned),
  }));

  const reelTiles: GridItem[] = (tab === 'reels' ? myReels : []).map((reel) => ({
    key: `reel-${reel.id}`,
    id: reel.id,
    type: 'reel' as const,
    image: reel.image,
    videoUrl: reel.videoUrl,
    views: reel.views,
    pinned: reel.pinned,
    pinnedAt: reel.pinnedAt ?? null,
    createdAt: reel.createdAt,
  }));

  // The server is the source of truth for tag approval and privacy.
  const gridItems: GridItem[] =
    tab === 'reels'
      ? reelTiles
      : tab === 'tagged'
        ? taggedLoaded && taggedTiles.length
          ? taggedTiles.filter((tile) => !hiddenTagged.includes(tile.id))
          : taggedLoaded
            ? []
            : []
        : tab === 'reposts'
          ? repostLoaded ? repostTiles : []
          : orderedPostTiles;

  const hiddenGridPosts = new Set([...hiddenFeedIds, ...pendingDeletions]);
  const availableGridItems = gridItems.filter((item) => item.type === 'reel' || !hiddenGridPosts.has(item.id));
  const pinnedPostIds = orderedPostTiles.filter((item) => item.pinned && !hiddenGridPosts.has(item.id)).map((item) => item.id);
  const pinnedReelIds = myReels.filter((reel) => reel.pinned).map((reel) => reel.id);

  const gridError = gridQuery.isError || (!gridEnabled && profileQuery.isError);
  const gridEmptyText =
    tab === 'reels'
      ? profileReelsLoading
        ? 'Loading reels…'
        : profileReelsError
          ? 'Could not load reels. Try again later.'
          : 'No reels yet'
      : tab === 'tagged'
        ? 'No tagged posts yet'
        : tab === 'reposts'
          ? repostLoading ? 'Loading reposts…' : 'No reposts yet'
          : gridError
          ? 'Could not load photos. Try again later.'
          : 'No photos yet';
  const visibleGridItems = tab === 'posts' ? availableGridItems : availableGridItems.slice(0, visibleGridCount);

  const loadNextGridPage = () => {
    if (tab !== 'posts') {
      setVisibleGridCount((current) => Math.min(current + GRID_PAGE_SIZE, gridItems.length));
      return;
    }
    if (!gridEnabled || gridQuery.isFetchingNextPage || !gridQuery.hasNextPage) return;
    void gridQuery.fetchNextPage();
  };

  /** Full row for one grid tile; cached after the first fetch. */
  const resolvePostById = async (id: string): Promise<FeedPost | null> => {
    const cached = viewerPostCache.current[id];
    if (cached) return cached;
    // A tile from the server grid always reads the current post row, so a
    // stale local copy or an old media URL can never reach the viewer.
    const serverTile = slimGridItems.some((item) => item.id === id);
    if (serverTile) {
      const fetched = await fetchPostById(id).catch(() => null);
      if (fetched) {
        viewerPostCache.current[id] = fetched;
        return fetched;
      }
    }
    const taggedPost = taggedFeed.find((entry) => entry.id === id);
    if (taggedPost && !hiddenTagged.includes(id)) {
      viewerPostCache.current[id] = taggedPost;
      return taggedPost;
    }
    const repostPost = repostFeed.find((entry) => entry.id === id);
    if (repostPost) {
      viewerPostCache.current[id] = repostPost;
      return repostPost;
    }
    const storedPost = posts.find((entry) => entry.id === id);
    if (storedPost) {
      const owner = findStoredAccount(users, storedPost.username);
      const full = mapProfilePost(storedPost, {
        author: owner
          ? { id: owner.id, avatar: owner.avatar, isVerified: Boolean(owner.isVerified) }
          : undefined,
      });
      viewerPostCache.current[id] = full;
      return full;
    }
    if (publishedPost?.id === id) {
      viewerPostCache.current[id] = publishedPost;
      return publishedPost;
    }
    const fetched = await fetchPostById(id).catch(() => null);
    if (fetched) viewerPostCache.current[id] = fetched;
    return fetched;
  };

  const viewerPosts = viewerPostIds
    .map((id) => viewerPostMap[id])
    .filter((post): post is FeedPost => Boolean(post));
  const viewerIndex = viewerStartId ? viewerPosts.findIndex((post) => post.id === viewerStartId) : -1;

  // While the viewer is open, fetch new grid pages into the same profile order.
  syncViewerGridRef.current = () => {
    if (!viewerOpen || tab !== 'posts') return;
    const ids = visibleGridItems.filter((item) => item.type === 'post').map((item) => item.id);
    if (!ids.length) return;
    const missing = ids.filter((id) => !viewerPostMap[id]);
    if (!missing.length) {
      setViewerPostIds((previous) =>
        previous.length === ids.length && previous.every((id, index) => id === ids[index])
          ? previous
          : ids
      );
      return;
    }
    void Promise.all(missing.map(async (id) => ({ id, post: await resolvePostById(id) }))).then((rows) => {
      if (!viewerOpen) return;
      const additions: Record<string, FeedPost> = {};
      for (const row of rows) if (row.post) additions[row.id] = row.post;
      setViewerPostMap((previous) => ({ ...previous, ...additions }));
      setViewerPostIds(ids);
    });
  };

  // Tile tap: load every post of this profile in grid order, then open the
  // in-profile viewer on the tapped tile. Remote rows are fetched once by id.
  const openGridPost = (postId: string) => {
    if (viewerLoadingPostId === postId) return;
    const gridIds = visibleGridItems.filter((item) => item.type === 'post').map((item) => item.id);
    const orderedIds = gridIds.includes(postId) ? gridIds : [postId, ...gridIds];
    setViewerLoadingPostId(postId);
    void Promise.all(orderedIds.map(async (id) => ({ id, post: await resolvePostById(id) })))
      .then((rows) => {
        const map: Record<string, FeedPost> = {};
        const foundIds: string[] = [];
        for (const row of rows) {
          if (!row.post) continue;
          map[row.id] = row.post;
          foundIds.push(row.id);
        }
        if (!map[postId]) {
          show('Could not open that post. Try again.');
          return;
        }
        setViewerPostIds(foundIds);
        setViewerPostMap(map);
        setViewerStartId(postId);
        setViewerOpen(true);
      })
      .catch(() => show('Could not open that post. Try again.'))
      .finally(() => setViewerLoadingPostId((current) => (current === postId ? null : current)));
  };

  /** Optimistic pin/unpin with server rollback and a caller-visible message. */
  const togglePin = async (postId: string, desired: boolean): Promise<{ ok: boolean; message?: string }> => {
    if (!isMe) return { ok: false, message: 'Only you can pin posts on your profile.' };
    const effectivePinnedIds = new Set<string>([
      ...orderedPostTiles.filter((item) => item.pinned).map((item) => item.id),
      ...myReels.filter((reel) => reel.pinned).map((reel) => reel.id),
    ]);
    if (effectivePinnedIds.has(postId) === desired) return { ok: true };
    if (desired && effectivePinnedIds.size >= MAX_PROFILE_PINS) {
      return { ok: false, message: 'You can pin up to 3 posts. Unpin one first.' };
    }
    const beforeOverride = pinOverrides[postId];
    const beforeRecent = recentPinIds;
    setPinOverrides((previous) => ({ ...previous, [postId]: desired }));
    setRecentPinIds((previous) =>
      desired ? [postId, ...previous.filter((id) => id !== postId)] : previous.filter((id) => id !== postId)
    );
    try {
      const result = await setPostPinned(postId, desired);
      const nextPinned = result.pinned;
      const nextPinnedAt = result.pinnedAt ?? null;
      queryClient.setQueriesData<InfiniteData<ProfileGridPage>>({ queryKey: ['profile-posts'] }, (old) => {
        if (!old?.pages) return old;
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            items: page.items.map((item) =>
              item.id === postId ? { ...item, pinned: nextPinned, pinnedAt: nextPinnedAt } : item
            ),
          })),
        };
      });
      useReelsStore.setState((state) => ({
        reels: state.reels.map((reel) =>
          reel.id === postId ? { ...reel, pinned: nextPinned, pinnedAt: nextPinnedAt } : reel
        ),
      }));
      if (nextPinned !== desired) {
        setPinOverrides((previous) => ({ ...previous, [postId]: nextPinned }));
        if (!nextPinned) setRecentPinIds((previous) => previous.filter((id) => id !== postId));
      }
      return { ok: true };
    } catch (error) {
      // Roll back the optimistic grid order and badge.
      setPinOverrides((previous) => {
        const next = { ...previous };
        if (beforeOverride === undefined) delete next[postId];
        else next[postId] = beforeOverride;
        return next;
      });
      setRecentPinIds(beforeRecent);
      const message =
        error instanceof ApiError && error.code === 'pin_limit'
          ? 'You can pin up to 3 posts. Unpin one first.'
          : error instanceof ApiError && error.code === 'private_post'
            ? 'Only public posts can be pinned to your profile.'
            : error instanceof ApiError && error.code === 'private_account'
              ? 'Make your account public before pinning posts.'
              : 'Could not update pin. Try again.';
      return { ok: false, message };
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView
        ref={scrollRef}
        // The tabs stay sticky; the Upcoming Live card adds one child before
        // them only on your own profile.
        stickyHeaderIndices={[isMe && nextLive ? 2 : 1]}
        contentContainerStyle={{ paddingBottom: 48, width: '100%', maxWidth: contentMax, alignSelf: 'center' }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={theme.textMuted}
            colors={[theme.accent]}
            progressBackgroundColor={theme.surface}
          />
        }
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={250}
        onScroll={({ nativeEvent }) => {
          const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
          if (contentOffset.y + layoutMeasurement.height >= contentSize.height - PROFILE_PREFETCH_THRESHOLD_PX) {
            loadNextGridPage();
          }
        }}>
        {/* Child 0: banner + header, wrapped so the sticky tab index holds. */}
        <View>
        {isMe ? <RestrictedBanner /> : null}
        {isMe && account.isPrivate ? (
          <Pressable
            onPress={() => go('/settings/privacy')}
            style={[styles.privateBanner, { backgroundColor: theme.surface, borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel="Your account is private. Change to public">
            <Ionicons name="lock-closed" size={15} color={theme.text} />
            <Text style={[styles.privateBannerText, { color: theme.text }]} numberOfLines={1}>
              Your account is private
            </Text>
            <Text style={[styles.privateBannerLink, { color: theme.accent }]}>Change to Public</Text>
          </Pressable>
        ) : null}
        <ProfileHeader
          username={account.username}
          accountOverride={account}
          profile={profileData}
          avatarOverride={avatarOverride}
          postCount={
            typeof profileData?.postsCount === 'number'
              ? profileData.postsCount
              : profileQuery.isError
                ? postTiles.length
                : undefined
          }
          onBack={() => goBack('/home')}
          onAccountMenu={() => (isMe ? setAccountSheet(true) : setSafetySheet(true))}
          onBellPress={() => {
            const next = usePostNotificationsStore.getState().toggle(account.username);
            show(
              next
                ? `Post notifications on for @${account.username}`
                : `Post notifications off for @${account.username}`
            );
          }}
          notificationsOn={notificationsOn}
          onFollowingMenu={() => setFollowSheet(true)}
          onSuggestedPress={() => go(`/profile/${account.username}/suggested`)}
          onLive={() => {
            if (!guardRestrictedAction('live')) return;
            go('/live/go');
          }}
          onSettings={() => go('/settings')}
          onAvatarPress={openAvatar}
          onPostsPress={openPosts}
          onFollowersPress={() => go(`/profile/${account.username}/followers`)}
          onFollowingPress={() => go(`/profile/${account.username}/following`)}
          onEditProfile={() => go(`/profile/${account.username}/edit`)}
          onShareProfile={() => setShareSheet(true)}
          onFollowPress={() => {
            if (!guardRestrictedAction('follow')) return;
            lightHaptic();
            const result = useFollowStore.getState().followUser(account.username);
            if (result === 'requested') show('Follow request sent');
            if (result === 'following') show(`Following @${account.username}`);
          }}
          onMessagePress={() => go(`/direct/${account.username}`)}
          onLinksPress={() => go(`/profile/${account.username}/links`)}
          onHighlightPress={(highlightId) => go(`/profile/${account.username}/highlight/${highlightId}`)}
          onHighlightLongPress={(highlight, reload) => setHighlightSheet({ ...highlight, reload })}
          onNewHighlight={() => go(`/profile/${account.username}/highlight/create`)}
        />
        {isMe && hasModeratorAccess ? (
          <Pressable
            onPress={() => go('/moderator')}
            accessibilityRole="button"
            accessibilityLabel="Open Moderator Center"
            style={[styles.moderatorBanner, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Ionicons name="shield-checkmark" size={20} color={theme.accent} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.moderatorBannerTitle, { color: theme.text }]}>Moderator Center</Text>
              <Text style={[styles.moderatorBannerSubtitle, { color: theme.textMuted }]}>Manage reports, account safety and moderation</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
          </Pressable>
        ) : null}
        {/* Under the bio, only on another account: people similar to this
            profile. See All opens /profile/:username/suggested. */}
        {!isMe ? (
          <SuggestedSection variant="profile" username={account.username} />
        ) : null}
        </View>

        {/* Upcoming Live: only on your own profile, and only when a reminder
            exists. A tap goes to Go live with the title already filled. */}
        {isMe && nextLive ? (
          <Pressable
            onPress={() => go('/live/schedule')}
            accessibilityRole="button"
            accessibilityLabel="Upcoming live"
            style={[styles.upcomingCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.upcomingIcon}>
              <Ionicons name="videocam" size={18} color="#FFFFFF" />
            </View>
            <View style={styles.upcomingBody}>
              <Text style={[styles.upcomingTitle, { color: theme.text }]} numberOfLines={1}>
                Upcoming Live · {nextLive.title}
              </Text>
              <Text style={[styles.upcomingMeta, { color: theme.textMuted }]} numberOfLines={1}>
                {formatScheduleTime(nextLive.startsAt)}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
          </Pressable>
        ) : null}

        {/* Child 1: sticky tabs */}
        <ProfileTabs active={tab} onChange={changeTab} />

        {/* Tagged tab follows the Instagram reference: a quiet helper line above square thumbnails. */}
        {tab === 'tagged' ? (
          <Text style={[styles.taggedDescription, { color: theme.textMuted }]}>Photos and videos you’re tagged in</Text>
        ) : null}
        {tab === 'reposts' ? (
          <Text style={[styles.taggedDescription, { color: theme.textMuted }]}>Posts you have reposted</Text>
        ) : null}

        {/* Child 2: grid */}
        <ProfileGrid
          items={visibleGridItems}
          emptyText={gridEmptyText}
          emptyIcon={
            tab === 'reels'
              ? 'videocam-outline'
              : tab === 'tagged'
                ? 'pricetag-outline'
                : tab === 'reposts'
                  ? 'repeat'
                  : 'images-outline'
          }
          loading={(tab === 'posts' && gridLoading) || (tab === 'tagged' && taggedLoading) || (tab === 'reels' && profileReelsLoading) || (tab === 'reposts' && repostLoading)}
          tagged={tab === 'tagged'}
          reels={tab === 'reels'}
          emptyDescription={tab === 'tagged' ? 'When someone tags you in a photo or video, it will show here.' : undefined}
          emptyActionLabel={tab === 'posts' && gridError ? 'Try again' : undefined}
          onEmptyAction={tab === 'posts' && gridError ? retryFailedProfile : undefined}
          onPressPost={openGridPost}
          onPressReel={(reelId) => {
            // Open inside the profile: swipes only through this account's
            // reels and Back returns to the same Reels grid position.
            setReelsViewerStartId(reelId);
            setReelsViewerOpen(true);
          }}
          onLongPressItem={
            isMe && (tab === 'posts' || tab === 'reels')
              ? (item) => setPinSheetItem(item)
              : undefined
          }
        />
      </ScrollView>

      {/* Another account: safety actions. Red stays at the bottom so a thumb
          does not land on Block by accident. */}
      <Sheet
        visible={safetySheet}
        onClose={() => setSafetySheet(false)}
        title={`@${account.username}`}>
        <ListRow
          title="Report"
          icon="alert-circle-outline"
          onPress={() => {
            setSafetySheet(false);
            go(`/report/user/${account.username}`);
          }}
        />
        <ListRow
          title="Block"
          icon="ban-outline"
          destructive
          onPress={() => void blockAccount()}
        />
        <ListRow
          title="Copy Profile URL"
          icon="link-outline"
          onPress={() => void copyProfileLink()}
        />
        <ListRow
          title="Share Profile"
          icon="share-outline"
          onPress={() => {
            setSafetySheet(false);
            setShareSheet(true);
          }}
        />
        <ListRow
          title="About this account"
          icon="information-circle-outline"
          onPress={() => {
            setSafetySheet(false);
            setAboutSheet(true);
          }}
        />
        <ListRow
          title="Send message"
          icon="chatbubble-ellipses-outline"
          onPress={() => {
            setSafetySheet(false);
            go(`/direct/${account.username}`);
          }}
        />
        <ListRow
          title="QR code"
          icon="qr-code-outline"
          onPress={() => {
            setSafetySheet(false);
            setQrOpen(true);
          }}
        />
        <View style={styles.sheetGap} />
        <ListRow
          title={restricted.includes(account.username) ? 'Unrestrict' : 'Restrict'}
          subtitle={
            restricted.includes(account.username)
              ? 'Their comments show again'
              : 'Their comments wait for your approval'
          }
          icon="alert-circle-outline"
          onPress={restrictAccount}
        />
        <ListRow title="Cancel" onPress={() => setSafetySheet(false)} />
      </Sheet>

      {/* Following options: the grey "Following" button opens this. */}
      <Sheet visible={followSheet} onClose={() => setFollowSheet(false)} title={`@${account.username}`}>
        <ListRow
          title="Unfollow"
          subtitle="They lose your follow"
          icon="person-remove-outline"
          destructive
          onPress={() => {
            setFollowSheet(false);
            useFollowStore.getState().unfollowUser(account.username);
            show(`Unfollowed @${account.username}`);
          }}
        />
        <ListRow
          title={mutedFor(account.username) ? 'Mute settings' : 'Mute'}
          subtitle="Hide their stories and posts without unfollowing"
          icon="notifications-off-outline"
          onPress={() => {
            setFollowSheet(false);
            setMuteSheetOpen(true);
          }}
        />
        <ListRow
          title={closeFriendList.includes(account.username) ? 'Remove from Close Friends' : 'Add to Close Friends'}
          subtitle="Their stories show the green ring"
          icon="star-outline"
          onPress={async () => {
            setFollowSheet(false);
            const friends = useCloseFriendsStore.getState();
            if (closeFriendList.includes(account.username)) {
              const removed = await friends.removeCloseFriend(account.username);
              show(removed ? `Removed @${account.username} from Close Friends` : 'Could not update Close Friends. Try again.');
              return;
            }
            const result = await friends.addCloseFriend(account.username);
            if (result === 'added') show(`@${account.username} is a Close Friend`);
            if (result === 'not_following') show('Follow this account first');
            if (result === 'failed') show('Could not update Close Friends. Try again.');
          }}
        />
        <ListRow title="Cancel" onPress={() => setFollowSheet(false)} />
      </Sheet>

      {/* About this account: the facts this device knows, nothing private. */}
      <Sheet visible={aboutSheet} onClose={() => setAboutSheet(false)} title="About this account">
        <View style={styles.aboutRow}>
          <Text style={[styles.aboutLabel, { color: theme.textMuted }]}>Username</Text>
          <Text style={[styles.aboutValue, { color: theme.text }]}>@{account.username}</Text>
        </View>
        <View style={styles.aboutRow}>
          <Text style={[styles.aboutLabel, { color: theme.textMuted }]}>Name</Text>
          <Text style={[styles.aboutValue, { color: theme.text }]}>{account.displayName}</Text>
        </View>
        <View style={styles.aboutRow}>
          <Text style={[styles.aboutLabel, { color: theme.textMuted }]}>Posts</Text>
          <Text style={[styles.aboutValue, { color: theme.text }]}>{myPosts.length}</Text>
        </View>
        <View style={styles.aboutRow}>
          <Text style={[styles.aboutLabel, { color: theme.textMuted }]}>Account type</Text>
          <Text style={[styles.aboutValue, { color: theme.text }]}>
            {account.isPrivate ? 'Private' : 'Public'}{account.isVerified ? ' · Verified' : ''}
          </Text>
        </View>
        <View style={styles.aboutRow}>
          <Text style={[styles.aboutLabel, { color: theme.textMuted }]}>Date joined</Text>
          <Text style={[styles.aboutValue, { color: theme.text }]}>Not shared</Text>
        </View>
        <View style={styles.aboutRow}>
          <Text style={[styles.aboutLabel, { color: theme.textMuted }]}>Country</Text>
          <Text style={[styles.aboutValue, { color: theme.text }]}>Not shared</Text>
        </View>
        <View style={styles.aboutRow}>
          <Text style={[styles.aboutLabel, { color: theme.textMuted }]}>Former usernames</Text>
          <Text style={[styles.aboutValue, { color: theme.text }]}>None</Text>
        </View>
        <ListRow title="Close" onPress={() => setAboutSheet(false)} />
      </Sheet>

      {/* Instagram-style profile photo preview for accounts without an active story. */}
      <Modal
        visible={avatarPhotoOpen}
        transparent
        animationType="fade"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setAvatarPhotoOpen(false)}>
        <View style={styles.photoViewer}>
          <BlurView
            intensity={65}
            tint="dark"
            experimentalBlurMethod="dimezisBlurView"
            style={StyleSheet.absoluteFill}
          />
          <View pointerEvents="none" style={styles.photoViewerScrim} />
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setAvatarPhotoOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close profile photo preview"
          />
          <Image
            source={{ uri: account.avatar }}
            style={styles.photoViewerImage}
            resizeMode="cover"
            accessibilityLabel={`@${account.username} profile picture`}
          />
        </View>
      </Modal>

      {/* Mute: one sheet with the four Instagram choices. */}
      <Sheet
        visible={muteSheetOpen}
        onClose={() => setMuteSheetOpen(false)}
        title={`Mute @${account.username}`}>
        <ListRow
          title="Mute Stories"
          subtitle="Their ring leaves your Stories row"
          icon="albums-outline"
          onPress={() => {
            muteUser(account.username, { muteStory: true });
            setMuteSheetOpen(false);
            show(`Muted @${account.username}'s stories`);
          }}
        />
        <ListRow
          title="Mute Posts"
          subtitle="Their posts leave your feed"
          icon="grid-outline"
          onPress={() => {
            muteUser(account.username, { mutePosts: true });
            setMuteSheetOpen(false);
            show(`Muted @${account.username}'s posts`);
          }}
        />
        <ListRow
          title="Mute Notes"
          subtitle="Their notes leave the DM row"
          icon="chatbox-ellipses-outline"
          onPress={() => {
            muteUser(account.username, { muteNotes: true });
            setMuteSheetOpen(false);
            show(`Muted @${account.username}'s notes`);
          }}
        />
        <ListRow
          title="Mute All"
          subtitle="Stories, posts and notes"
          icon="notifications-off-outline"
          onPress={() => {
            muteUser(account.username);
            setMuteSheetOpen(false);
            show(`Muted @${account.username}`);
          }}
        />
        <ListRow
          title="Mute settings"
          subtitle="Messages and broadcast channel"
          icon="options-outline"
          onPress={() => {
            setMuteSheetOpen(false);
            go(`/profile/${account.username}/mute`);
          }}
        />
        <ListRow title="Cancel" onPress={() => setMuteSheetOpen(false)} />
      </Sheet>

      {/* Account menu: switch, add, log out */}
      <Sheet visible={accountSheet} onClose={() => setAccountSheet(false)} title={account.username}>
        <ListRow
          title="Switch account"
          subtitle="Open another profile"
          icon="swap-horizontal-outline"
          onPress={() => {
            setAccountSheet(false);
            setSwitchSheet(true);
          }}
        />
        <ListRow
          title="Add account"
          icon="person-add-outline"
          onPress={() => {
            setAccountSheet(false);
            go('/login');
          }}
        />
        <ListRow title="Log out" destructive icon="log-out-outline" onPress={confirmLogOut} />
      </Sheet>

      <Sheet visible={switchSheet} onClose={() => setSwitchSheet(false)} title="Switch account">
        {Object.keys(users).map((handle) => (
          <ListRow
            key={handle}
            title={handle}
            subtitle={users[handle].displayName}
            onPress={() => {
              setSwitchSheet(false);
              go(`/profile/${handle}`);
            }}
            right={
              handle === me ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : undefined
            }
          />
        ))}
      </Sheet>

      {/* QR code: a real code that opens this profile. */}
      {account ? (
        <ProfileQrSheet
          visible={qrOpen}
          username={account.username}
          displayName={account.displayName}
          avatar={account.avatar}
          bio={account.bio}
          link={generateProfileLink(account.username)}
          onClose={() => setQrOpen(false)}
          onNotice={show}
        />
      ) : null}

      {/* Share profile: the same dark sheet a post uses. */}
      <ShareSheet
        visible={shareSheet && Boolean(account)}
        onClose={() => setShareSheet(false)}
        people={Object.keys(users)
          .filter((username) => username !== me)
          .map((username) => ({
            username,
            name: users[username]?.displayName,
            avatar: users[username]?.avatar,
          }))}
        onSendTo={(username) => {
          if (!account) return;
          const dm = useDmStore.getState();
          const message = `Follow @${account.username} on Esogram\n${generateProfileLink(account.username)}`;
          const threadId = dm.ensureThreadWith(username);
          if (!threadId) return;
          dm.send(threadId, { kind: 'text', text: message });
        }}
        onAddToStory={() => {
          if (!account) return;
          setShareSheet(false);
          go(`/create/story?username=${account.username}`);
        }}
        onShare={() => void shareProfile()}
        onCopyLink={() => void copyProfileLink()}
      />

      {/* Long press a highlight */}
      <Sheet
        visible={highlightSheet !== null}
        onClose={() => setHighlightSheet(null)}
        title={highlightSheet?.title}>
        {highlightSheet ? (
          <>
            <ListRow
              title="Edit highlight"
              icon="create-outline"
              onPress={() => {
                const target = highlightSheet.id;
                setHighlightSheet(null);
                go(`/profile/${account.username}/highlight/edit/${target}`);
              }}
            />
            <ListRow
              title="Delete highlight"
              destructive
              icon="trash-outline"
              onPress={() => {
                const { id: target, reload } = highlightSheet;
                setHighlightSheet(null);
                Alert.alert('Delete highlight?', 'The stories inside it stay in your archive.', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: () => {
                      void useHighlightDeletionStore.getState().remove(target).then((deleted) => {
                        if (deleted) reload();
                        else showDeleteError('highlight');
                      });
                    },
                  },
                ]);
              }}
            />
            <ListRow
              title="Share highlight"
              icon="share-outline"
              onPress={() => highlightSheet && void shareHighlight(highlightSheet)}
            />
            <ListRow
              title="Open link-in-bio page"
              icon="link-outline"
              onPress={() => {
                setHighlightSheet(null);
                go(`/profile/${account.username}/links`);
              }}
            />
            <PrimaryButton
              label="Copy link"
              variant="ghost"
              onPress={async () => {
                await Clipboard.setStringAsync(generateLinkInBioLink(account.username));
                setHighlightSheet(null);
                show('Link copied');
              }}
            />
          </>
        ) : null}
      </Sheet>

      {/*
        * A tap on a grid photo opens the posts viewer. Every post is the card
        * the home feed draws, in this profile's grid order. The viewer is a
        * modal over the profile, so Back keeps the tab and scroll position.
        */}
      <Modal
        visible={viewerOpen && viewerIndex >= 0}
        animationType="slide"
        onRequestClose={closeViewer}>
        {viewerOpen && viewerIndex >= 0 ? (
          <PostsViewer
            key={`${username}-${tab}-${viewerStartId}`}
            posts={viewerPosts}
            startIndex={viewerIndex}
            onClose={closeViewer}
            onEndReached={tab === 'posts' ? loadNextGridPage : undefined}
            onDelete={(post) => void deleteProfilePost(post)}
            pinnedIds={tab === 'posts' && isMe ? pinnedPostIds : []}
            onTogglePin={tab === 'posts' && isMe ? togglePin : undefined}
            loading={tab === 'posts' && gridQuery.isFetchingNextPage}
            title={tab === 'tagged' ? 'Tagged' : 'Posts'}
            username={username}
            onBeforeLeave={suspendViewerForRoute}
            tagged={tab === 'tagged'}
          />
        ) : null}
      </Modal>

      {/* Profile Reels viewer: only this account's reels, no ads, no global feed. */}
      <Modal
        visible={reelsViewerOpen && Boolean(reelsViewerStartId)}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={closeReelsViewer}>
        {reelsViewerStartId ? (
          <>
            <StatusBar style="light" />
            <ReelFeed
              key={`${account.username}-reels-${reelsViewerStartId}`}
              initialReelId={reelsViewerStartId}
              profileUsername={account.username}
              profileReelOrder={myReelOrder}
              profilePinnedIds={pinnedReelIds}
              onTogglePinProfile={isMe ? togglePin : undefined}
              onExit={closeReelsViewer}
              onBeforeLeave={suspendReelsForRoute}
            />
          </>
        ) : null}
      </Modal>

      {/* Own profile grid: long-press a photo or reel shows Pin / Unpin. */}
      <Sheet
        visible={pinSheetItem !== null}
        onClose={() => setPinSheetItem(null)}
        title={pinSheetItem?.type === 'reel' ? 'Reel options' : 'Post options'}>
        {pinSheetItem ? (
          <>
            <ListRow
              title={pinSheetItem.pinned ? 'Unpin from profile' : 'Pin to profile'}
              subtitle={pinSheetItem.pinned ? 'Return it to its normal place in the grid' : 'Keep it first on your profile grid'}
              icon="pin-outline"
              onPress={() => {
                const item = pinSheetItem;
                setPinSheetItem(null);
                void togglePin(item.id, !item.pinned).then((result) => {
                  if (!result.ok) show(result.message ?? 'Could not update pin. Try again.');
                  else show(item.pinned ? 'Unpinned from profile' : 'Pinned to profile');
                });
              }}
            />
            <ListRow title="Cancel" onPress={() => setPinSheetItem(null)} />
          </>
        ) : null}
      </Sheet>

      <Notice message={giftToast || notice} icon={giftToast ? 'gift' : undefined} />

      {/* One confirmation for every Block entry point on a profile. */}
      <BlockConfirmSheet
        visible={blockSheetOpen}
        username={account.username}
        onClose={() => setBlockSheetOpen(false)}
        onBlocked={() => {
          show(`@${account.username} blocked`);
          goBack('/home');
        }}
      />

      {/* Bottom banner: the profile is a banner screen, Live and Reels are not. */}

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  taggedDescription: { textAlign: 'center', fontSize: 14, paddingTop: 13, paddingBottom: 12 },
  moderatorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
  },
  moderatorBannerTitle: { fontFamily: fonts2026.sansHeadline, fontSize: 14 },
  moderatorBannerSubtitle: { fontSize: 11, marginTop: 3 },
  privateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginHorizontal: 16,
    marginTop: 4,
    marginBottom: 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  privateBannerText: { flex: 1, fontSize: 13, fontWeight: '600' },
  privateBannerLink: { fontFamily: fonts2026.sansBold, fontSize: 13 },
  blockedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 4,
  },
  blockedBack: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  blockedHeaderTitle: { flex: 1, textAlign: 'center', fontFamily: fonts2026.sansBold, fontSize: 17 },
  blockedBody: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 28 },
  blockedAvatar: { width: 96, height: 96, borderRadius: 48 },
  blockedTitle: { fontFamily: fonts2026.sansHeadline, fontSize: 22 },
  blockedText: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  blockedLink: { paddingVertical: 8 },
  blockedLinkText: { fontFamily: fonts2026.sansBold, fontSize: 14 },

  screen: { flex: 1 },
  upcomingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  upcomingIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#ED4956',
    alignItems: 'center',
    justifyContent: 'center',
  },
  upcomingBody: { flex: 1, minWidth: 0 },
  upcomingTitle: { fontFamily: fonts2026.sansBold, fontSize: 14 },
  upcomingMeta: { fontSize: 12, marginTop: 2 },
  sharePreview: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  shareAvatar: { width: 48, height: 48, borderRadius: 24 },
  sharePreviewText: { flex: 1 },
  shareName: { fontFamily: fonts2026.sansBold, fontSize: 15 },
  shareHandle: { fontSize: 12, marginTop: 2 },
  sheetGap: { height: 8 },
  aboutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 44,
    paddingHorizontal: 16,
  },
  aboutLabel: { fontSize: 14 },
  aboutValue: { fontSize: 14, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  photoViewer: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photoViewerScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0, 0, 0, 0.18)' },
  photoViewerImage: {
    width: 250,
    height: 250,
    maxWidth: '72%',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 32 },
  missingTitle: { fontFamily: fonts2026.sansBold, fontSize: 20 },
  missingText: { fontSize: 14, marginBottom: 12 },
});
