/**
 * Story viewer — /story/:username and /story/:storyId.
 *
 * Deep links (cold start and foreground):
 *   esogram://story/alex_travels
 *   esogram://story/123
 *   https://esogram.app/story/alex_travels
 *   https://esogram.app/story/123
 *
 * The segment is resolved as a story id first, then as a username, so both
 * link shapes land here. `utils/deepLink.ts` maps every one to this screen.
 *
 * Controls follow Instagram: tap right = next slide or next person's first
 * unseen slide, tap left = previous slide or the slide last shown for the
 * previous person, hold = pause and hide the UI, swipe left/right = next/previous
 * person with a 3D cube turn (Y-axis rotation plus a soft shadow), swipe down or X =
 * shrink the story back toward the tray, swipe up = open a link or focus the reply box. Progress is data, not
 * an animation, so a video and a photo share the same bar. A story is marked
 * seen as soon as it shows on screen.
 */
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useTheme } from '@/lib/theme';
import { storyLocationPath } from '@/lib/storyLocation';
import { storyPlaybackDuration } from '@/lib/storyPlayback';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type RefObject } from 'react';
import {
  Animated,
  Easing,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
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
import { StorySoundtrack } from '@/components/story/StoryMusic';
import { StoryText } from '@/components/story/StoryText';
import { StoryMedia } from '@/components/story/StoryMedia';
import { StoryProgress } from '@/components/story/StoryProgress';
import { StoryStickerView } from '@/components/story/StoryStickerView';
import { StoryViewersSheet, type ViewerTab } from '@/components/story/StoryViewersSheet';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { STORY } from '@/lib/storyTheme';
import { storyTimeAgo, type Story } from '@/lib/storyData';
import { showDeleteError } from '@/utils/deleteError';
import { ModerationDeleteDialog } from '@/components/posts/ModerationDeleteDialog';
import { useStaffStore } from '@/store/staffStore';
import { isApiConfigured } from '@/lib/config';
import { isStorySeen, liveStories, normalizeId, orderStoryQueue, sortStoriesChronologically, type StoryQueueEntry } from '@/lib/storyNavigation';
import { ownerEnd, ownerStart, swipeNextUser, swipePreviousUser, tapNext, tapPrevious, type ViewerMove } from '@/lib/storyViewerNav';
import { useKeyboardHeight } from '@/lib/hooks/useKeyboardHeight';
import { FilterOverlay } from '@/components/filters/FilteredLayer';
import { findBuiltIn } from '@/config/filters';
import { filterStyle, scaleParams } from '@/lib/filters';
import { useProfileStore } from '@/store/profileStore';
import { useStoryViewersStore } from '@/store/storyViewersStore';
import { usePrivateStore } from '@/store/privateStore';
import { canSeeCloseFriendsContent } from '@/store/closeFriendsStore';
import { useBlockedStore } from '@/store/blockedStore';
import { VerifiedInline } from '@/components/verified/VerifiedBadge';
import { sendStoryReply, storyFromRow, useStoryStore } from '@/store/storyStore';
import { fetchStoryById, fetchUserStories, reshareStory, type StoryFeedRow } from '@/lib/storyApi';
import { parseCaption } from '@/lib/postText';
import { useDmStore } from '@/store/dmStore';
import { useNotificationStore } from '@/store/notificationStore';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { go, goBack } from '@/utils/navigation';
import { storyShareMessage, storyShareUrl, storyViewerParam } from '@/utils/storyDeepLink';
import { storyOpenOrigin } from '@/lib/storyOpenOrigin';
import { buildStoryInsightsLink } from '@/utils/storyViewersDeepLink';

function flash(text: string) {
  useNotificationStore.getState().flash(text);
}

/** The sound choice lasts for the whole app session, across every story opened. */
let sessionMuted: boolean | null = null;

/** First queue position: the linked story, or the owner's first unseen story. */
function queueStartIndex(
  queue: StoryQueueEntry<Story>[],
  direct: Story | null,
  raw: string | undefined
): number {
  if (!queue.length) return -1;
  const directIndex = direct
    ? queue.findIndex((entry) =>
        entry.story.id === direct.id ||
        (Boolean(direct.remoteId) && (entry.story.id === direct.remoteId || entry.story.remoteId === direct.remoteId))
      )
    : -1;
  if (directIndex >= 0) return directIndex;
  const ownerName = direct?.username ?? raw;
  const ownerEntries = ownerName
    ? queue.filter((entry) => normalizeId(entry.owner) === normalizeId(ownerName))
    : [];
  const first = ownerEntries.find((entry) => !entry.seen) ?? ownerEntries[0];
  return first ? queue.indexOf(first) : -1;
}

export default function StoryViewerScreen() {
  const focused = useIsFocused();
  const params = useLocalSearchParams<{
    username?: string;
    id?: string;
    storyId?: string;
  }>();
  const raw = storyViewerParam(params);
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const keyboardHeight = useKeyboardHeight();
  const blockedEntries = useBlockedStore((state) => state.entries);
  const blockedByOthers = useBlockedStore((state) => state.hasBlockedMe);
  const mutedAccounts = useBlockMuteStore((state) => state.muted);
  const { width, height } = useWindowDimensions();

  const storiesByUser = useStoryStore((state) => state.stories);
  const liked = useStoryStore((state) => state.liked);
  const seen = useStoryStore((state) => state.seen);
  const markSeen = useStoryStore((state) => state.markSeen);
  const toggleLike = useStoryStore((state) => state.toggleLike);
  const deleteStory = useStoryStore((state) => state.deleteStory);
  const archiveStory = useStoryStore((state) => state.archiveStory);
  const staffAccess = useStaffStore((state) => state.hasAccess);
  const checkStaff = useStaffStore((state) => state.check);

  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const followingList = useProfileStore((state) => state.following[state.me]);
  const followingHydrated = Array.isArray(followingList);
  const following = useMemo(() => followingList ?? [], [followingList]);
  const blocked = useProfileStore((state) => state.blocked);

  const direct = useMemo(() => {
    for (const list of Object.values(storiesByUser)) {
      const row = liveStories(list).find((story) => story.id === raw || story.remoteId === raw);
      if (row) return row;
    }
    return null;
  }, [raw, storiesByUser]);

  // The viewer walks one queue of live stories. Only followed accounts enter
  // it, never strangers. Own stories stay at the front for the owner's ring.
  const storyAllowed = useMemo(() => (name: string, item: Story) => {
    if (name !== me && !following.includes(name)) {
      // Home already filtered the tray. While the follow list is still
      // loading, keep the account the user just opened in the queue.
      const openingThisOwner = Boolean(raw) && (
        normalizeId(name) === normalizeId(raw) ||
        normalizeId(direct?.username) === normalizeId(name)
      );
      if (!(openingThisOwner && !followingHydrated)) return false;
    }
    if (blocked.includes(name) || blockedEntries.some((entry) => entry.username === name) || blockedByOthers.includes(name)) return false;
    if (name !== me && mutedAccounts.some((entry) => entry.username === name && entry.muteStory)) return false;
    if (item.audience === 'close_friends' && name !== me && !item.visibilityVerified && !canSeeCloseFriendsContent(name, me)) return false;
    return true;
  }, [me, following, followingHydrated, raw, direct?.username, blocked, blockedEntries, blockedByOthers, mutedAccounts]);

  const routeKey = raw ?? '';
  const queueRouteRef = useRef(routeKey);
  const queueSeenRef = useRef(seen);
  const openedCountRef = useRef(0);
  const closed = useRef(false);
  const openedAt = useRef(Date.now());
  if (queueRouteRef.current !== routeKey) {
    queueRouteRef.current = routeKey;
    openedCountRef.current = 0;
    queueSeenRef.current = seen;
    openedAt.current = Date.now();
    closed.current = false;
  } else if (openedCountRef.current === 0) {
    // Before the first story plays, keep the snapshot in step with server seen flags.
    queueSeenRef.current = seen;
  }

  const queue = useMemo<StoryQueueEntry<Story>[]>(() => {
    const seenNow = queueSeenRef.current;
    const own = me
      ? liveStories(storiesByUser[me] ?? [])
          .filter((item) => storyAllowed(me, item))
          .map((storyItem) => ({ owner: me, story: storyItem, seen: isStorySeen(storyItem, seenNow) }))
      : [];
    const followed = orderStoryQueue(storiesByUser, {
      me,
      following,
      seen: seenNow,
      isEligible: storyAllowed,
    });
    // The viewer walks the same order as the story tray: your story first,
    // then unseen people, then seen people. Finishing a person's last slide
    // moves on to the next person in this list.
    return [...own, ...followed];
    // Seen changes alone must not reorder the open queue. It rebuilds next open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storiesByUser, me, following, storyAllowed, routeKey]);

  const [queueIndex, setQueueIndex] = useState(() => queueStartIndex(queue, direct, raw));
  const startedRouteRef = useRef(queueStartIndex(queue, direct, raw) >= 0 ? routeKey : null);
  const currentEntry = queueIndex >= 0 && startedRouteRef.current === routeKey ? queue[queueIndex] : undefined;
  const queueOwner = currentEntry?.owner ?? direct?.username ?? raw;
  const ownerStories = useMemo(() => liveStories(storiesByUser[queueOwner] ?? []), [storiesByUser, queueOwner]);
  const ownerQueueStories = useMemo(
    () => queue.filter((entry) => normalizeId(entry.owner) === normalizeId(queueOwner)).map((entry) => entry.story),
    [queue, queueOwner]
  );
  const stories = sortStoriesChronologically(ownerQueueStories.length ? ownerQueueStories : ownerStories);
  const currentUser = { id: users[me]?.id ?? '', username: me };
  const activeStory: Story | undefined = currentEntry?.story ?? (queueIndex < 0 ? (direct ?? ownerStories[0]) : undefined);
  // Ownership is recomputed from the active story on every change. A local
  // story can be saved before the profile id exists, so the owner username is
  // also a reliable owner check.
  const isOwner = Boolean(activeStory) && (
    (Boolean(currentUser.id) && normalizeId(activeStory?.userId) === normalizeId(currentUser.id)) ||
    (Boolean(me) && normalizeId(activeStory?.username) === normalizeId(me))
  );
  const isMine = isOwner;
  const owner = activeStory?.username ?? queueOwner;
  const canModerate = staffAccess === true && !isOwner;
  const user = isOwner ? users[me] : users[owner];
  // Poppins Bold for the handle; the system bold is the fallback.
  const brandFontReady = useBrandFont();
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(() => sessionMuted ?? Platform.OS === 'web');
  const toggleMute = () => {
    setMuted((value) => {
      sessionMuted = !value;
      return !value;
    });
  };
  // Hold pauses the slide and hides the chrome, separately from reply typing and menus.
  const [holding, setHolding] = useState(false);
  const isPaused = paused || holding;
  // Replays the current slide from its start (tap left on the first slide).
  const [slideRound, setSlideRound] = useState(0);
  const [readyToken, setReadyToken] = useState('');
  const [errorToken, setErrorToken] = useState('');
  const [mediaDurationMs, setMediaDurationMs] = useState(0);
  const [reply, setReply] = useState('');
  const [viewerToast, setViewerToast] = useState<{ id: number; type: 'sent' | 'error'; text: string } | null>(null);
  const viewerToastOpacity = useRef(new Animated.Value(0)).current;
  const viewerToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartScale = useRef(new Animated.Value(1)).current;
  const replyAttempt = useRef<{ key: string; id: string } | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [moderationOpen, setModerationOpen] = useState(false);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewersTab, setViewersTab] = useState<ViewerTab>('viewers');
  const [shareOpen, setShareOpen] = useState(false);
  const [resharing, setResharing] = useState(false);

  const story: Story | undefined = activeStory;
  const index = Math.max(0, stories.findIndex((item) => item.id === story?.id));
  // The owner's server-enforced setting decides whether the reply box exists.
  const canReply = Boolean(story) && !isOwner && story?.replyPrivacy !== 'off' && story?.canReply !== false;
  const typingReply = reply.trim().length > 0;
  const locationSticker = story?.stickers.find((item) => item.type === 'location');
  const canViewStory = Boolean(story) && owner !== me && followingHydrated && !following.includes(owner) ? false : Boolean(story) && (isMine || (
    !blocked.includes(owner) &&
    !blockedEntries.some((entry) => entry.username === owner) &&
    !blockedByOthers.includes(owner) &&
    (!user?.isPrivate || !followingHydrated || following.includes(owner)) &&
    (story?.audience !== 'close_friends' || story.visibilityVerified || canSeeCloseFriendsContent(owner, me))
  ));
  // The rows load when the sheet opens; the count is already in the feed.
  const viewCount = Math.max(story?.viewers.length ?? 0, story?.viewCount ?? 0);
  const fade = useRef(new Animated.Value(1)).current;
  // 0 = page in place; 1 or -1 = page one screen width away while the person changes.
  // Positive turn moves toward the next person (the page exits to the left).
  const turn = useRef(new Animated.Value(0)).current;
  const turning = useRef(false);
  const [flipping, setFlipping] = useState(false);
  // The other person's page, mounted while the viewer moves between people.
  // Both pages sit side by side, so the screen never shows an empty gap.
  const [neighbor, setNeighbor] = useState<{ index: number; side: 1 | -1 } | null>(null);
  const neighborRef = useRef<{ index: number; side: 1 | -1 } | null>(null);
  const pendingTurn = useRef<{ target: 1 | -1; run: () => void } | null>(null);
  const replyInputRef = useRef<TextInput>(null);
  const elapsed = useRef(0);
  const held = useRef(false);
  const sendingReply = useRef(false);
  const aiTimers = useRef<ReturnType<typeof setInterval>[]>([]);
  const alive = useRef(true);
  // True from the moment a person turn changes the slide until the new slide is drawn.
  const pendingSettle = useRef(false);

  // Ask the Worker once for staff rights when the options sheet opens.
  useEffect(() => {
    if (moreOpen) void checkStaff();
  }, [moreOpen, checkStaff]);

  // Leaving the viewer stops any reply-typing watch that is still running.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      for (const timer of aiTimers.current) clearInterval(timer);
      aiTimers.current = [];
      if (viewerToastTimer.current) clearTimeout(viewerToastTimer.current);
    };
  }, []);

  // Instagram-style bottom pill: 2 s for "Message sent", 3 s for a failed send.
  useEffect(() => {
    if (!viewerToast) return;
    if (viewerToastTimer.current) clearTimeout(viewerToastTimer.current);
    viewerToastOpacity.setValue(0);
    Animated.timing(viewerToastOpacity, { toValue: 1, duration: 120, useNativeDriver: true }).start();
    viewerToastTimer.current = setTimeout(() => {
      Animated.timing(viewerToastOpacity, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => {
        setViewerToast((current) => (current?.id === viewerToast.id ? null : current));
      });
    }, viewerToast.type === 'error' ? 3000 : 2000);
    return () => {
      if (viewerToastTimer.current) clearTimeout(viewerToastTimer.current);
    };
  }, [viewerToast, viewerToastOpacity]);

  // A cached slide is not the whole tray. Refresh the feed and this person's
  // live stories on every open, so Next and Previous have every slide to play.
  const loadedRouteRef = useRef<string | null>(null);
  useEffect(() => {
    if (!raw || loadedRouteRef.current === raw) return;
    loadedRouteRef.current = raw;
    void (async () => {
      await useStoryStore.getState().syncFromServer().catch(() => false);
      const looksLikeId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw);
      const remember = (rows: StoryFeedRow[] | null) => {
        if (!Array.isArray(rows)) return;
        for (const item of rows) {
          const row = item as Partial<StoryFeedRow>;
          if (row && typeof row.id === 'string' && typeof row.media_type === 'string') {
            useStoryStore.getState().receiveStory(storyFromRow(row as StoryFeedRow));
          }
        }
      };
      if (looksLikeId) {
        const known = useStoryStore.getState().storyById(raw);
        const row = known ? null : await fetchStoryById(raw);
        if (row) useStoryStore.getState().receiveStory(storyFromRow(row));
        const username = known?.username ?? row?.username;
        if (username) remember(await fetchUserStories(username));
        return;
      }
      remember(await fetchUserStories(raw));
    })();
  }, [raw]);

  // Start at the linked story, or at the owner's first unseen story. The
  // queue snapshot stays fixed while this viewer is open.
  useEffect(() => {
    if (!queue.length) return;
    if (startedRouteRef.current === routeKey && queueIndex >= 0 && queue[queueIndex]) return;
    startedRouteRef.current = routeKey;
    setQueueIndex(queueStartIndex(queue, direct, raw));
  }, [queue, queueIndex, direct, raw, routeKey]);

  // A tray tap grows the story out of that ring. A link with no ring starts fullscreen.
  const openedFromTray = useRef(storyOpenOrigin()).current;
  const openingFromTray = Boolean(openedFromTray);
  const closeScale = useRef(new Animated.Value(openingFromTray ? 0.16 : 1)).current;
  const closeX = useRef(new Animated.Value(openingFromTray ? openedFromTray!.x - width / 2 : 0)).current;
  const closeY = useRef(new Animated.Value(openingFromTray ? openedFromTray!.y - height / 2 : 0)).current;
  const closeRadius = useRef(new Animated.Value(openingFromTray ? 36 : 0)).current;
  const [dismissing, setDismissing] = useState(false);
  // Home stays visible while the card is smaller than the screen: opening, pulling down, or closing.
  const [cardLifted, setCardLifted] = useState(openingFromTray);
  const liftedRef = useRef(openingFromTray);

  const liftCard = () => {
    if (liftedRef.current) return;
    liftedRef.current = true;
    setCardLifted(true);
  };
  const settleCard = () => {
    liftedRef.current = false;
    setCardLifted(false);
  };

  const openStarted = useRef(false);
  useEffect(() => {
    // Wait until the story card is on screen. A slow load must not finish the
    // grow while the empty state is showing, or the story would appear already fullscreen.
    if (!openingFromTray || !story || openStarted.current || closed.current) return;
    openStarted.current = true;
    // Grow from the ring to fullscreen, corners flattening as the card fills the screen.
    Animated.parallel([
      Animated.timing(closeScale, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(closeX, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(closeY, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(closeRadius, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
    ]).start(({ finished }) => {
      if (finished && !closed.current) settleCard();
    });
    // Open once, from the ring that was tapped.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story]);

  const close = () => {
    if (closed.current) return;
    closed.current = true;
    liftCard();
    setDismissing(true);
    const origin = storyOpenOrigin();
    const targetX = (origin?.x ?? width * 0.18) - width / 2;
    const targetY = (origin?.y ?? insets.top + 56) - height / 2;
    // Shrink toward the tray ring, with rounded corners, and let Home show behind.
    // The card stays opaque, the way the recorded close stays readable until it is small.
    Animated.parallel([
      Animated.timing(closeScale, { toValue: 0.14, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(closeX, { toValue: targetX, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(closeY, { toValue: targetY, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(closeRadius, { toValue: 48, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
    ]).start(() => goBack('/home'));
  };

  // One slide token per slide showing: a new slide, a tap back to a slide
  // seen before, or a replay gets a new token. A failed load on an earlier
  // visit must not mark the slide as failed when the viewer returns to it.
  const slideToken = `${queueIndex}:${story?.id ?? ''}:${slideRound}`;
  const mediaUri = story ? (story.kind === 'video' || story.kind === 'boomerang' ? story.video : story.image) : undefined;
  const awaitsMedia = Boolean(story) && story?.kind !== 'text';
  // A missing media URL is an error, and the timer waits until the media is drawn.
  // Last slide shown for each person, so going back returns to that slide.
  const lastIndexByOwner = useRef<Record<string, number>>({});
  useEffect(() => {
    const entry = queueIndex >= 0 ? queue[queueIndex] : undefined;
    if (!entry) return;
    lastIndexByOwner.current[entry.owner] = queueIndex;
  }, [queue, queueIndex]);

  const resumeIndexFor = (owner: string | undefined) =>
    owner ? lastIndexByOwner.current[owner] : undefined;

  // The queue index can settle after the first frame. Readiness follows the
  // story itself, so a late index does not leave the slide unable to advance.
  const mediaReady = !awaitsMedia || (Boolean(mediaUri) && readyToken === story?.id);
  const mediaError = errorToken === slideToken;

  // A person change slides both pages side by side: the current page moves
  // out while the other person's page moves in. `turn` runs from 0 to 1 for
  // the next person and from 0 to -1 for the previous person. A slide change
  // inside one person is an instant cut. The move eases out, so it starts at
  // once and slows softly into place over 360 ms.
  const TURN_MS = 320;
  const turnEase = { duration: TURN_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true };
  // A released swipe settles with a heavy, damped spring: smooth, no bounce,
  // and never whips past a person.
  const springTurn = { damping: 28, stiffness: 110, mass: 1.2, overshootClamping: true, useNativeDriver: true };
  // Fingers flick fast; clamp the fling so one swipe moves at most one person.
  const clampVelocity = (velocity: number) => Math.max(-1.2, Math.min(1.2, velocity));
  type DragTurn = { target: 1 | -1; velocity: number };

  // Show the other person's page on the side the move comes from.
  const showNeighbor = (side: 1 | -1, index: number) => {
    const current = neighborRef.current;
    if (current && current.side === side && current.index === index) return;
    const nextNeighbor = { index, side };
    neighborRef.current = nextNeighbor;
    setNeighbor(nextNeighbor);
  };

  const clearNeighbor = () => {
    if (!neighborRef.current) return;
    neighborRef.current = null;
    setNeighbor(null);
  };

  // The incoming page is now in place: swap the current index and remove the
  // second page in the same render, so nothing moves on screen at that point.
  // The snap back to rest waits until React has drawn the new slide (see the
  // layout effect below). Resetting `turn` on the UI thread first showed the
  // old slide for a frame, which looked like a jump.
  const settleRest = () => {
    clearNeighbor();
    turn.setValue(0);
    turning.current = false;
    setFlipping(false);
  };
  const finishTurn = (run: (() => void) | null, finished: boolean) => {
    if (finished && run) {
      pendingSettle.current = true;
      run();
      return;
    }
    settleRest();
  };

  // Tap, auto-advance or a swipe commit: show the other person's page first,
  // then start the slide once it is mounted (the effect below).
  const turnTo = (move: { kind: 'slide'; index: number }, direction: 'next' | 'previous' | 'skip', run: () => void) => {
    if (turning.current) return;
    turning.current = true;
    setFlipping(true);
    const side: 1 | -1 = direction === 'previous' ? -1 : 1;
    showNeighbor(side, move.index);
    pendingTurn.current = { target: side, run };
  };

  // A released swipe settles from wherever the finger stopped: to the other
  // person when the swipe commits, or back to rest with no move.
  const settleTurn = (target: 1 | -1 | 0, velocity: number, run?: () => void) => {
    turning.current = true;
    setFlipping(true);
    Animated.spring(turn, { toValue: target, velocity: clampVelocity(velocity), ...springTurn }).start(({ finished }) =>
      finishTurn(run ?? null, finished)
    );
  };

  // Start the programmatic slide after the other person's page has mounted.
  useEffect(() => {
    if (!neighbor) return;
    const pending = pendingTurn.current;
    if (!pending) return;
    pendingTurn.current = null;
    Animated.timing(turn, { toValue: pending.target, ...turnEase }).start(({ finished }) =>
      finishTurn(pending.run, finished)
    );
    // The effect runs once each time a new neighbor page mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [neighbor]);

  // A story counts as seen as soon as it displays, so the person's ring in
  // the tray is up to date when the viewer closes. A slide that failed to
  // load is not seen.
  const markStorySeen = (entry: StoryQueueEntry<Story> | undefined, past = false) => {
    if (!entry || !canViewStory) return;
    if (!past && entry.story.id === story?.id && mediaError) return;
    openedCountRef.current += 1;
    markSeen(entry.story.id);
    if (entry.story.username !== me) useStoryViewersStore.getState().markSeen(entry.story.id);
  };

  // Mark the visible story seen right away. Each new slide token runs this
  // once, so a tap back or a replay does not mark it twice.
  useEffect(() => {
    if (!story || !canViewStory) return;
    if (story.id !== queue[queueIndex]?.story.id) return;
    markStorySeen(queue[queueIndex]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slideToken, canViewStory]);

  // Swipe left skips past the rest of this person's stories: the whole run
  // counts as seen, so the ring turns grey and the next open starts fresh.
  const markOwnerPastSeen = () => {
    if (queueIndex < 0 || queueIndex >= queue.length) return;
    const end = ownerEnd(queue, queueIndex);
    for (let at = queueIndex; at <= end; at += 1) markStorySeen(queue[at], true);
  };

  const restartSlide = () => {
    elapsed.current = 0;
    setProgress(0);
    setSlideRound((round) => round + 1);
  };

  const applyMove = (move: ViewerMove, direction: 'next' | 'previous' | 'skip' = 'next', drag?: DragTurn) => {
    if (turning.current) return;
    if (direction === 'skip') markOwnerPastSeen();
    else if (direction === 'next') markStorySeen(queue[queueIndex]);
    if (move.kind === 'close') {
      close();
      return;
    }
    if (move.kind === 'restart') {
      if (drag) settleTurn(0, drag.velocity);
      else restartSlide();
      return;
    }
    const fromOwner = queue[queueIndex]?.owner;
    const toOwner = queue[move.index]?.owner;
    if (fromOwner && toOwner && fromOwner !== toOwner) {
      if (drag) {
        showNeighbor(drag.target, move.index);
        settleTurn(drag.target, drag.velocity, () => setQueueIndex(move.index));
      } else {
        turnTo(move, direction, () => setQueueIndex(move.index));
      }
      return;
    }
    if (drag) {
      settleTurn(0, drag.velocity);
      setQueueIndex(move.index);
      return;
    }
    setQueueIndex(move.index);
  };

  // Tap right: next slide (or the next person's first slide). Tap left:
  // previous slide (or the previous person's last slide). The end of the last
  // person closes the viewer. Swipe left/right jumps a whole person at a time.
  const next = () => {
    // A player "ended" event can arrive before the queue index is ready.
    // Closing then would drop the user back on Home as the story opens.
    if (queueIndex < 0 || queueIndex >= queue.length || !queue[queueIndex]) return;
    applyMove(tapNext(queue, queueIndex), 'next');
  };
  const previous = () => {
    const previousOwner = queue[queueIndex - 1]?.owner;
    const resume = previousOwner && previousOwner !== queue[queueIndex]?.owner ? resumeIndexFor(previousOwner) : undefined;
    applyMove(tapPrevious(queue, queueIndex, resume), 'previous');
  };
  const nextUser = (drag?: DragTurn) => applyMove(swipeNextUser(queue, queueIndex), 'skip', drag);
  const previousUser = (drag?: DragTurn) => {
    const start = ownerStart(queue, queueIndex);
    const previousOwner = start > 0 ? queue[start - 1]?.owner : undefined;
    applyMove(swipePreviousUser(queue, queueIndex, resumeIndexFor(previousOwner)), 'previous', drag);
  };

  // Reset the bar and the loaded-media state when the slide or person changes.
  // Layout effect: the bar is cleared before the new slide is painted, so the
  // old person's bar and header never show.
  useLayoutEffect(() => {
    elapsed.current = 0;
    setProgress(0);
    setMediaDurationMs(0);
    setErrorToken('');
  }, [slideToken]);

  // A user-to-user turn is a fresh page: clear counters, reply text, hold and
  // pause state so nothing from the previous person carries over.
  useEffect(() => {
    elapsed.current = 0;
    setProgress(0);
    setMediaDurationMs(0);
    setReply('');
    setHolding(false);
    setPaused(false);
    setMoreOpen(false);
    setViewersOpen(false);
    setShareOpen(false);
  }, [owner, queueIndex]);

  // A person turn changed the slide: now that it is drawn, snap the pages back to rest.
  useLayoutEffect(() => {
    if (!pendingSettle.current) return;
    pendingSettle.current = false;
    settleRest();
    // settleRest only uses refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueIndex]);

  // Playback duration: 15s for photos/text (or their explicit valid duration),
  // and for videos the actual clip length capped at 60s.
  const isVideoStory = story?.kind === 'video' || story?.kind === 'boomerang';
  const barMs = storyPlaybackDuration(story, isVideoStory ? mediaDurationMs : null);

  useEffect(() => {
    if (!focused || !story || !canViewStory || isPaused || flipping || moreOpen || viewersOpen || shareOpen || !mediaReady) return;
    // A short video is advanced by its player end event (playToEnd). The timer
    // covers photos/text, and caps a video at 60 seconds when it runs longer.
    if (isVideoStory && mediaDurationMs > 0 && mediaDurationMs <= 60000) return;
    const limitMs = isVideoStory ? 60000 : barMs;
    const startedAt = Date.now() - elapsed.current;
    const timer = setInterval(() => {
      elapsed.current = Date.now() - startedAt;
      const value = Math.min(1, elapsed.current / Math.max(1000, limitMs));
      if (!isVideoStory) setProgress(value);
      if (value >= 1) {
        clearInterval(timer);
        if (isVideoStory) setProgress(1);
        next();
      }
    }, 50);
    return () => clearInterval(timer);
    // `next` closes over the current index; index is in the deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slideToken, barMs, isPaused, flipping, index, canViewStory, moreOpen, viewersOpen, shareOpen, focused, mediaReady, isVideoStory, mediaDurationMs]);

  const linkSticker = story?.stickers.find((sticker) => sticker.type === 'link');

  // Media to warm up before the user advances: the next slide and the next
  // person's first slide (plus the previous slide as a cushion).
  // Keep the current slide and the slides a tap or cube turn can open next
  // mounted at full size. A 1px hidden player never prepared the next frame,
  // so every advance remounted and showed the loading picture again.
  const warmStories = useMemo(() => {
    if (!story) return [] as Story[];
    const picked: Story[] = [];
    const seen = new Set<string>();
    const add = (item?: Story) => {
      if (!item || seen.has(item.id)) return;
      seen.add(item.id);
      picked.push(item);
    };
    add(story);
    if (queueIndex >= 0 && queueIndex < queue.length) {
      add(queue[queueIndex + 1]?.story);
      add(queue[queueIndex - 1]?.story);
      add(queue[ownerEnd(queue, queueIndex) + 1]?.story);
      const start = ownerStart(queue, queueIndex);
      if (start > 0) {
        const previousOwner = queue[start - 1]?.owner;
        const resume = resumeIndexFor(previousOwner);
        add(queue[resume ?? start - 1]?.story);
      }
    }
    return picked;
  }, [story, queue, queueIndex]);

  // The gesture handlers are created once; the refs keep the current queue moves.
  const canReplyRef = useRef(false);
  canReplyRef.current = canReply;
  const nextRef = useRef(next);
  nextRef.current = next;
  const nextUserRef = useRef(nextUser);
  nextUserRef.current = nextUser;
  const previousUserRef = useRef(previousUser);
  previousUserRef.current = previousUser;
  // While the finger drags sideways, mount the page on that side (one per person).
  const dragNeighborRef = useRef<(side: 1 | -1) => boolean>(() => false);
  dragNeighborRef.current = (side: 1 | -1) => {
    const start = ownerStart(queue, queueIndex);
    const previousOwner = start > 0 ? queue[start - 1]?.owner : undefined;
    const move = side === 1
      ? swipeNextUser(queue, queueIndex)
      : swipePreviousUser(queue, queueIndex, resumeIndexFor(previousOwner));
    if (move.kind !== 'slide') return false;
    showNeighbor(side, move.index);
    return true;
  };

  // A failed slide stays on the fallback. Skipping used to walk the queue
  // and close the viewer back to Home as soon as the last clip failed.

  // Preload the next slide, the previous one, the next person's first slide
  // and the previous person's last slide, so a tap, an automatic advance or
  // a cube turn shows the picture at once. Videos also mount a hidden paused
  // player below, so their first frame is ready before the switch.
  useEffect(() => {
    if (queueIndex < 0 || queueIndex >= queue.length || !queue[queueIndex]) return;
    const after = queueIndex + 1 < queue.length ? queueIndex + 1 : -1;
    const before = queueIndex > 0 ? queueIndex - 1 : -1;
    const end = ownerEnd(queue, queueIndex);
    const nextPerson = end + 1 < queue.length ? end + 1 : -1;
    const start = ownerStart(queue, queueIndex);
    const previousPerson = start > 0 ? start - 1 : -1;
    for (const at of [after, before, nextPerson, previousPerson]) {
      const entry = at >= 0 ? queue[at] : undefined;
      const uri = entry?.story.image;
      if (uri) void Image.prefetch(uri).catch(() => {});
      const videoUri = entry?.story.kind === 'video' || entry?.story.kind === 'boomerang' ? entry.story.video : undefined;
      if (typeof videoUri === 'string' && /^https?:/.test(videoUri)) void Image.prefetch(videoUri).catch(() => {});
    }
  }, [queueIndex, queue]);

  const swipe = useMemo(
    () =>
      PanResponder.create({
        // A tap with a small finger move stays a tap; a real swipe starts here.
        // Never take over while a person turn is still moving.
        onMoveShouldSetPanResponder: (_event, gesture) =>
          !turning.current && (Math.abs(gesture.dy) > 18 || Math.abs(gesture.dx) > 24),
        onPanResponderGrant: () => {
          // Hold the bar and the video while the finger is down.
          setFlipping(true);
        },
        onPanResponderMove: (_event, gesture) => {
          // Both pages follow the finger on the UI thread. Dragging left
          // (negative dx) moves toward the next person (turn +1).
          if (Math.abs(gesture.dx) > Math.abs(gesture.dy)) {
            const side: 1 | -1 = gesture.dx < 0 ? 1 : -1;
            if (!dragNeighborRef.current(side)) return;
            turn.setValue(Math.max(-1, Math.min(1, -gesture.dx / width)));
            return;
          }
          if (gesture.dy > 0) {
            liftCard();
            const pull = Math.min(1, gesture.dy / 320);
            closeScale.setValue(1 - pull * 0.45);
            closeRadius.setValue(pull * 36);
            closeY.setValue(gesture.dy * 0.28);
            fade.setValue(1);
          }
        },
        onPanResponderRelease: (_event, gesture) => {
          // Swipe down: close with the slide away. Ignore the leftover finger
          // motion from the tap that opened the viewer.
          if (gesture.dy > 110) {
            if (Date.now() - openedAt.current < 450) {
              finishTurn(null, true);
              Animated.parallel([
                Animated.spring(closeScale, { toValue: 1, useNativeDriver: false }),
                Animated.spring(closeY, { toValue: 0, useNativeDriver: false }),
                Animated.spring(closeRadius, { toValue: 0, useNativeDriver: false }),
              ]).start(() => settleCard());
              return;
            }
            close();
            return;
          }
          // Swipe up: open a link sticker, or focus the reply box to react.
          if (gesture.dy < -70 && Math.abs(gesture.dy) > Math.abs(gesture.dx)) {
            if (linkSticker?.type === 'link') {
              Linking.openURL(linkSticker.url).catch(() => flash('Could not open the link'));
            } else if (canReplyRef.current) {
              replyInputRef.current?.focus();
            }
          }
          // Swipe left: the next person, even with stories left. Swipe right:
          // the person before. A long drag or a quick flick commits the turn;
          // a short drag springs back. The spring speed is clamped.
          if (Math.abs(gesture.dx) > Math.abs(gesture.dy) && Math.abs(gesture.dx) > 12) {
            const left = gesture.dx < 0;
            const fling = left ? gesture.vx < -0.25 : gesture.vx > 0.25;
            const velocity = -(gesture.vx * 1000) / width;
            if (Math.abs(gesture.dx) > width * 0.18 || fling) {
              const target: 1 | -1 = left ? 1 : -1;
              fade.setValue(1);
              if (left) nextUserRef.current({ target, velocity });
              else previousUserRef.current({ target, velocity });
              return;
            }
            // Use settleTurn so the spring back also blocks taps until it ends.
            settleTurn(0, velocity);
            Animated.spring(fade, { toValue: 1, useNativeDriver: false }).start();
            return;
          }
          finishTurn(null, true);
          Animated.parallel([
            Animated.spring(closeScale, { toValue: 1, useNativeDriver: false }),
            Animated.spring(closeX, { toValue: 0, useNativeDriver: false }),
            Animated.spring(closeY, { toValue: 0, useNativeDriver: false }),
            Animated.spring(closeRadius, { toValue: 0, useNativeDriver: false }),
            Animated.spring(fade, { toValue: 1, useNativeDriver: false }),
          ]).start(() => {
            if (!closed.current) settleCard();
          });
        },
        onPanResponderTerminate: () => {
          settleTurn(0, 0);
          Animated.parallel([
            Animated.spring(closeScale, { toValue: 1, useNativeDriver: false }),
            Animated.spring(closeY, { toValue: 0, useNativeDriver: false }),
            Animated.spring(closeRadius, { toValue: 0, useNativeDriver: false }),
            Animated.spring(fade, { toValue: 1, useNativeDriver: false }),
          ]).start(() => {
            if (!closed.current) settleCard();
          });
        },
      }),
    // The handlers only read values from this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [linkSticker]
  );

  const sendViaDm = (payload: { text?: string; kind?: 'text' | 'story' }) => {
    const dm = useDmStore.getState();
    const threadId = dm.ensureThreadWith(owner);
    if (!threadId) {
      flash('Could not open a chat');
      return;
    }
    dm.send(threadId, {
      kind: payload.kind ?? 'text',
      text: payload.text,
      storyId: story?.id,
      username: owner,
      media: story?.image,
    });
  };

  // An AI character answers a story reply in the same DM: show its typing
  // indicator at once, then refresh until the answer arrives or time runs out.
  const watchAiReply = (threadId: string) => {
    if (!threadId || !alive.current) return;
    const dm = useDmStore.getState();
    dm.setTyping(threadId, owner, true);
    void dm.syncThreadTyping(threadId);
    void dm.loadMessages(threadId);
    void dm.syncThreads();
    let ticks = 0;
    const timer = setInterval(() => {
      ticks += 1;
      const current = useDmStore.getState();
      void current.syncThreadTyping(threadId);
      void current.loadMessages(threadId);
      void current.syncThreads();
      const stillTyping = (useDmStore.getState().typing[threadId] ?? []).includes(owner);
      if (!stillTyping || ticks >= 20) {
        clearInterval(timer);
        aiTimers.current = aiTimers.current.filter((item) => item !== timer);
        if (stillTyping) useDmStore.getState().setTyping(threadId, owner, false);
      }
    }, 1000);
    aiTimers.current.push(timer);
  };

  const submitReply = async () => {
    if (!story || !reply.trim() || !canReply || sendingReply.current) return;
    const text = reply.trim();
    sendingReply.current = true;
    const attemptKey = `${story.id}:${text}`;
    const clientReplyId = replyAttempt.current?.key === attemptKey
      ? replyAttempt.current.id
      : `story-reply-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    replyAttempt.current = { key: attemptKey, id: clientReplyId };
    const toastId = Date.now();
    try {
      if (isApiConfigured && story.remoteId) {
        const result = await sendStoryReply(story.id, text, clientReplyId);
        if (!result) {
          setReply(text);
          setViewerToast({ id: toastId, type: 'error', text: 'Failed to send. Tap to retry' });
          return;
        }
        replyAttempt.current = null;
        setReply('');
        setViewerToast({ id: toastId, type: 'sent', text: 'Message sent' });
        void useDmStore.getState().syncThreads();
        if (result.threadId) {
          void useDmStore.getState().loadMessages(result.threadId);
          if (result.aiReplying) watchAiReply(result.threadId);
        }
      } else {
        sendViaDm({ text, kind: 'story' });
        replyAttempt.current = null;
        setReply('');
        setViewerToast({ id: toastId, type: 'sent', text: 'Message sent' });
      }
      Keyboard.dismiss();
    } finally {
      sendingReply.current = false;
    }
  };

  const like = () => {
    if (!story) return;
    const next = !liked[story.id];
    // The store flips the heart to solid red before the request leaves.
    toggleLike(story.id, (result) => {
      if (!result?.threadId) return;
      void useDmStore.getState().syncThreads();
      if (result.aiReplying) watchAiReply(result.threadId);
    });
    if (next) {
      heartScale.setValue(0.75);
      Animated.sequence([
        Animated.spring(heartScale, { toValue: 1.35, useNativeDriver: true, speed: 40, bounciness: 10 }),
        Animated.spring(heartScale, { toValue: 1, useNativeDriver: true, speed: 28, bounciness: 6 }),
      ]).start();
    } else {
      heartScale.setValue(1);
    }
  };

  const share = async () => {
    if (!story) return;
    try {
      await Share.share({ message: storyShareMessage(story), url: storyShareUrl(story) });
    } catch {
      flash('Could not share');
    }
  };

  const addToStory = async () => {
    if (!story || resharing) return;
    setResharing(true);
    setPaused(true);
    try {
      await reshareStory(story.remoteId ?? story.id);
      await useStoryStore.getState().syncFromServer();
      flash('Added to your story');
      go('/home');
    } catch {
      flash('Could not share this story. It may no longer be available.');
      setPaused(false);
    } finally {
      setResharing(false);
    }
  };

  if (!story) {
    const isOtherUser = Boolean(raw) && raw !== me;
    return (
      <View style={[styles.empty, { paddingTop: insets.top + 24 }]}>
        <Ionicons name="albums-outline" size={44} color={STORY.muted} />
        <Text style={styles.emptyTitle}>No story here</Text>
        <Text style={styles.emptyText}>
          {raw ? `@${raw} has no live story.` : 'Open a story from the home rings.'}
        </Text>
        <Pressable
          onPress={() => go(isOtherUser ? `/profile/${encodeURIComponent(raw!)}` : '/create-flow/gallery?mode=story')}
          style={styles.primary}>
          <Text style={styles.primaryText}>{isOtherUser ? 'View profile' : 'Open the camera'}</Text>
        </Pressable>
        <Pressable onPress={() => goBack('/home')} style={styles.secondary}>
          <Text style={styles.secondaryText}>Close</Text>
        </Pressable>
      </View>
    );
  }

  // The story queue is for your own stories and accounts you follow only.
  if (owner && owner !== me && followingHydrated && !following.includes(owner)) {
    return (
      <View style={[styles.empty, { paddingTop: insets.top + 24 }]}>
        <Ionicons name="person-add-outline" size={44} color={STORY.muted} />
        <Text style={styles.emptyTitle}>Follow @{owner} to see their story</Text>
        <Text style={styles.emptyText}>Stories from accounts you do not follow are not shown.</Text>
        <Pressable onPress={() => goBack('/home')} style={styles.secondary}>
          <Text style={styles.secondaryText}>Close</Text>
        </Pressable>
      </View>
    );
  }

  /*
   * Privacy: blocked accounts cannot view a story (the API answers 403).
   * Close Friends stories reach only the people on that list; everyone else
   * sees the notice instead of the photo.
   */
  if (!isMine && blocked.includes(owner)) {
    return (
      <View style={[styles.empty, { paddingTop: insets.top + 24 }]}>
        <Ionicons name="ban-outline" size={44} color={STORY.muted} />
        <Text style={styles.emptyTitle}>Story unavailable</Text>
        <Text style={styles.emptyText}>This account is blocked, so this story cannot be viewed.</Text>
        <Pressable onPress={() => goBack('/home')} style={styles.secondary}>
          <Text style={styles.secondaryText}>Close</Text>
        </Pressable>
      </View>
    );
  }

  if (
    story.audience === 'close_friends' &&
    !isMine &&
    !story.visibilityVerified &&
    // The owner's list decides, not the viewer's own list.
    !canSeeCloseFriendsContent(owner, me)
  ) {
    return (
      <View style={[styles.empty, { paddingTop: insets.top + 24 }]}>
        <Ionicons name="star-outline" size={44} color={STORY.green} />
        <Text style={styles.emptyTitle}>This story is for Close Friends</Text>
        <Text style={styles.emptyText}>Only the people on this Close Friends list can see it.</Text>
        <Pressable onPress={() => goBack('/home')} style={styles.secondary}>
          <Text style={styles.secondaryText}>Close</Text>
        </Pressable>
      </View>
    );
  }

  /*
   * Block gate: a blocked person can never see my story, and I can never see
   * theirs. The viewer closes into "User not found" instead of the photo.
   */
  if (
    owner !== me &&
    (blockedEntries.some((entry) => entry.username === owner) ||
      blockedByOthers.includes(owner))
  ) {
    return (
      <View style={[styles.empty, { paddingTop: insets.top + 24 }]}>
        <Ionicons name="person-outline" size={44} color={STORY.muted} />
        <Text style={styles.emptyTitle}>User not found</Text>
        <Text style={styles.emptyText}>This user may have blocked you or deleted their account.</Text>
        <Pressable onPress={() => goBack('/home')} style={styles.secondary}>
          <Text style={styles.secondaryText}>Close</Text>
        </Pressable>
      </View>
    );
  }

  /*
   * Privacy: a private account hides its story from non-followers. The deep
   * link opens this notice, not the photo. Followers and the owner pass.
   */
  if (!isMine && user?.isPrivate && !following.includes(owner)) {
    const requested = usePrivateStore.getState().requested.includes(owner);
    return (
      <View style={[styles.empty, { paddingTop: insets.top + 24 }]}>
        <Ionicons name="lock-closed-outline" size={44} color={STORY.muted} />
        <Text style={styles.emptyTitle}>This story is from a private account</Text>
        <Text style={styles.emptyText}>Follow @{owner} to see their stories.</Text>
        <Pressable
          onPress={() => {
            void (async () => {
              if (requested) {
                await usePrivateStore.getState().cancelRequest(owner);
                flash('Follow request cancelled');
              } else {
                await usePrivateStore.getState().sendFollowRequest(owner);
                flash('Follow request sent');
              }
            })();
          }}
          style={styles.primary}
          accessibilityRole="button">
          <Text style={styles.primaryText}>{requested ? 'Requested' : 'Follow'}</Text>
        </Pressable>
        <Pressable onPress={() => goBack('/home')} style={styles.secondary}>
          <Text style={styles.secondaryText}>Close</Text>
        </Pressable>
      </View>
    );
  }

  // Both pages sit side by side on the faces of a cube while the viewer moves
  // to another person. `turn` runs from 0 to 1 for the next person and from 0
  // to -1 for the previous one: the current page turns away on its Y axis as
  // the other person's page turns in, with a soft shadow on the folding edge.
  // When the move ends, the incoming page takes the current slot and `turn`
  // returns to 0.
  const cubePerspective = Math.max(800, width * 2);
  const currentX = turn.interpolate({ inputRange: [-1, 0, 1], outputRange: [width * 0.35, 0, -width * 0.35] });
  const currentRotateY = turn.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ['70deg', '0deg', '-70deg'],
  });
  const currentShade = turn.interpolate({ inputRange: [-1, 0, 1], outputRange: [0.3, 0, 0.3] });
  const neighborSide = neighbor?.side ?? 1;
  const neighborX = turn.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: neighborSide === 1 ? [width * 1.35, width * 0.35, 0] : [0, -width * 0.35, -width * 1.35],
  });
  const neighborRotateY = turn.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: neighborSide === 1 ? ['-70deg', '70deg', '0deg'] : ['0deg', '-70deg', '70deg'],
  });
  const neighborShade = turn.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: neighborSide === 1 ? [0.3, 0.3, 0] : [0, 0.3, 0],
  });
  const neighborEntry = neighbor ? queue[neighbor.index] : undefined;
  const neighborStory = neighborEntry?.story;
  const neighborOwner = neighborEntry?.owner ?? '';
  const neighborStories = neighborEntry
    ? queue.filter((entry) => entry.owner === neighborEntry.owner).map((entry) => entry.story)
    : [];
  const neighborIndex = neighborStory
    ? Math.max(0, neighborStories.findIndex((item) => item.id === neighborStory.id))
    : 0;
  const neighborIsMine = neighborOwner === me;
  const neighborCanReply =
    Boolean(neighborStory) &&
    !neighborIsMine &&
    neighborStory?.replyPrivacy !== 'off' &&
    neighborStory?.canReply !== false;

  return (
    <View style={[styles.screen, cardLifted || dismissing ? styles.screenClear : null]} {...swipe.panHandlers}>
      <StatusBar style="light" />
      <Animated.View
        pointerEvents={dismissing ? 'none' : 'auto'}
        style={[
          styles.page,
          {
            opacity: fade,
            borderRadius: closeRadius,
            overflow: 'hidden',
            transform: [{ translateX: closeX }, { translateY: closeY }, { scale: closeScale }],
          },
        ]}>
      <Animated.View
        style={[
          styles.page,
          { opacity: 1 },
          {
            transform: [
              { perspective: cubePerspective },
              { translateX: currentX },
              { rotateY: currentRotateY },
            ],
          },
        ]}
        pointerEvents={neighbor ? 'none' : 'auto'}>
        <StoryPage
          story={story}
          owner={owner}
          stories={stories}
          index={index}
          progress={progress}
          paused={paused}
          mediaKey={slideToken}
          warmStories={warmStories}
          mediaPaused={!focused || isPaused || flipping || moreOpen || viewersOpen || shareOpen}
          soundtrackPlaying={focused && !muted && !isPaused && !moreOpen && !viewersOpen && !shareOpen}
          overlaysPaused={!focused || isPaused || moreOpen || viewersOpen || shareOpen}
          muted={muted}
          holding={holding}
          isMine={isMine}
          canReply={canReply}
          viewCount={viewCount}
          reply={reply}
          heartScale={heartScale}
          resharing={resharing}
          replyInputRef={replyInputRef}
          onMediaReady={() => setReadyToken(story.id)}
          onMediaError={() => setErrorToken(slideToken)}
          onMediaProgress={(positionMs, durationMs) => { if (durationMs > 0) setProgress(Math.min(1, positionMs / Math.min(60000, durationMs))); if (durationMs > 0) setMediaDurationMs(durationMs); }}
          onMediaEnded={() => { if (mediaReady) nextRef.current(); }}
          toggleMute={toggleMute}
          setPaused={setPaused}
          setReply={setReply}
          submitReply={() => void submitReply()}
          like={like}
          setShareOpen={setShareOpen}
          setMoreOpen={setMoreOpen}
          close={close}
          setViewersTab={setViewersTab}
          setViewersOpen={setViewersOpen}
          addToStory={() => void addToStory()}
          held={held}
          setHolding={setHolding}
          next={next}
          previous={previous}
        />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.cubeShade, { opacity: currentShade }]} />
      </Animated.View>

      {neighbor && neighborStory ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.page,
            {
              transform: [
                { perspective: cubePerspective },
                { translateX: neighborX },
                { rotateY: neighborRotateY },
              ],
            },
          ]}>
          <StoryPage
            story={neighborStory}
            owner={neighborOwner}
            stories={neighborStories}
            index={neighborIndex}
            progress={0}
            paused={false}
            mediaKey={`${neighbor.index}:${neighborStory.id}`}
            warmStories={neighborStory ? [neighborStory] : []}
            mediaPaused
            soundtrackPlaying={false}
            overlaysPaused
            muted={muted}
            holding={false}
            isMine={neighborIsMine}
            canReply={neighborCanReply}
            viewCount={Math.max(neighborStory.viewers.length, neighborStory.viewCount ?? 0)}
            reply=""
            interactive={false}
            heartScale={heartScale}
          />
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.cubeShade, { opacity: neighborShade }]} />
        </Animated.View>
      ) : null}
      </Animated.View>

      {/* Bottom-center toast above the reply pill: never blocks story taps on success. */}
      {viewerToast ? (
        <Animated.View
          pointerEvents={viewerToast.type === 'error' ? 'box-none' : 'none'}
          style={[
            styles.viewerToastWrap,
            { bottom: Math.max(insets.bottom, 14) + 6 + (Platform.OS === 'ios' ? 0 : keyboardHeight) + 68, opacity: viewerToastOpacity },
          ]}
        >
          <Pressable
            disabled={viewerToast.type !== 'error'}
            onPress={() => void submitReply()}
            style={[
              styles.viewerToast,
              { backgroundColor: viewerToast.type === 'error' ? '#ED4956' : 'rgba(38,38,38,0.94)' },
            ]}
            accessibilityRole={viewerToast.type === 'error' ? 'button' : 'text'}
            accessibilityLabel={viewerToast.text}>
            {viewerToast.type === 'sent' ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
            <Text style={styles.viewerToastText}>{viewerToast.text}</Text>
          </Pressable>
        </Animated.View>
      ) : null}

      {/* More sheet: other people get Mute, Report and View profile. */}

      <Modal visible={moreOpen} transparent animationType="slide" onRequestClose={() => setMoreOpen(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setMoreOpen(false)} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>Story options</Text>
          {isMine ? (
            <>
              <SheetRow
                icon="heart-outline"
                label={`Likes (${story.likes})`}
                onPress={() => {
                  setMoreOpen(false);
                  go(`/story/${story.id}/likes`);
                }}
              />
              <SheetRow
                icon="chatbubble-outline"
                label={`Replies (${story.replies})`}
                onPress={() => {
                  setMoreOpen(false);
                  go(`/story/${story.id}/replies`);
                }}
              />
              <SheetRow
                icon="add-circle-outline"
                label="Add to highlight"
                onPress={() => {
                  setMoreOpen(false);
                  go(`/profile/${me}/highlight/create?storyId=${encodeURIComponent(story.remoteId ?? story.id)}`);
                }}
              />
              <SheetRow
                icon="download-outline"
                label="Save to archive"
                onPress={() => {
                  archiveStory(story.id);
                  setMoreOpen(false);
                  flash('Saved to archive');
                }}
              />
              <SheetRow
                icon="trash-outline"
                label="Delete story"
                onPress={() => {
                  setMoreOpen(false);
                  void deleteStory(story.id).then((deleted) => {
                    if (!deleted) showDeleteError('story');
                  });
                  close();
                }}
              />
            </>
          ) : (
            <>
              <SheetRow
                icon="volume-mute-outline"
                label="Mute"
                onPress={() => {
                  useBlockMuteStore.getState().muteUser(owner, { muteStory: true });
                  setMoreOpen(false);
                  flash(`Muted @${owner}'s stories`);
                }}
              />
              <SheetRow
                icon="flag-outline"
                label="Report"
                onPress={() => {
                  setMoreOpen(false);
                  go(`/report/story/${owner}`);
                }}
              />
              {canModerate ? (
                <SheetRow
                  icon="trash-outline"
                  label="Delete story as moderator"
                  onPress={() => {
                    setMoreOpen(false);
                    setModerationOpen(true);
                  }}
                />
              ) : null}
              <SheetRow
                icon="person-outline"
                label="View profile"
                onPress={() => {
                  setMoreOpen(false);
                  go(`/profile/${owner}`);
                }}
              />
            </>
          )}
          {isMine ? (
            <>
              <SheetRow
                icon="link-outline"
                label="Copy link"
                onPress={async () => {
                  await Clipboard.setStringAsync(storyShareUrl(story));
                  setMoreOpen(false);
                  flash('Link copied');
                }}
              />
              <SheetRow
                icon="share-social-outline"
                label="Share"
                onPress={() => {
                  setMoreOpen(false);
                  void share();
                }}
              />
            </>
          ) : null}
          <Pressable onPress={() => setMoreOpen(false)} style={styles.cancel}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      </Modal>

      {moderationOpen && story ? (
        <ModerationDeleteDialog
          visible
          kind="story"
          username={owner}
          onClose={() => setModerationOpen(false)}
          onDelete={async (reason, note) => {
            const deleted = await deleteStory(story.id, reason, note);
            if (!deleted) { showDeleteError('story'); return false; }
            close();
            return true;
          }}
        />
      ) : null}

      {/* Send the story to a chat: the plane button. */}
      <Modal visible={shareOpen} transparent animationType="slide" onRequestClose={() => setShareOpen(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setShareOpen(false)} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>Send to</Text>
          {Object.values(users)
            .filter((person) => person.username !== me && person.username !== owner)
            .slice(0, 6)
            .map((person) => (
              <Pressable
                key={person.username}
                onPress={() => {
                  const dm = useDmStore.getState();
                  const threadId = dm.ensureThreadWith(person.username);
                  if (threadId) {
                    dm.send(threadId, {
                      kind: 'story',
                      storyId: story.id,
                      username: owner,
                      media: story.image,
                    });
                    flash(`Sent to @${person.username}`);
                  }
                  setShareOpen(false);
                }}
                style={styles.personRow}
                accessibilityRole="button"
                accessibilityLabel={`Send story to ${person.username}`}
              >
                <Avatar source={person.avatar} name={person.username} size={40} />
                <Text style={styles.personName}>{person.username}</Text>
                <Ionicons name="paper-plane" size={18} color={STORY.text} />
              </Pressable>
            ))}
          <Pressable onPress={() => setShareOpen(false)} style={styles.cancel}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      </Modal>

      {/* Who watched: the sheet slides up from the view pill. */}
      <StoryViewersSheet
        story={story}
        visible={viewersOpen}
        initialTab={viewersTab}
        onClose={() => setViewersOpen(false)}
      />
    </View>
  );
}

const noop = () => {};
const noopBool = (_value: boolean) => {};
const noopText = (_text: string) => {};
const noopTab = (_tab: ViewerTab) => {};
const noopProgress = (_positionMs: number, _durationMs: number) => {};

type StoryPageProps = {
  story: Story;
  owner: string;
  stories: Story[];
  index: number;
  progress: number;
  paused: boolean;
  mediaKey: string;
  warmStories: Story[];
  mediaPaused: boolean;
  soundtrackPlaying: boolean;
  overlaysPaused: boolean;
  muted: boolean;
  holding: boolean;
  isMine: boolean;
  canReply: boolean;
  viewCount: number;
  reply: string;
  heartScale: Animated.Value;
  interactive?: boolean;
  resharing?: boolean;
  replyInputRef?: RefObject<TextInput | null>;
  onMediaReady?: () => void;
  onMediaError?: () => void;
  onMediaProgress?: (positionMs: number, durationMs: number) => void;
  onMediaEnded?: () => void;
  toggleMute?: () => void;
  setPaused?: (value: boolean) => void;
  setReply?: (text: string) => void;
  submitReply?: () => void;
  like?: () => void;
  setShareOpen?: (open: boolean) => void;
  setMoreOpen?: (open: boolean) => void;
  close?: () => void;
  setViewersTab?: (tab: ViewerTab) => void;
  setViewersOpen?: (open: boolean) => void;
  addToStory?: () => void;
  held?: RefObject<boolean>;
  setHolding?: (value: boolean) => void;
  next?: () => void;
  previous?: () => void;
};

/** One story page: media, stickers, header and bottom bar for one person. */
function StoryPage(props: StoryPageProps) {
  const {
    story,
    owner,
    stories,
    index,
    progress,
    paused,
    warmStories,
    mediaPaused,
    soundtrackPlaying,
    overlaysPaused,
    muted,
    holding,
    isMine,
    canReply,
    viewCount,
    reply,
    heartScale,
    interactive = true,
    resharing = false,
    replyInputRef,
  } = props;
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const keyboardHeight = useKeyboardHeight();
  const { width, height } = useWindowDimensions();
  const brandFontReady = useBrandFont();
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const liked = useStoryStore((state) => state.liked);
  // Bind the page to the active story itself, not to the previous person's
  // render state. Ownership comes from the viewer, recomputed per story.
  const storyOwner = story.username || owner;
  const user = isMine ? users[me] : users[storyOwner];
  const isPaused = paused || holding;
  const typingReply = reply.trim().length > 0;
  const locationSticker = story.stickers.find((item) => item.type === 'location');
  const barMs = storyPlaybackDuration(story);
  const next = props.next ?? noop;
  const previous = props.previous ?? noop;
  const held: RefObject<boolean> = props.held ?? { current: false };
  const setHolding = props.setHolding ?? noop;
  const toggleMute = props.toggleMute ?? noop;
  const setPaused = props.setPaused ?? noop;
  const setReply = props.setReply ?? noopText;
  const submitReply = props.submitReply ?? noop;
  const like = props.like ?? noop;
  const setShareOpen = props.setShareOpen ?? noopBool;
  const setMoreOpen = props.setMoreOpen ?? noopBool;
  const close = props.close ?? noop;
  const setViewersTab = props.setViewersTab ?? noopTab;
  const setViewersOpen = props.setViewersOpen ?? noopBool;
  const addToStory = props.addToStory ?? noop;
  const onMediaReady = props.onMediaReady ?? noop;
  const onMediaError = props.onMediaError ?? noop;
  const onMediaProgress = props.onMediaProgress ?? noopProgress;
  const onMediaEnded = props.onMediaEnded ?? noop;
  // Keep nearby slides mounted and already loaded. Switching then shows the
  // warmed player instead of freezing the last frame or replaying the skeleton.
  const mountedStories = warmStories.some((item) => item.id === story.id) ? warmStories : [story, ...warmStories];

  // The editor saved the filter name and the strength; draw the same numbers.
  const storyParams = scaleParams(
    findBuiltIn(typeof story.filter === 'string' ? story.filter : null)?.params ?? {
      brightness: 1,
      contrast: 1,
      saturation: 1,
      warmth: 0,
      vignette: 0,
      grain: 0,
      fade: 0,
      sepia: 0,
      grayscale: 0,
      tintColor: '#FFFFFF',
      tintIntensity: 0,
      skinSmoothness: 0,
      whitening: 0,
      eyeEnlargement: 0,
      faceSlimming: 0,
    },
    0.9
  );

  return (
    <View style={styles.pageContent} pointerEvents={interactive ? 'auto' : 'none'}>
      <View style={[StyleSheet.absoluteFill, filterStyle(storyParams)]}>
        {/* The music level set in the editor, so the mix here is the mix viewers get. */}
        {story.music ? <StorySoundtrack key={story.id} trackId={story.music.id}
          volume={story.musicMuted ? 0 : story.musicVolume ?? 1} startTime={story.music.startTime}
          loop={story.kind === 'video' || story.kind === 'boomerang'}
          duration={story.kind === 'video' || story.kind === 'boomerang' ? undefined : barMs / 1000}
          playing={soundtrackPlaying} /> : null}
        {mountedStories.map((item) => {
          const current = item.id === story.id;
          return (
            <View
              key={item.id}
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, current ? styles.warmCurrent : styles.warmHidden]}>
              <StoryMedia
                story={item}
                active={current}
                muted={current ? muted : true}
                volume={item.videoVolume ?? 1}
                paused={current ? mediaPaused : true}
                onReady={current ? onMediaReady : undefined}
                onError={current ? onMediaError : undefined}
                onProgress={current ? onMediaProgress : undefined}
                onEnded={current ? onMediaEnded : undefined}
              />
            </View>
          );
        })}
      </View>

      {/* The editor filter, redrawn from the same numbers, at the same intensity. */}
      <FilterOverlay params={storyParams} />

      {/* Drawn strokes from the editor, as round brush dots. */}
      {story.drawings?.map((stroke) =>
        stroke.points.map((point, pointIndex) => (
          <View
            key={`${stroke.id}-${pointIndex}`}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: point.x * width - stroke.width / 2,
              top: point.y * height - stroke.width / 2,
              width: stroke.width,
              height: stroke.width,
              borderRadius: stroke.width / 2,
              backgroundColor: stroke.color,
              ...(stroke.pen === 'neon'
                ? {
                    shadowColor: stroke.color,
                    shadowOpacity: 1,
                    shadowRadius: 8,
                    shadowOffset: { width: 0, height: 0 },
                    elevation: 6,
                  }
                : null),
            }}
          />
        ))
      )}

      {/* Text stories: the words sit over their colour. */}
      {story.kind === 'text' && story.text ? (
        <View style={styles.textStory} pointerEvents="none">
          <Text style={styles.textStoryText}>{story.text}</Text>
        </View>
      ) : null}

      {/* Soft fades only behind the top header and the bottom reply bar. */}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0,0,0,0.58)', 'rgba(0,0,0,0.22)', 'rgba(0,0,0,0)']}
        locations={[0, 0.5, 1]}
        style={styles.topFade}
      />
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.3)', 'rgba(0,0,0,0.66)']}
        locations={[0, 0.5, 1]}
        style={styles.bottomFade}
      />

      {/* Tap zones: right 70% = next, left 30% = previous, hold = pause and
          hide the chrome. They sit under the header, the stickers and the
          bottom bar, so those controls still take their own taps. */}
      <View style={styles.tapRow}>
        <Pressable
          style={styles.tapLeft}
          accessibilityLabel="Previous story"
          delayLongPress={180}
          onPressIn={() => {
            held.current = false;
          }}
          onLongPress={() => {
            held.current = true;
            setHolding(true);
          }}
          onPressOut={() => {
            if (held.current) setHolding(false);
          }}
          onPress={() => {
            if (!held.current) previous();
          }}
        />
        <Pressable
          style={styles.tapRight}
          accessibilityLabel="Next story"
          delayLongPress={180}
          onPressIn={() => {
            held.current = false;
          }}
          onLongPress={() => {
            held.current = true;
            setHolding(true);
          }}
          onPressOut={() => {
            if (held.current) setHolding(false);
          }}
          onPress={() => {
            if (!held.current) next();
          }}
        />
      </View>

      {/* Text links sit above the story navigation tap zones. */}
      {story.texts?.map((layer) => (
        <View key={layer.id} pointerEvents={parseCaption(layer.text).some((part) => part.type !== 'text') ? 'box-none' : 'none'} style={[styles.textLayer, { left: `${layer.x * 100}%`, top: `${layer.y * 100}%` }]}>
          <StoryText layer={layer} interactive paused={overlaysPaused} />
        </View>
      ))}

      {/* Top: progress, avatar, username, time, close, more. */}
      <View style={[styles.top, { paddingTop: insets.top + 6 }, holding ? styles.chromeHidden : null]}>
        <StoryProgress count={stories.length} index={index} progress={progress} paused={isPaused} />
        <View style={styles.header}>
          <Pressable
            onPress={() => go(`/profile/${encodeURIComponent(storyOwner)}`)}
            style={styles.headerLeft}
            accessibilityRole="button"
            accessibilityLabel={`Open ${storyOwner}'s profile`}
          >
            <Avatar source={story.avatarUrl ?? user?.avatar} name={storyOwner} size={36} />
            <View style={styles.ownerLine}>
              <Text style={[styles.username, brandFontReady ? { fontFamily: BRAND_FONT } : null]} numberOfLines={1}>
                @{storyOwner}
              </Text>
              <VerifiedInline username={storyOwner} isVerified={Boolean(user?.isVerified || story.isVerified)} size={13} />
            </View>
            <Text style={styles.time}>{storyTimeAgo(story.createdAt)}</Text>
          </Pressable>
          <View style={styles.headerRight}>
            {story.music || story.kind === 'video' || story.kind === 'boomerang' ? (
              <Pressable onPress={toggleMute} style={styles.circleButton} accessibilityRole="button" accessibilityLabel={muted ? 'Turn story sound on' : 'Mute story sound'}>
                <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={22} color={STORY.text} />
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => setMoreOpen(true)}
              style={styles.circleButton}
              accessibilityRole="button"
              accessibilityLabel="More story options"
            >
              <Ionicons name="ellipsis-horizontal" size={20} color={STORY.text} />
            </Pressable>
            <Pressable
              onPress={close}
              style={styles.circleButton}
              accessibilityRole="button"
              accessibilityLabel="Close story"
            >
              <Ionicons name="close" size={22} color={STORY.text} />
            </Pressable>
          </View>
        </View>
        {/* Instagram style: the track sits under the username, on the left. */}
        {story.music ? (
          <Pressable
            onPress={() => go(`/reels/audio/${story.music?.id}`)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={styles.musicLine}
            accessibilityRole="link"
            accessibilityLabel={`Open audio ${story.music.title}`}
          >
            <Ionicons name="musical-notes" size={13} color={STORY.text} />
            <Text style={styles.musicLineText} numberOfLines={1}>
              {story.music.title} · {story.music.artist}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {story.originalUsername ? <Pressable onPress={() => go(`/profile/${encodeURIComponent(story.originalUsername!)}`)} style={{ position: 'absolute', top: insets.top + 82, left: 16, padding: 8, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.55)' }}><Text style={{ color: '#fff' }}>Shared from @{story.originalUsername}</Text></Pressable> : null}

      {story.canReshare ? <Pressable accessibilityRole="button" disabled={resharing} onPress={() => void addToStory()} style={{ position: 'absolute', bottom: Math.max(insets.bottom, 14) + 80, alignSelf: 'center', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.65)' }}><Text style={{ color: '#fff', fontWeight: '700' }}>{resharing ? 'Sharing…' : 'Add to your Story'}</Text></Pressable> : null}

      {/* Every sticker on the slide. */}
      <View style={styles.stickers} pointerEvents="box-none">
        {story.stickers.map((sticker) => (
          <StoryStickerView
            key={sticker.id}
            storyId={story.remoteId ?? story.id}
            sticker={sticker}
            isOwner={isMine}
            endsAt={new Date(new Date(story.createdAt).getTime() + 86_400_000).toISOString()}
            onAnswerFocus={setPaused}
          />
        ))}
      </View>

      {locationSticker?.type === 'location' ? <Pressable onPress={() => go(storyLocationPath(locationSticker))} accessibilityRole="link" accessibilityLabel={`View place ${locationSticker.name}`} style={{ position: 'absolute', alignSelf: 'center', bottom: Math.max(insets.bottom, 14) + 74, backgroundColor: theme.overlaySurface, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8 }}><Text style={{ color: theme.accent, fontWeight: '700', fontSize: 16 }}>View Place</Text></Pressable> : null}

      {/* Bottom: reply, heart, share (other people) or viewers + counts (you). */}
      {/* Android draws edge to edge: the window does not shrink for the
          keyboard, so the reply field needs the height as bottom padding. */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[
          styles.bottom,
          holding ? styles.chromeHidden : null,
          {
            paddingBottom:
              Math.max(insets.bottom, 14) + 6 + (Platform.OS === 'ios' ? 0 : keyboardHeight),
          },
        ]}
      >
        {isMine ? (
          // Your own story: viewers, likes and insights only, never a reply box.
          <View style={styles.ownRow}>
            <Pressable
              onPress={() => {
                setViewersTab('viewers');
                setViewersOpen(true);
              }}
              style={styles.viewPill}
              accessibilityRole="button"
              accessibilityLabel={`${viewCount} views. Tap to see who watched`}
            >
              <Ionicons name="eye" size={19} color={STORY.text} />
              <Text style={styles.viewPillText}>{`${viewCount} ${
                viewCount === 1 ? 'View' : 'Views'
              }`}</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setViewersTab('likes');
                setViewersOpen(true);
              }}
              style={styles.viewPill}
              accessibilityRole="button"
              accessibilityLabel={`${story.likes} likes. Tap to see who liked`}
            >
              <Ionicons name="heart" size={18} color={STORY.text} />
              <Text style={styles.viewPillText}>{`${story.likes} ${
                story.likes === 1 ? 'Like' : 'Likes'
              }`}</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setMoreOpen(false);
                go(buildStoryInsightsLink(story.remoteId ?? story.id));
              }}
              style={styles.viewPill}
              accessibilityRole="button"
              accessibilityLabel="Open story insights"
            >
              <Ionicons name="stats-chart" size={18} color={STORY.text} />
              <Text style={styles.viewPillText}>Insights</Text>
            </Pressable>
          </View>
        ) : canReply ? (
          <View style={styles.replyRow}>
            <View style={[styles.replyBox, { height: width < 380 ? 40 : width > 430 ? 48 : 44 }]}>
              <TextInput
                ref={replyInputRef}
                editable={interactive}
                value={reply}
                onChangeText={setReply}
                onFocus={() => setPaused(true)}
                onBlur={() => setPaused(false)}
                onSubmitEditing={() => void submitReply()}
                placeholder={`Reply to ${storyOwner}...`}
                placeholderTextColor="rgba(255,255,255,0.75)"
                style={styles.replyInput}
                returnKeyType="send"
                autoCapitalize="sentences"
                accessibilityLabel={`Reply to ${storyOwner}`}
              />
            </View>
            <Pressable
              onPress={like}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={liked[story.id] ? 'Unlike story' : 'Like story'}
            >
              <Animated.View style={{ transform: [{ scale: heartScale }] }}>
                <Ionicons
                  name={liked[story.id] ? 'heart' : 'heart-outline'}
                  size={28}
                  color={liked[story.id] ? STORY.heart : STORY.text}
                />
              </Animated.View>
            </Pressable>
            {typingReply ? (
              <Pressable
                onPress={() => void submitReply()}
                hitSlop={6}
                style={styles.sendButton}
                accessibilityRole="button"
                accessibilityLabel="Send reply"
              >
                <Text style={styles.sendButtonText}>Send</Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => setShareOpen(true)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Send story to a friend"
              >
                <Ionicons name="paper-plane-outline" size={25} color={STORY.text} />
              </Pressable>
            )}
          </View>
        ) : null}

        {(() => {
          if (!story.caption) return null;
          const mediaPaths = [
            typeof story.image === 'string' ? story.image : '',
            typeof story.video === 'string' ? story.video : '',
            typeof story.avatarUrl === 'string' ? story.avatarUrl : '',
          ];
          const rawStory = story as { isAi?: boolean; is_ai?: number | boolean | null };
          const rawUser = user as { isAi?: boolean; is_ai?: number | boolean | null } | undefined;
          const isAiStory =
            Boolean(rawStory.isAi || rawStory.is_ai || rawUser?.isAi || rawUser?.is_ai) ||
            mediaPaths.some((url) => /\/media\/ai-(character|scheduled)\//i.test(url));
          if (isAiStory) return null;
          return <Text style={styles.caption}>{story.caption}</Text>;
        })()}
      </KeyboardAvoidingView>
    </View>
  );
}

function SheetRow({
  icon,
  label,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.sheetRow} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={21} color={STORY.text} />
      <Text style={styles.sheetRowText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#000000',
  },
  screenClear: {
    backgroundColor: 'transparent',
  },
  preloadLayer: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
    overflow: 'hidden',
  },
  page: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000000',
  },
  pageContent: {
    flex: 1,
    backgroundColor: '#000000',
  },
  cubeShade: {
    backgroundColor: '#000000',
  },
  warmCurrent: {
    zIndex: 1,
  },
  warmHidden: {
    zIndex: 0,
  },
  topFade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 170,
  },
  bottomFade: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 220,
  },
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  ownerLine: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, minWidth: 0 },
  username: {
    color: STORY.text,
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
    minWidth: 0,
  },
  time: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 12,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  // Same 44 px circle as the top icons of the story editor.
  circleButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tapRow: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
  },
  tapLeft: {
    flex: 0.3,
  },
  tapRight: {
    flex: 0.7,
  },
  chromeHidden: {
    opacity: 0,
  },
  stickers: {
    ...StyleSheet.absoluteFillObject,
  },
  filterTint: {
    ...StyleSheet.absoluteFillObject,
  },
  textLayer: {
    position: 'absolute',
    maxWidth: '78%',
    transform: [{ translateX: '-50%' }, { translateY: '-50%' }],
  },
  textStory: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 34,
  },
  textStoryText: {
    color: STORY.text,
    fontSize: 30,
    lineHeight: 38,
    fontWeight: '700',
    textAlign: 'center',
  },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    gap: 8,
  },
  replyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  // The reply pill: black at 70 %, fully rounded, as the editor's pills are.
  replyBox: {
    flex: 1,
    height: 46,
    borderRadius: 25,
    justifyContent: 'center',
    paddingHorizontal: 18,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  replyInput: {
    color: STORY.text,
    fontSize: 14,
    paddingVertical: 4,
  },
  sendButton: {
    minWidth: 48,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  sendButtonText: {
    color: STORY.text,
    fontSize: 15,
    fontWeight: '700',
  },
  viewerToastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 20,
  },
  viewerToast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 34,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  viewerToastText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  // Under the username, aligned with it (avatar 36 + gap 8).
  musicLine: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginLeft: 44,
    marginTop: 3,
    maxWidth: '75%',
    paddingVertical: 2,
  },
  musicLineText: {
    color: STORY.text,
    fontSize: 12,
    fontWeight: '600',
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowRadius: 4,
    textShadowOffset: { width: 0, height: 1 },
  },
  caption: {
    color: STORY.text,
    fontSize: 13,
    textAlign: 'center',
    opacity: 0.9,
  },
  ownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
  },
  // Your own story: eye, the count and the arrow up to the viewers sheet.
  viewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    borderRadius: 25,
    paddingHorizontal: 18,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  viewPillText: {
    color: STORY.text,
    fontSize: 14,
    fontWeight: '600',
  },
  empty: {
    flex: 1,
    backgroundColor: STORY.background,
    alignItems: 'center',
    paddingHorizontal: 28,
    gap: 10,
  },
  emptyTitle: {
    color: STORY.text,
    fontSize: 20,
    fontWeight: '700',
  },
  emptyText: {
    color: STORY.muted,
    fontSize: 14,
    textAlign: 'center',
  },
  primary: {
    marginTop: 12,
    backgroundColor: STORY.blue,
    borderRadius: 10,
    paddingHorizontal: 22,
    paddingVertical: 11,
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  secondary: {
    padding: 10,
  },
  secondaryText: {
    color: STORY.text,
    fontSize: 14,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  sheet: {
    backgroundColor: STORY.sheet,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 8,
    paddingHorizontal: 16,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#5A5A5A',
  },
  sheetTitle: {
    color: STORY.text,
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
    paddingVertical: 12,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: STORY.sheetBorder,
  },
  sheetRowText: {
    color: STORY.text,
    fontSize: 15,
  },
  cancel: {
    marginTop: 8,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: STORY.input,
  },
  cancelText: {
    color: STORY.text,
    fontSize: 15,
    fontWeight: '600',
  },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 9,
  },
  personName: {
    flex: 1,
    color: STORY.text,
    fontSize: 15,
    fontWeight: '600',
  },
});
