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
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { timeAgoLabel } from '@/lib/mockStoryViewers';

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
      kind: 'photo';
      /** Photo URL. */
      mediaUrl: string;
      createdAt: string;
      durationMs?: number;
    }
  | {
      id: string;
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
      kind: 'text';
      text: string;
      background: string;
      createdAt: string;
      durationMs?: number;
    };

export type IgStoryOwner = {
  username: string;
  avatarUrl?: string | null;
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
  onReply,
}: InstagramStoryViewerProps) {
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(() => Math.min(Math.max(startIndex, 0), Math.max(items.length - 1, 0)));
  const [paused, setPaused] = useState(false);
  const [draft, setDraft] = useState('');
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
  const skipBroken = useCallback(() => {
    animation.current?.stop();
    setTimeout(goNext, BROKEN_ITEM_MS);
  }, [goNext]);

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

      {/* Progress bars: one per item. Finished bars are full, the current one fills. */}
      <View style={[styles.bars, { top: insets.top + 8 }]}>
        {items.map((item, i) => (
          <View key={item.id} style={styles.barTrack}>
            <Animated.View
              style={[
                styles.barFill,
                {
                  width:
                    i < index
                      ? '100%'
                      : i === index
                        ? progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] })
                        : '0%',
                },
              ]}
            />
          </View>
        ))}
      </View>

      <View style={[styles.header, { top: insets.top + 20 }]}>
        <View style={styles.avatar}>
          {owner.avatarUrl ? <Image source={{ uri: owner.avatarUrl }} style={styles.avatarImage} /> : null}
        </View>
        <Text style={styles.name} numberOfLines={1}>
          {owner.username}
        </Text>
        <Text style={styles.time}>{timeAgoLabel(current.createdAt)}</Text>
        <View style={{ flex: 1 }} />
        <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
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

      {onReply ? (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.replyWrap, { paddingBottom: insets.bottom + 8 }]}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onFocus={() => setPaused(true)}
            onBlur={() => setPaused(false)}
            placeholder={`Reply to ${owner.username}…`}
            placeholderTextColor="#9CA3AF"
            style={styles.replyInput}
            returnKeyType="send"
            onSubmitEditing={() => {
              const text = draft.trim();
              if (!text) return;
              if (current) onReply?.(text, current);
              setDraft('');
            }}
          />
        </KeyboardAvoidingView>
      ) : null}
    </Animated.View>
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
      contentFit="contain"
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
      {posterUrl ? <Image source={{ uri: posterUrl }} style={StyleSheet.absoluteFill} contentFit="contain" /> : null}
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />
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
  bars: {
    position: 'absolute',
    left: 8,
    right: 8,
    flexDirection: 'row',
    gap: 4,
    zIndex: 3,
  },
  barTrack: {
    flex: 1,
    height: 2,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.35)',
    overflow: 'hidden',
  },
  barFill: {
    height: 2,
    backgroundColor: '#FFFFFF',
  },
  header: {
    position: 'absolute',
    left: 12,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 3,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#4B4B4B',
  },
  avatarImage: {
    width: 32,
    height: 32,
  },
  name: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
    maxWidth: '55%',
  },
  time: {
    color: '#9CA3AF',
    fontSize: 13,
  },
  close: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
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
  replyWrap: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 0,
    zIndex: 4,
  },
  replyInput: {
    minHeight: TOUCH_TARGET,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.6)',
    paddingHorizontal: 16,
    color: '#FFFFFF',
    fontSize: 15,
  },
  empty: {
    flex: 1,
    color: '#9CA3AF',
    textAlign: 'center',
    textAlignVertical: 'center',
    marginTop: 120,
  },
});
