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
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Modal, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { lightHaptic } from '@/lib/haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { type HighlightSummary } from '@/lib/highlightApi';
import { useHighlightDeletionStore } from '@/store/highlightDeletionStore';
import { showDeleteError } from '@/utils/deleteError';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { AdBanner } from '@/components/ads/AdBanner';
import { apiRequest, deletePost, fetchProfilePostsPage, type UserPostTile } from '@/lib/api';
import { loadProfileReels } from '@/lib/media/profileReels';
import { refreshOwnBio } from '@/lib/profileBio';
import { peekCachedProfile, readCachedProfile, writeCachedProfile } from '@/lib/profileCache';
import {
  PROFILE_PAGE_SIZE,
  PROFILE_PREFETCH_THRESHOLD_PX,
  appendProfilePage,
  refreshFirstProfilePage,
} from '@/lib/profileFast';
import { prefetchNextProfilePage, takeOrPrefetchProfilePage } from '@/lib/profilePrefetch';
import { savePickedAvatar } from '@/lib/profileAvatar';
import { feedPostFromRow, type FeedPost, type PostRow } from '@/lib/feed';
import { profileGridThumbnail } from '@/lib/profileGrid';
import { fetchPostTags, fetchTaggedPosts } from '@/lib/tagApi';
import type { Tag } from '@/lib/mockTags';
import { useTagStore } from '@/store/tagStore';
import { useTagHideStore } from '@/store/tagHideStore';
import { useReelsStore } from '@/store/reelsStore';
import { mapProfilePost, useFeedStore } from '@/store/feedStore';
import type { ProfileUser } from '@/lib/profileData';
import { ShareSheet } from '@/components/share/ShareSheet';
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
import { removePostEverywhere } from '@/lib/postRemoval';
import { ProfileHeader } from '@/components/ProfileHeader';
import { RestrictedBanner } from '@/components/suspended/RestrictedBanner';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { openCreateCamera } from '@/src/navigation/createFlow';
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
import { SuggestedSection } from '@/components/suggested/SuggestedSection';
import { ListRow, Notice, PrimaryButton, Sheet, useNotice } from '@/components/profile/ui';
import { fonts2026 } from '@/src/theme/fonts2026';

// Fast profile: 12 tiles per page, with the next page prefetched ahead.
const GRID_PAGE_SIZE = PROFILE_PAGE_SIZE;

/** A bundled asset, a number or a remote object; the grid only needs a URL. */
function sourceUri(source: unknown): string {
  if (typeof source === 'string') return source;
  if (typeof source === 'object' && source !== null && 'uri' in source) {
    return String((source as { uri?: string }).uri ?? '');
  }
  return '';
}

export function ProfileScreen() {
  const params = useLocalSearchParams<{ username?: string; user?: string; tab?: string; publishedPostId?: string }>();
  const router = useRouter();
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
  const username = (typeof requested === 'string' && requested) || me;
  const account: ProfileUser | undefined = users[username];
  const isMe = username === me;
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
    params.tab === 'reels' ? 'reels' : params.tab === 'tagged' ? 'tagged' : 'posts';
  const [tab, setTab] = useState<ProfileTabKey>(initialTab);
  const [visibleGridCount, setVisibleGridCount] = useState(GRID_PAGE_SIZE);
  // Posts tab: the Worker sends GRID_PAGE_SIZE tiles per page, newest first.
  const [profileTiles, setProfileTiles] = useState<UserPostTile[]>([]);
  // The whole rows that came with the tiles. The viewer draws them as the home
  // feed does, so a caption, a like count and a video poster are all real.
  const [profileFeed, setProfileFeed] = useState<FeedPost[]>([]);
  const [profileTotal, setProfileTotal] = useState<{ username: string; count: number } | null>(null);
  const [profileCursor, setProfileCursor] = useState<string | null>(null);
  const [gridLoading, setGridLoading] = useState(false);
  const [gridLoaded, setGridLoaded] = useState(false);
  const [profileReelsLoading, setProfileReelsLoading] = useState(false);
  const [profileReelsError, setProfileReelsError] = useState(false);
  // Tagged tab: other people's posts that carry this account as a tagged
  // person. GET /api/profile/:username/tagged leaves out a removed or hidden tag.
  const [taggedTiles, setTaggedTiles] = useState<GridItem[]>([]);
  const [taggedFeed, setTaggedFeed] = useState<FeedPost[]>([]);
  const [taggedLoading, setTaggedLoading] = useState(false);
  const [taggedLoaded, setTaggedLoaded] = useState(false);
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

  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (isMe && account?.id) {
        void refreshOwnBio(username, account.id, () => active).catch(() => {});
      }
      return () => { active = false; };
    }, [account?.id, isMe, username])
  );

  // Each profile/tab starts with 15 tiles; scrolling reveals the next batch.
  useEffect(() => {
    setVisibleGridCount(GRID_PAGE_SIZE);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [username, tab]);

  // Another profile can be opened while this screen is mounted (`router.push`).
  useFocusEffect(
    useCallback(() => {
      setTab(params.tab === 'reels' ? 'reels' : params.tab === 'tagged' ? 'tagged' : 'posts');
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
      apiRequest('/api/moderation/overview')
        .then(() => { if (active) setHasModeratorAccess(true); })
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
              (post.audience !== 'close_friends' ||
                canSeeCloseFriendsContent(account.username, me))
          )
        : [],
    [account, me, posts]
  );
  // Only this account's Reels: the Worker rows first, then device reels, newest
  // first. Photos and carousel posts never appear on this tab.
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
      }));
    const seen = new Set(fromServer.map((reel) => reel.id));
    const fromDevice = reels
      .filter((reel) => reel.username === name && !seen.has(reel.id) && Boolean(reel.video) && !pendingDeleteIds.includes(reel.id))
      .map((reel) => ({
        id: reel.id,
        views: reel.views ?? 0,
        createdAt: reel.createdAt,
        image: sourceUri(reel.image),
      }));
    return [...fromServer, ...fromDevice].sort(
      (left, right) =>
        new Date(right.createdAt ?? 0).getTime() - new Date(left.createdAt ?? 0).getTime()
    );
  }, [account, reels, storeReels, pendingDeleteIds]);
  // Posts tab: first page from the Worker. When the call fails the device
  // posts stay on screen, so an offline launch still shows something.
  const accountName = account?.username;
  const gridFetchAt = useRef(0);
  useEffect(() => {
    let alive = true;
    setVisibleGridCount(GRID_PAGE_SIZE);
    gridFetchAt.current = Date.now();
    const cached = accountName ? peekCachedProfile(me, accountName) : null;
    setProfileTotal(null);
    setProfileCursor(null);
    if (!accountName) {
      setProfileTiles([]);
      setProfileFeed([]);
      setGridLoaded(false);
      setGridLoading(false);
      return () => {
        alive = false;
      };
    }
    if (cached) {
      // First frame paints from memory: no spinner, no empty flash.
      setProfileTiles(cached.tiles);
      setProfileFeed(cached.posts);
      setProfileCursor(cached.cursor);
      if (cached.total !== null) setProfileTotal({ username: accountName, count: cached.total });
      setGridLoaded(true);
      setGridLoading(false);
    } else {
      setProfileTiles([]);
      setProfileFeed([]);
      setGridLoaded(false);
      setGridLoading(true);
      // Cold start: read the small disk copy before the network answers.
      void readCachedProfile(me, accountName)
        .then((page) => {
          if (!alive || !page) return;
          setProfileTiles(page.tiles);
          setProfileFeed(page.posts);
          setProfileCursor(page.cursor);
          if (page.total !== null) setProfileTotal({ username: accountName, count: page.total });
          setGridLoaded(true);
          setGridLoading(false);
        })
        .catch(() => {});
    }
    // Background refresh: cached tiles stay visible until fresh ones arrive.
    fetchProfilePostsPage(accountName, null, GRID_PAGE_SIZE)
      .then((page) => {
        if (!alive) return;
        const existing = peekCachedProfile(me, accountName);
        const merged = refreshFirstProfilePage(existing, page);
        setProfileTiles(merged.tiles);
        setProfileFeed(merged.posts);
        setProfileCursor(merged.cursor);
        if (page.total !== null) setProfileTotal({ username: accountName, count: page.total });
        setGridLoaded(true);
        const state = useProfileStore.getState();
        const stored = state.users[accountName] ?? state.users[accountName.toLowerCase()] ?? existing?.profile ?? null;
        void writeCachedProfile(me, accountName, {
          tiles: merged.tiles,
          posts: merged.posts,
          cursor: merged.cursor,
          total: page.total ?? existing?.total ?? null,
          profile: stored,
        });
        if (merged.cursor) void prefetchNextProfilePage(accountName, merged.cursor);
      })
      .catch(() => {
        if (alive) setGridLoaded(true);
      })
      .finally(() => {
        if (alive) setGridLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [accountName, publishedPostId, me]);

  // Revisiting a profile later: cached tiles paint at once, then refresh quietly.
  useFocusEffect(
    useCallback(() => {
      if (!accountName) return;
      const cached = peekCachedProfile(me, accountName);
      const last = Math.max(gridFetchAt.current, cached?.savedAt ?? 0);
      if (!cached || Date.now() - last < 15000) return;
      let alive = true;
      gridFetchAt.current = Date.now();
      fetchProfilePostsPage(accountName, null, GRID_PAGE_SIZE)
        .then((page) => {
          if (!alive) return;
          const existing = peekCachedProfile(me, accountName);
          const merged = refreshFirstProfilePage(existing, page);
          setProfileTiles(merged.tiles);
          setProfileFeed(merged.posts);
          setProfileCursor(merged.cursor);
          if (page.total !== null) setProfileTotal({ username: accountName, count: page.total });
          setGridLoaded(true);
          const state = useProfileStore.getState();
          const stored = state.users[accountName] ?? state.users[accountName.toLowerCase()] ?? existing?.profile ?? null;
          void writeCachedProfile(me, accountName, {
            tiles: merged.tiles,
            posts: merged.posts,
            cursor: merged.cursor,
            total: page.total ?? existing?.total ?? null,
            profile: stored,
          });
          if (merged.cursor) void prefetchNextProfilePage(accountName, merged.cursor);
        })
        .catch(() => {});
      return () => {
        alive = false;
      };
    }, [accountName, me])
  );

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
  }, [accountName, loadReels, me, tab]);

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
  }, [taggedFocus, accountName, me, tab]);

  const [accountSheet, setAccountSheet] = useState(false);
  const [safetySheet, setSafetySheet] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [shareSheet, setShareSheet] = useState(false);
  const [highlightSheet, setHighlightSheet] = useState<(HighlightSummary & { reload: () => void }) | null>(null);
  const [switchSheet, setSwitchSheet] = useState(false);
  const [blockSheetOpen, setBlockSheetOpen] = useState(false);
  const [muteSheetOpen, setMuteSheetOpen] = useState(false);
  // A grid photo opens here, on the profile, instead of on the post page.
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const deletingPostIds = useRef(new Set<string>());
  const [pendingDeletions, setPendingDeletions] = useState<string[]>([]);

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

      setViewerIndex(null);
      setPendingDeletions((ids) => [...ids, post.id]);
      try {
        await deletePost(post.id);
        removePostEverywhere(post.id);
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

  const confirmLogOut = () => {
    setAccountSheet(false);
    Alert.alert('Log out?', 'You will need to log in again to use this account.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log Out', style: 'destructive', onPress: () => goReplace('/login') },
    ]);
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

  /*
   * Privacy gate: a private account that you do not follow shows the lock,
   * never the header actions, highlights, tabs or grid. The owner and existing
   * followers skip this branch. An unfollow re-renders and lands here at once.
   */
  const isFollowingAccount = (following[me] ?? []).includes(account.username);
  if (!isMe && account.isPrivate && !isFollowingAccount) {
    return <LockedProfile account={account} />;
  }

  // The Posts tab shows the account's real posts from the Worker, with a post
  // made on this device on top until the next page includes it.
  const postTiles: GridItem[] = (() => {
    // An archived or deleted post leaves the grid at once, not on the next load.
    // Show the acknowledged post while the profile page loads. The page takes
    // over as soon as it contains that ID, without adding a second grid tile.
    const rowsById = new Map(profileFeed.map((post) => [post.id, post]));
    if (publishedPost && !rowsById.has(publishedPost.id)) rowsById.set(publishedPost.id, publishedPost);
    // A video is a Reel: it belongs on the reels tab only, never on the photos
    // grid, even when an older build saved it as a post.
    const isVideo = (id: string, mediaType?: string) =>
      mediaType === 'video' || rowsById.get(id)?.media[0]?.type === 'video';
    const tiles = (publishedPost && !profileTiles.some((tile) => tile.id === publishedPost.id)
      ? [{ id: publishedPost.id, image: profileGridThumbnail(publishedPost) }, ...profileTiles]
      : profileTiles
    ).filter((tile) => !isVideo(tile.id, tile.mediaType));
    const fromServer: GridItem[] = tiles
      .filter((tile) => !hiddenFeedIds.includes(tile.id))
      .map((tile) => {
        const post = rowsById.get(tile.id);
        return {
          key: `post-${tile.id}`,
          id: tile.id,
          type: 'post' as const,
          carousel: (post?.media.length ?? 1) > 1,
          video: post?.media[0]?.type === 'video',
          sensitive: post?.sensitive,
          image: tile.image,
        };
      });
    const known = new Set(rowsById.keys());
    // Older clients added a local cover when they missed the server's response.
    // Match only the exact uploaded URL; separate uploads have their own keys.
    const serverCovers = new Set([...rowsById.values()].map((post) => post.media[0]?.url));
    const fromDevice: GridItem[] = myPosts
      .filter((post) => post.media?.[0]?.type !== 'video' && !hiddenFeedIds.includes(post.id) && !known.has(post.id) && (post.media?.length || !serverCovers.has(post.image)))
      .map((post) => ({
        key: `post-${post.id}`,
        id: post.id,
        type: 'post' as const,
        carousel: (post.media?.length ?? 1) > 1,
        video: post.media?.[0]?.type === 'video',
        image: post.media?.length ? profileGridThumbnail(mapProfilePost(post)) : post.image,
      }));
    return [...fromServer, ...fromDevice];
  })();

  // The server is the source of truth for tag approval and privacy.
  const gridItems: GridItem[] =
    tab === 'reels'
      ? myReels.map((reel) => ({
          key: `reel-${reel.id}`,
          id: reel.id,
          type: 'reel' as const,
          image: reel.image,
          views: reel.views,
          username: account.username,
          createdAt: reel.createdAt,
        }))
      : tab === 'tagged'
        ? taggedLoaded && taggedTiles.length
          ? taggedTiles.filter((tile) => !hiddenTagged.includes(tile.id))
          : taggedLoaded
            ? []
            : []
        : postTiles;

  const hiddenGridPosts = new Set([...hiddenFeedIds, ...pendingDeletions]);
  const availableGridItems = gridItems.filter((item) => item.type === 'reel' || !hiddenGridPosts.has(item.id));

  const gridEmptyText =
    tab === 'reels' ? (profileReelsLoading ? 'Loading reels…' : profileReelsError ? 'Could not load reels. Try again later.' : 'No reels yet.')
      : tab === 'tagged' ? 'No tagged posts yet.' : 'No posts yet.';
  const visibleGridItems = tab === 'posts' ? availableGridItems : availableGridItems.slice(0, visibleGridCount);

  /*
   * The viewer shows the same cards as the home feed. A Worker row brings its
   * caption, likes and poster; a post made on this device is mapped from the
   * store; a tile with neither still opens as a photo.
   */
  const viewerPosts: FeedPost[] = (() => {
    if (tab === 'reels') return [];
    const hidden = new Set(hiddenFeedIds);
    // Tagged: each tile opens the original poster's post, never a copy.
    if (tab === 'tagged' && taggedFeed.length) {
      const taggedById = new Map(taggedFeed.map((post) => [post.id, post]));
      for (const hiddenId of hiddenTagged) hidden.add(hiddenId);
      return visibleGridItems
        .map((item) => taggedById.get(item.id))
        .filter((post): post is FeedPost => Boolean(post) && !hidden.has(post!.id));
    }
    const fromServer = new Map(profileFeed.map((post) => [post.id, post]));
    return visibleGridItems
      .filter((item) => item.type === 'post' && !hidden.has(item.id))
      .map((item) => {
        const server = fromServer.get(item.id) ?? (publishedPost?.id === item.id ? publishedPost : undefined);
        if (server) return server;
        const stored = posts.find((post) => post.id === item.id);
        if (stored) {
          const owner = users[stored.username];
          return mapProfilePost(stored, {
            author: owner
              ? { id: owner.id, avatar: owner.avatar, isVerified: Boolean(owner.isVerified) }
              : undefined,
          });
        }
        return {
          id: item.id,
          author: {
            id: username,
            username,
            avatar: account?.avatar ?? '',
            isVerified: Boolean(account?.isVerified),
          },
          media: [{ id: `${item.id}-media-0`, type: 'image' as const, url: item.image }],
          image: item.image,
          caption: '',
          tags: [],
          createdAt: new Date().toISOString(),
          likes: 0,
          likedByMe: false,
          savedByMe: false,
          comments: [],
        };
      });
  })();
  const loadNextGridPage = () => {
    if (tab !== 'posts') {
      setVisibleGridCount((current) => Math.min(current + GRID_PAGE_SIZE, gridItems.length));
      return;
    }
    if (!accountName || gridLoading || !gridLoaded || profileCursor === null) return;
    setGridLoading(true);
    const cursor = profileCursor;
    // A prefetched page is already in memory; otherwise fetch it now.
    takeOrPrefetchProfilePage(accountName, cursor)
      .then((page) => {
        if (!page) return;
        setProfileTiles((current) => {
          const known = new Set(current.map((tile) => tile.id));
          return [...current, ...page.tiles.filter((tile) => !known.has(tile.id))];
        });
        setProfileFeed((current) => {
          const known = new Set(current.map((post) => post.id));
          return [...current, ...page.posts.filter((post) => !known.has(post.id))];
        });
        setProfileCursor(page.cursor);
        const existing = peekCachedProfile(me, accountName);
        const merged = appendProfilePage(existing ?? { tiles: [], posts: [], cursor, total: null }, page);
        void writeCachedProfile(me, accountName, {
          tiles: merged.tiles,
          posts: merged.posts,
          cursor: merged.cursor,
          total: page.total ?? existing?.total ?? null,
          profile: existing?.profile ?? null,
        });
        if (page.cursor) void prefetchNextProfilePage(accountName, page.cursor);
      })
      .catch(() => {
        // Keep the cursor so the next scroll tries again.
      })
      .finally(() => setGridLoading(false));
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView
        ref={scrollRef}
        // The tabs stay sticky; the Upcoming Live card adds one child before
        // them only on your own profile.
        stickyHeaderIndices={[isMe && nextLive ? 2 : 1]}
        contentContainerStyle={{ paddingBottom: 48, width: '100%', maxWidth: contentMax, alignSelf: 'center' }}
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
          avatarOverride={avatarOverride}
          postCount={Math.max(
            postTiles.length,
            profileTotal?.username === account.username
              ? profileTotal.count - profileTiles.filter((tile) => hiddenFeedIds.includes(tile.id)).length
              : 0
          )}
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
          onCreate={() => openCreateCamera()}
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

        {/* Child 2: grid */}
        <ProfileGrid
          items={visibleGridItems}
          emptyText={gridEmptyText}
          emptyIcon={
            tab === 'reels'
              ? 'videocam-outline'
              : tab === 'tagged'
                ? 'pricetag-outline'
                : 'images-outline'
          }
          loading={(tab === 'posts' && gridLoading) || (tab === 'tagged' && taggedLoading) || (tab === 'reels' && profileReelsLoading)}
          tagged={tab === 'tagged'}
          emptyDescription={tab === 'tagged' ? 'When someone tags you in a photo or video, it will show here.' : undefined}
          onPressPost={(postId) => {
            const index = viewerPosts.findIndex((post) => post.id === postId);
            if (index >= 0) setViewerIndex(index);
          }}
          onPressReel={(reelId) => {
            // The full-screen player swipes up and down through this profile's
            // reels only, and starts on the tile that was tapped.
            const order = myReels.map((reel) => reel.id).join(',');
            go('/reel/' + reelId + (order ? '?order=' + encodeURIComponent(order) : ''));
          }}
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

      {/* Full profile photo, when this account has no story to open. */}
      <Modal
        visible={avatarPhotoOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAvatarPhotoOpen(false)}>
        <View style={styles.photoViewer}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setAvatarPhotoOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close photo"
          />
          <Image source={{ uri: account.avatar }} style={styles.photoViewerImage} resizeMode="contain" />
          <Pressable
            onPress={() => setAvatarPhotoOpen(false)}
            style={styles.photoClose}
            accessibilityRole="button"
            accessibilityLabel="Close">
            <Ionicons name="close" size={30} color="#FFFFFF" />
          </Pressable>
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
        * the home feed draws, so a post with several photos or videos swipes
        * sideways, and its menu carries Edit and Delete for the owner.
        */}
      <Modal
        visible={viewerIndex !== null}
        animationType="slide"
        onRequestClose={() => setViewerIndex(null)}>
        {viewerIndex !== null ? (
          <PostsViewer
            key={`${username}-${tab}-${viewerIndex}`}
            posts={viewerPosts}
            startIndex={viewerIndex}
            onClose={() => setViewerIndex(null)}
            onEndReached={loadNextGridPage}
            onDelete={(post) => void deleteProfilePost(post)}
            loading={gridLoading}
            title={tab === 'tagged' ? 'Tagged' : 'Posts'}
            tagged={tab === 'tagged'}
          />
        ) : null}
      </Modal>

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
      <AdBanner placement="profile" />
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
  photoViewer: { flex: 1, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center' },
  photoViewerImage: { width: '100%', height: '100%' },
  photoClose: {
    position: 'absolute',
    top: 48,
    right: 12,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 32 },
  missingTitle: { fontFamily: fonts2026.sansBold, fontSize: 20 },
  missingText: { fontSize: 14, marginBottom: 12 },
});
