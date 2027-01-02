/**
 * Instagram-style story viewer (branch: new-instagram-design).
 *
 * Behaviour, modelled on how Instagram stories work from the viewer's side:
 *  - Full-screen media (photo, video or text), one segmented progress bar per item.
 *  - Tap the right side = next item, left side = previous item.
 *  - Press and hold = pause (the bar and any video freeze; resume uses the time left).
 *  - Items advance on their own when the timer ends. A video ends when it reaches its end.
 *  - Swipe down = close. Last item finished = next person, or close.
 *  - A broken photo or video never closes the viewer: it is skipped to the next item.
 *
 * This component only knows about props. It does not read any store, so the
 * old viewer keeps working untouched while this is built and tested.
 */
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Modal,
  Platform,
  Share,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { generateStoryLink } from '@/utils/deepLink';
import { shortAgo } from './storyInsights';
import { brokenItemAction } from './brokenItem';
import { StoryActivitySheet, type StoryActivityViewer } from './StoryActivitySheet';
import { StoryHeader, StoryProgressBar, StoryReplyBar, type StoryRingState } from './ui';

/** Touch target size used across the app (lib/layout.ts). */
const TOUCH_TARGET = 48;
/** How long a photo or text item stays on screen when the person does not touch it. */
export const IG_STORY_PHOTO_MS = 5000;
/** How long a broken item stays on screen before the viewer moves on. */
const BROKEN_ITEM_MS = 800;
/** Pulling down this far (px) closes the viewer. */
const SWIPE_CLOSE_PX = 120;
/** Swiping sideways this far (px) moves to the next or previous person. */
const SWIPE_CHANGE_PX = 60;

export type IgStoryItem =
  | {
      id: string;
      /** Server id, used for the insights screen. */
      remoteId?: string;
      liked?: boolean;
      /** Song on the story, shown under the name. */
      music?: { title: string; artist: string };
      kind: 'photo';
      /** Photo URL. */
      mediaUrl: string;
      createdAt: string;
      durationMs?: number;
    }
  | {
      id: string;
      remoteId?: string;
      liked?: boolean;
      /** Song on the story, shown under the name. */
      music?: { title: string; artist: string };
      kind: 'video';
      /** Video URL, or a bundled asset (number). */
      source: VideoSource;
      /** Poster shown until the first frame; optional. */
      posterUrl?: string;
      createdAt: string;
      /** Used for the progress bar. Videos with no length fall back to the photo time. */
      durationMs?: number;
    }
  | {
      id: string;
      remoteId?: string;
      liked?: boolean;
      /** Song on the story, shown under the name. */
      music?: { title: string; artist: string };
      kind: 'text';
      text: string;
      background: string;
      createdAt: string;
      durationMs?: number;
    };

export type IgStoryOwner = {
  username: string;
  avatarUrl?: string | null;
  /** Ring colour: unseen gradient, seen grey, or close friends green. */
  ringState?: StoryRingState;
  /** Opens the person's profile when their name or avatar is tapped. */
  onPress?: () => void;
  /** True when the signed-in person owns these stories: shows the owner bar. */
  isMine?: boolean;
};

export type InstagramStoryViewerProps = {
  owner: IgStoryOwner;
  items: IgStoryItem[];
  /** Index of the item to open on. */
  startIndex?: number;
  /** Called when the last item of this person finishes or the person taps right at the end. */
  onFinishOwner: () => void;
  /** Called when the person taps left on the first item. */
  onPreviousOwner?: () => void;
  /** Close the viewer (swipe down, or after the last item). */
  onClose: () => void;
  /** Called when an item is shown on screen (for "seen"). */
  onItemShown?: (item: IgStoryItem) => void;
  /** Reads the real viewer rows for the Activity sheet. Owner only. */
  loadStoryActivity?: (item: IgStoryItem) => Promise<StoryActivityViewer[] | null>;
  /** Story boost. Omitted when the app has no story boost function; the Boost button is then hidden. */
  onBoostStory?: (item: IgStoryItem) => void;
  /** Heart button: like or unlike the item on screen. */
  onLike?: (item: IgStoryItem) => void;
  /** More sheet: delete the item on screen (owner only). */
  onDelete?: (item: IgStoryItem) => void;
  /** More sheet: add the story to a highlight. Omitted hides the Highlight row. */
  onHighlightStory?: (item: IgStoryItem) => void;
  /** More sheet: share the story as a post. Omitted hides the Share as post row. */
  onShareAsPost?: (item: IgStoryItem) => void;
  /** More sheet: mention people in the story. Omitted hides the Add mentions row. */
  onAddMentions?: (item: IgStoryItem) => void;
  /** More sheet: open story settings (owner only). */
  onOpenSettings?: () => void;
  /** Owner bar: start a new story. */
  onCreate?: () => void;
  /** Owner bar: up to two viewer photo URLs for the Activity avatars. */
  loadViewerAvatars?: (item: IgStoryItem) => Promise<string[]>;
  /** Sends a short reply to the item on screen. Optional: hides the reply bar when not given. */
  onReply?: (text: string, item: IgStoryItem) => void;
};

const SCREEN = Dimensions.get('window');

export function InstagramStoryViewer({
  owner,
  items,
  startIndex = 0,
  onFinishOwner,
  onPreviousOwner,
  onClose,
  onItemShown,
  loadStoryActivity,
  onBoostStory,
  onLike,
  onDelete,
  onHighlightStory,
  onShareAsPost,
  onAddMentions,
  onOpenSettings,
  onCreate,
  loadViewerAvatars,
  onReply,
}: InstagramStoryViewerProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [viewerAvatars, setViewerAvatars] = useState<string[]>([]);
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(() => Math.min(Math.max(startIndex, 0), Math.max(items.length - 1, 0)));
  const [paused, setPaused] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  const animation = useRef<Animated.CompositeAnimation | null>(null);
  const remainingRef = useRef(0);
  const swipeY = useRef(new Animated.Value(0)).current;
  // The swipe handler is created once, so it reads the latest callbacks from here.
  const latest = useRef({ onFinishOwner, onPreviousOwner, onClose });
  latest.current = { onFinishOwner, onPreviousOwner, onClose };

  const current = items[index];
  const durationFor = useCallback(
    (item?: IgStoryItem) => (item?.durationMs && item.durationMs > 0 ? item.durationMs : IG_STORY_PHOTO_MS),
    []
  );

  const goNext = useCallback(() => {
    if (index < items.length - 1) {
      setIndex((value) => value + 1);
    } else {
      onFinishOwner();
    }
  }, [index, items.length, onFinishOwner]);

  const goPrevious = useCallback(() => {
    if (index > 0) {
      setIndex((value) => value - 1);
    } else {
      onPreviousOwner?.();
    }
  }, [index, onPreviousOwner]);

  // Start the progress bar for the current item, counting again from zero.
  useEffect(() => {
    if (!current) return;
    onItemShown?.(current);
    if (owner.isMine && loadViewerAvatars) {
      let alive = true;
      loadViewerAvatars(current).then((urls) => alive && setViewerAvatars(urls)).catch(() => alive && setViewerAvatars([]));
      return () => {
        alive = false;
      };
    }
    progress.setValue(0);
    remainingRef.current = durationFor(current);
    if (!paused) startBar(remainingRef.current);
    return () => animation.current?.stop();
    // Only the item matters here; pause has its own effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, current?.id]);

  function startBar(ms: number) {
    animation.current?.stop();
    animation.current = Animated.timing(progress, { toValue: 1, duration: ms, useNativeDriver: false });
    animation.current.start(({ finished }) => {
      if (finished) goNext();
    });
  }

  // Pause freezes the bar; resume uses the time that is left, not the full length.
  useEffect(() => {
    if (!current) return;
    if (paused) {
      progress.stopAnimation((value: number) => {
        remainingRef.current = Math.max(0, (1 - value) * durationFor(current));
        animation.current?.stop();
      });
    } else if (remainingRef.current > 0) {
      startBar(remainingRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused]);

  const swipe = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => {
        const vertical = g.dy > 12 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5;
        const horizontal = Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5;
        return vertical || horizontal;
      },
      onPanResponderMove: (_, g) => {
        // Only the downward pull moves the screen; sideways moves change person.
        if (Math.abs(g.dx) <= Math.abs(g.dy)) swipeY.setValue(Math.max(0, g.dy));
      },
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) > Math.abs(g.dy)) {
          // Swipe left = next person, swipe right = previous person.
          if (g.dx < -SWIPE_CHANGE_PX) latest.current.onFinishOwner();
          else if (g.dx > SWIPE_CHANGE_PX) latest.current.onPreviousOwner?.();
          return;
        }
        if (g.dy > SWIPE_CLOSE_PX) {
          latest.current.onClose();
        } else {
          Animated.spring(swipeY, { toValue: 0, useNativeDriver: true }).start();
        }
      },
      onPanResponderTerminate: () => Animated.spring(swipeY, { toValue: 0, useNativeDriver: true }).start(),
    })
  ).current;

  // A broken item is skipped after a short pause. It never closes the viewer.
  const [brokenId, setBrokenId] = useState<string | null>(null);
  const skipBroken = useCallback(() => {
    animation.current?.stop();
    if (brokenItemAction(index, items.length) === 'skip') {
      setTimeout(goNext, BROKEN_ITEM_MS);
    } else if (current) {
      // Last item: stay on the card. Never close to Home by itself.
      setBrokenId(current.id);
    }
  }, [current, goNext, index, items.length]);

  if (!current) {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <Pressable onPress={onClose} style={styles.closeEmpty} accessibilityRole="button" accessibilityLabel="Close">
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
        <Text style={styles.empty}>No stories right now</Text>
      </View>
    );
  }

  return (
    <Animated.View style={[styles.root, { transform: [{ translateY: swipeY }] }]} {...swipe.panHandlers}>
      <ItemMedia key={current.id} item={current} paused={paused} onBroken={skipBroken} />
      {brokenId === current.id ? (
        <View style={styles.unavailable} accessibilityRole="alert">
          <Text style={styles.unavailableTitle}>Story unavailable</Text>
          <Text style={styles.unavailableBody}>This story could not be loaded.</Text>
        </View>
      ) : null}

      <StoryProgressBar count={items.length} index={index} progress={progress} top={insets.top + 6} />

      <View style={[styles.headerPosition, { top: insets.top + 18 }]}>
        <StoryHeader
          username={owner.username}
          avatarUrl={owner.avatarUrl}
          timeLabel={shortAgo(current.createdAt)}
          music={current.music ? `${current.music.artist} • ${current.music.title}` : undefined}
          ownBadge={owner.isMine}
          onMore={owner.isMine ? undefined : () => shareItem(current)}
          ringState={owner.ringState ?? 'seen'}
          onPressOwner={owner.onPress}
        />
      </View>

      {/* Tap zones. Press and hold pauses; a quick tap moves. */}
      <View style={styles.zones} pointerEvents="box-none">
        <Pressable
          style={styles.zoneLeft}
          onPress={goPrevious}
          onPressIn={() => setPaused(true)}
          onPressOut={() => setPaused(false)}
          accessibilityLabel="Previous story"
        />
        <Pressable
          style={styles.zoneRight}
          onPress={goNext}
          onPressIn={() => setPaused(true)}
          onPressOut={() => setPaused(false)}
          accessibilityLabel="Next story"
        />
      </View>

      {owner.isMine ? (
        <OwnerBar
          bottom={insets.bottom + 8}
          avatars={viewerAvatars}
          onActivity={() => {
            if (!current) return;
            setPaused(true);
            setActivityOpen(true);
          }}
          onCreate={onCreate}
          onSend={() => {
            if (current) shareItem(current);
          }}
          onMore={() => {
            setPaused(true);
            setMoreOpen(true);
          }}
        />
      ) : onReply ? (
        <View style={[styles.replyRow, { bottom: insets.bottom + 10 }]}>
          <StoryReplyBar
            placeholder="Send message"
            onFocusChange={setPaused}
            onSend={(text) => {
              if (current) onReply(text, current);
            }}
          />
          {onLike && current ? (
            <Pressable
              onPress={() => onLike(current)}
              style={styles.iconTarget}
              accessibilityRole="button"
              accessibilityLabel={current.liked ? 'Unlike story' : 'Like story'}
            >
              <Ionicons name={current.liked ? 'heart' : 'heart-outline'} size={28} color={current.liked ? '#EF4444' : '#FFFFFF'} />
            </Pressable>
          ) : null}
          {current ? (
            <Pressable onPress={() => shareItem(current)} style={styles.iconTarget} accessibilityRole="button" accessibilityLabel="Send story">
              <Ionicons name="paper-plane-outline" size={26} color="#FFFFFF" />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {owner.isMine && current ? (
        <StoryActivitySheet
          visible={activityOpen}
          item={current}
          onClose={() => {
            setActivityOpen(false);
            setPaused(false);
          }}
          loadViewers={loadStoryActivity ?? (async () => null)}
          onSend={() => {
            setActivityOpen(false);
            setPaused(false);
            shareItem(current);
          }}
          onDelete={
            onDelete
              ? () => {
                  setActivityOpen(false);
                  setPaused(false);
                  onDelete(current);
                }
              : undefined
          }
          onBoost={
            onBoostStory
              ? () => {
                  setActivityOpen(false);
                  setPaused(false);
                  onBoostStory(current);
                }
              : undefined
          }
        />
      ) : null}

      {owner.isMine && moreOpen && current ? (
        <MoreSheet
          item={current}
          ownerUsername={owner.username}
          bottom={insets.bottom}
          onClose={() => {
            setMoreOpen(false);
            setPaused(false);
          }}
          onDelete={
            onDelete
              ? () => {
                  setMoreOpen(false);
                  setPaused(false);
                  onDelete(current);
                }
              : undefined
          }
          onHighlight={
            onHighlightStory
              ? () => {
                  setMoreOpen(false);
                  setPaused(false);
                  onHighlightStory(current);
                }
              : undefined
          }
          onShareAsPost={
            onShareAsPost
              ? () => {
                  setMoreOpen(false);
                  setPaused(false);
                  onShareAsPost(current);
                }
              : undefined
          }
          onAddMentions={
            onAddMentions
              ? () => {
                  setMoreOpen(false);
                  setPaused(false);
                  onAddMentions(current);
                }
              : undefined
          }
          onSettings={
            onOpenSettings
              ? () => {
                  setMoreOpen(false);
                  setPaused(false);
                  onOpenSettings();
                }
              : undefined
          }
          onBoost={
            onBoostStory
              ? () => {
                  setMoreOpen(false);
                  setPaused(false);
                  onBoostStory(current);
                }
              : undefined
          }
        />
      ) : null}
    </Animated.View>
  );
}

/** The link to share for a story item: its photo, or its video when it is a URL. */
function shareItem(item: IgStoryItem) {
  const url = item.kind === 'photo' ? item.mediaUrl : item.kind === 'video' && typeof item.source === 'string' ? item.source : '';
  if (url) void Share.share({ message: url });
}

/** Bottom row for your own story: Activity (viewer avatars), Create, Send, More. */
function OwnerBar({
  bottom,
  avatars,
  onActivity,
  onCreate,
  onSend,
  onMore,
}: {
  bottom: number;
  avatars: string[];
  onActivity: () => void;
  onCreate?: () => void;
  onSend: () => void;
  onMore: () => void;
}) {
  const faces = [avatars[0] ?? null, avatars[1] ?? null];
  return (
    <>
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.65)']}
        style={[styles.ownerShade, { height: bottom + 120 }]}
      />
      <View style={[styles.ownerBar, { bottom }]}>
        <Pressable onPress={onActivity} style={styles.ownerItem} accessibilityRole="button" accessibilityLabel="Activity">
          <View style={styles.faces}>
            {faces.map((uri, i) => (
              <View key={i} style={[styles.face, i > 0 ? styles.faceOverlap : null]}>
                {uri ? <Image source={{ uri }} style={styles.faceImage} /> : null}
              </View>
            ))}
          </View>
          <Text style={styles.ownerLabel}>Activity</Text>
        </Pressable>
        {onCreate ? (
          <Pressable onPress={onCreate} style={styles.ownerItem} accessibilityRole="button" accessibilityLabel="Create a story">
            <Ionicons name="film-outline" size={26} color="#FFFFFF" />
            <Text style={styles.ownerLabel}>Create</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={onSend} style={styles.ownerItem} accessibilityRole="button" accessibilityLabel="Send">
          <Ionicons name="paper-plane-outline" size={26} color="#FFFFFF" />
          <Text style={styles.ownerLabel}>Send</Text>
        </Pressable>
        <Pressable onPress={onMore} style={styles.ownerItem} accessibilityRole="button" accessibilityLabel="More">
          <Ionicons name="ellipsis-vertical" size={24} color="#FFFFFF" />
          <Text style={styles.ownerLabel}>More</Text>
        </Pressable>
      </View>
    </>
  );
}

const DELETE_RED = '#ED4956';

/** The video or photo file behind a story item. Text stories have none. */
function storyMediaFor(item: IgStoryItem): { url: string; ext: string } | null {
  if (item.kind === 'photo') {
    return item.mediaUrl ? { url: item.mediaUrl, ext: 'jpg' } : null;
  }
  if (item.kind === 'video') {
    const source = item.source as unknown;
    let url = '';
    if (typeof source === 'string') url = source;
    else if (source && typeof source === 'object' && 'uri' in source) {
      url = String((source as { uri?: unknown }).uri ?? '');
    }
    return url ? { url, ext: 'mp4' } : null;
  }
  return null;
}

type MoreRow = {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  color?: string;
  onPress: () => void;
};

/**
 * More sheet: dark rounded sheet with a drag handle, a real icon + label per
 * row and a thin divider between rows. Delete is red and first. Rows whose
 * function is not available are not drawn, so no row is a dead tap.
 */
function MoreSheet({
  item,
  ownerUsername,
  bottom,
  onClose,
  onDelete,
  onHighlight,
  onShareAsPost,
  onAddMentions,
  onSettings,
  onBoost,
}: {
  item: IgStoryItem;
  ownerUsername: string;
  bottom: number;
  onClose: () => void;
  onDelete?: () => void;
  onHighlight?: () => void;
  onShareAsPost?: () => void;
  onAddMentions?: () => void;
  onSettings?: () => void;
  onBoost?: () => void;
}) {
  const [toast, setToast] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const sheetY = useRef(new Animated.Value(0)).current;
  const toastOpacity = useRef(new Animated.Value(0)).current;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!toast) return;
    toastOpacity.setValue(0);
    Animated.timing(toastOpacity, { toValue: 1, duration: 120, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(toastOpacity, { toValue: 0, duration: 180, useNativeDriver: true }).start(() =>
        setToast(null)
      );
    }, 1800);
    return () => clearTimeout(timer);
  }, [toast, toastOpacity]);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) => gesture.dy > 6,
      onPanResponderMove: (_, gesture) => {
        if (gesture.dy > 0) sheetY.setValue(gesture.dy);
      },
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dy > 90) {
          Animated.timing(sheetY, {
            toValue: 600,
            duration: 160,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }).start(() => closeRef.current());
        } else {
          Animated.spring(sheetY, { toValue: 0, useNativeDriver: true }).start();
        }
      },
    })
  ).current;

  const link = generateStoryLink(item.remoteId ?? item.id);
  const media = storyMediaFor(item);

  const copyLink = async () => {
    try {
      await Clipboard.setStringAsync(link);
      setToast('Link copied');
    } catch {
      setToast('Could not copy link');
    }
  };

  const share = async () => {
    try {
      await Share.share({ message: `View ${ownerUsername}'s story on Esogram\n${link}`, url: link });
    } catch {
      setToast('Could not open share sheet');
    }
  };

  const saveMedia = async () => {
    if (!media || saving) return;
    setSaving(true);
    try {
      if (Platform.OS === 'web') {
        const el = document.createElement('a');
        el.href = media.url;
        el.download = `esogram-story-${item.id}.${media.ext}`;
        el.target = '_blank';
        el.rel = 'noopener';
        document.body.appendChild(el);
        el.click();
        el.remove();
        setToast('Download started');
        return;
      }
      const FileSystem = await import('expo-file-system/legacy');
      const MediaLibrary = await import('expo-media-library');
      const permission = await MediaLibrary.requestPermissionsAsync(true);
      if (!permission.granted) {
        setToast('Allow photo access to save');
        return;
      }
      const target = `${FileSystem.cacheDirectory ?? ''}story-${item.id}.${media.ext}`;
      const downloaded = await FileSystem.downloadAsync(media.url, target);
      await MediaLibrary.saveToLibraryAsync(downloaded.uri);
      setToast(item.kind === 'video' ? 'Video saved to your phone' : 'Photo saved to your phone');
    } catch {
      setToast(item.kind === 'video' ? 'Could not save this video' : 'Could not save this photo');
    } finally {
      setSaving(false);
    }
  };

  // Row order matches the reference. A row with no function is left out.
  const rows: MoreRow[] = [];
  if (onDelete) {
    rows.push({ key: 'delete', label: 'Delete', icon: 'trash-outline', color: DELETE_RED, onPress: onDelete });
  }
  if (media) {
    rows.push({
      key: 'save',
      label: item.kind === 'video' ? 'Save video' : 'Save photo',
      icon: 'download-outline',
      onPress: () => void saveMedia(),
    });
  }
  if (onHighlight) rows.push({ key: 'highlight', label: 'Highlight', icon: 'heart-outline', onPress: onHighlight });
  if (onShareAsPost) {
    rows.push({ key: 'share-as-post', label: 'Share as post', icon: 'add-circle-outline', onPress: onShareAsPost });
  }
  rows.push({ key: 'copy-link', label: 'Copy link', icon: 'link-outline', onPress: () => void copyLink() });
  rows.push({ key: 'share', label: 'Share', icon: 'share-social-outline', onPress: () => void share() });
  if (onAddMentions) {
    rows.push({ key: 'add-mentions', label: 'Add mentions', icon: 'at-outline', onPress: onAddMentions });
  }
  if (onSettings) rows.push({ key: 'settings', label: 'Story settings', icon: 'settings-outline', onPress: onSettings });
  if (onBoost) rows.push({ key: 'boost', label: 'Boost story', icon: 'megaphone-outline', onPress: onBoost });

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.menuRoot}>
        <Pressable style={styles.sheetBackdrop} onPress={onClose} accessibilityLabel="Close menu" />
        <Animated.View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(bottom, 12) + 8, transform: [{ translateY: sheetY }] },
          ]}
        >
          <View style={styles.sheetDragArea} {...pan.panHandlers}>
            <View style={styles.sheetHandle} />
          </View>
          {rows.map((row, index) => (
            <View key={row.key}>
              {index > 0 ? <View style={styles.sheetDivider} /> : null}
              <Pressable
                onPress={row.onPress}
                disabled={row.key === 'save' && saving}
                style={styles.sheetRow}
                accessibilityRole="button"
                accessibilityLabel={row.label}
              >
                <View style={styles.sheetIcon}>
                  <Ionicons name={row.icon} size={24} color={row.color ?? '#FFFFFF'} />
                </View>
                <Text style={[styles.sheetLabel, row.color ? { color: row.color } : null]}>{row.label}</Text>
              </Pressable>
            </View>
          ))}
          {toast ? (
            <Animated.View style={[styles.menuToast, { opacity: toastOpacity }]} pointerEvents="none">
              <Text style={styles.menuToastText}>{toast}</Text>
            </Animated.View>
          ) : null}
        </Animated.View>
      </View>
    </Modal>
  );
}

/** The media for one item. Each kind has its own small view. */
function ItemMedia({
  item,
  paused,
  onBroken,
}: {
  item: IgStoryItem;
  paused: boolean;
  onBroken: () => void;
}) {
  if (item.kind === 'text') {
    return (
      <View style={[StyleSheet.absoluteFill, styles.textWrap, { backgroundColor: item.background }]}>
        <Text style={styles.textBody}>{item.text}</Text>
      </View>
    );
  }
  if (item.kind === 'video') {
    return <VideoItem source={item.source} posterUrl={item.posterUrl} paused={paused} onBroken={onBroken} />;
  }
  return (
    <Image
      source={{ uri: item.mediaUrl }}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      onError={onBroken}
    />
  );
}

function VideoItem({
  source,
  posterUrl,
  paused,
  onBroken,
}: {
  source: VideoSource;
  posterUrl?: string;
  paused: boolean;
  onBroken: () => void;
}) {
  const player = useVideoPlayer(source, (instance) => {
    instance.loop = false;
    instance.timeUpdateEventInterval = 0;
  });

  useEffect(() => {
    const subscription = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') onBroken();
    });
    return () => subscription.remove();
  }, [player, onBroken]);

  useEffect(() => {
    if (paused) player.pause();
    else player.play();
  }, [paused, player]);

  return (
    <View style={StyleSheet.absoluteFill}>
      {posterUrl ? <Image source={{ uri: posterUrl }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: SCREEN.width,
    height: '100%',
    backgroundColor: '#000000',
    overflow: 'hidden',
  },
  textWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  textBody: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
  },
  zones: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    zIndex: 2,
  },
  zoneLeft: {
    flex: 1,
  },
  zoneRight: {
    flex: 2,
  },
  closeEmpty: {
    position: 'absolute',
    top: 12,
    right: 8,
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
  },
  closeText: {
    color: '#FFFFFF',
    fontSize: 22,
  },
  insights: {
    position: 'absolute',
    left: 12,
    minHeight: TOUCH_TARGET,
    paddingHorizontal: 16,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.6)',
    justifyContent: 'center',
    zIndex: 4,
  },
  insightsText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
  headerPosition: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 3,
  },
  ownerShade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 3,
  },
  ownerBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'flex-end',
    zIndex: 4,
  },
  ownerItem: {
    flex: 1,
    minHeight: TOUCH_TARGET + 12,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  ownerLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 4,
  },
  faces: {
    flexDirection: 'row',
    height: 26,
    alignItems: 'center',
  },
  face: {
    width: 26,
    height: 26,
    borderRadius: 13,
    overflow: 'hidden',
    backgroundColor: '#4B4B4B',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  faceOverlap: {
    marginLeft: -9,
  },
  faceImage: {
    width: 26,
    height: 26,
  },
  replyRow: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 4,
  },
  iconTarget: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  sheet: {
    backgroundColor: '#1F1F1F',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 8,
    overflow: 'hidden',
  },
  sheetDragArea: {
    alignItems: 'center',
    paddingBottom: 10,
    minHeight: 28,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#8E8E8E',
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 68,
    paddingHorizontal: 16,
    gap: 16,
  },
  sheetIcon: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetLabel: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '500',
  },
  sheetDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#3A3A3A',
    marginLeft: 60,
    marginRight: 16,
  },
  menuToast: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 24,
    backgroundColor: 'rgba(0,0,0,0.86)',
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  menuToastText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  unavailable: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#000000',
    zIndex: 1,
  },
  unavailableTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  unavailableBody: {
    color: '#9CA3AF',
    fontSize: 14,
    marginTop: 6,
  },
  empty: {
    flex: 1,
    color: '#9CA3AF',
    textAlign: 'center',
    textAlignVertical: 'center',
    marginTop: 120,
  },
});
