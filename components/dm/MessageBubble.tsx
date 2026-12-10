/**
 * One chat bubble.
 *
 * The design rules, in code:
 * - own message: blue (#3797F0) on the right, white text
 * - other message: #EFEFEF light / #262626 dark on the left, black/white text
 * - radius 18, with a 4 px tail on the bottom corner of the last bubble in a
 *   sender group; max width 75%
 * - time is 11 px grey, only under the last bubble of a group
 * - a seen avatar is drawn under the last own message the other person read
 * - double tap drops a heart that scales in; long press opens the reaction bar
 * - drag a bubble to the right to reply
 */
import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useEffect, useRef } from 'react';
import {
  Animated,
  Image,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import type { DmMessage } from '@/lib/dmData';
import { clockTime, duration, previewOf } from '@/lib/dm/format';
import { useProfileStore } from '@/store/profileStore';
import { PersonAvatar } from '@/components/dm/ui';
import { go } from '@/utils/navigation';

type Props = {
  message: DmMessage;
  mine: boolean;
  /** Last bubble in this sender group: gets the tail and the time. */
  showTail: boolean;
  /** Show the sender's small avatar next to the last incoming bubble. */
  showAvatar: boolean;
  /** Own bubble colour for the active chat theme. */
  bubbleColor?: string;
  bubbleTextColor?: string;
  /** Username of the person who has read this own message. */
  seenBy?: string;
  /** The message this one quotes, when it is a reply. */
  replyTo?: DmMessage;
  onLongPress: (message: DmMessage) => void;
  onDoubleTap: (message: DmMessage) => void;
  onSwipeReply: (message: DmMessage) => void;
  onRetry: (message: DmMessage) => void;
};

export function MessageBubble({
  message,
  mine,
  showTail,
  showAvatar,
  bubbleColor,
  bubbleTextColor,
  seenBy,
  replyTo,
  onLongPress,
  onDoubleTap,
  onSwipeReply,
  onRetry,
}: Props) {
  const theme = useTheme();
  const { width } = useLayout();
  const me = useProfileStore((state) => state.me);
  const enter = useRef(new Animated.Value(0)).current;
  const heart = useRef(new Animated.Value(0)).current;
  const swipe = useRef(new Animated.Value(0)).current;
  const lastTap = useRef(0);

  useEffect(() => {
    Animated.timing(enter, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [enter]);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) =>
        gesture.dx > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.4,
      onPanResponderMove: (_, gesture) => {
        swipe.setValue(Math.min(72, Math.max(0, gesture.dx)));
      },
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dx > 46) onSwipeReply(message);
        Animated.spring(swipe, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
      },
      onPanResponderTerminate: () => {
        Animated.spring(swipe, { toValue: 0, useNativeDriver: true }).start();
      },
    })
  ).current;

  const popHeart = () => {
    heart.setValue(0);
    Animated.sequence([
      Animated.spring(heart, { toValue: 1, useNativeDriver: true, speed: 40, bounciness: 12 }),
      Animated.delay(420),
      Animated.timing(heart, { toValue: 0, duration: 180, useNativeDriver: true }),
    ]).start();
  };

  const handleTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      lastTap.current = 0;
      popHeart();
      onDoubleTap(message);
      return;
    }
    lastTap.current = now;
  };

  // A call log is always a neutral grey bubble, even for your own call: a red
  // "Missed" label on blue is hard to read.
  const neutral = !mine || message.kind === 'call';
  const ownBubble = bubbleColor ?? theme.dmOwnBubble;
  const ownText = bubbleTextColor ?? theme.dmOwnText;
  const background = neutral ? theme.dmOtherBubble : ownBubble;
  const textColor = neutral ? theme.dmOtherText : ownText;
  // Bubble: 75% on a phone, 70% on a large phone or tablet.
  const maxWidth = Math.round(Math.min(width * (width > 430 ? 0.7 : 0.75), 520));
  const radius = 18;
  const tailRadius = 4;

  const timeLabel = clockTime(message.createdAt);

  return (
    <Animated.View
      style={[
        styles.row,
        {
          justifyContent: mine ? 'flex-end' : 'flex-start',
          opacity: enter,
          transform: [
            { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) },
            { translateX: swipe },
          ],
        },
      ]}
      {...pan.panHandlers}>
      {!mine && showAvatar ? (
        <Pressable
          onPress={() => go(`/profile/${message.senderId}`)}
          style={styles.avatarSlot}
          accessibilityRole="button"
          accessibilityLabel={`${message.senderId} profile`}>
          <PersonAvatar username={message.senderId} size={24} />
        </Pressable>
      ) : !mine ? (
        <View style={styles.avatarSlot} />
      ) : null}

      <View style={[styles.column, { alignItems: mine ? 'flex-end' : 'flex-start' }]}>
        <Pressable
          onPress={handleTap}
          onLongPress={() => onLongPress(message)}
          delayLongPress={320}
          accessibilityRole="text"
          accessibilityLabel={
            mine ? previewOf(message, true) : `${message.senderId}: ${previewOf(message)}`
          }
          style={[
            styles.bubble,
            {
              backgroundColor: background,
              maxWidth,
              borderTopLeftRadius: radius,
              borderTopRightRadius: radius,
              borderBottomLeftRadius: !mine && showTail ? tailRadius : radius,
              borderBottomRightRadius: mine && showTail ? tailRadius : radius,
            },
            message.kind === 'photo' || message.kind === 'video' ? styles.mediaBubble : null,
          ]}>
          {replyTo ? (
            <View
              style={[
                styles.quote,
                { borderLeftColor: mine ? 'rgba(255,255,255,0.65)' : theme.textMuted },
              ]}>
              <Text
                style={[styles.quoteName, { color: textColor }]}
                numberOfLines={1}>
                {replyTo.senderId === me ? 'You' : replyTo.senderId}
              </Text>
              <Text
                style={[styles.quoteText, { color: textColor }]}
                numberOfLines={1}>
                {previewOf(replyTo)}
              </Text>
            </View>
          ) : null}

          {message.noteRef ? (
            <View
              style={[
                styles.noteRef,
                {
                  backgroundColor: mine ? 'rgba(255,255,255,0.18)' : theme.background,
                  borderColor: mine ? 'rgba(255,255,255,0.28)' : theme.border,
                },
              ]}>
              <Ionicons name="chatbubble-ellipses" size={14} color={textColor} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.noteRefTitle, { color: textColor }]} numberOfLines={1}>
                  Replied to @{message.noteRef.username || 'their'}’s note
                </Text>
                <Text style={[styles.noteRefText, { color: textColor }]} numberOfLines={1}>
                  {message.noteRef.text}
                </Text>
              </View>
            </View>
          ) : null}

          {message.deleted ? (
            <Text style={[styles.text, styles.deleted, { color: textColor }]}>
              {mine ? 'You unsent a message' : 'Message unsent'}
            </Text>
          ) : (
            <MessageContent
              message={message}
              mine={mine}
              textColor={textColor}
              maxWidth={maxWidth}
            />
          )}
        </Pressable>

        {Object.keys(message.reactions).length > 0 ? (
          <View style={[styles.reactions, { backgroundColor: theme.elevated, borderColor: theme.border }]}>
            {Object.entries(message.reactions)
              .filter(([, people]) => people.length > 0)
              .map(([emoji, people]) => (
                <Text key={emoji} style={styles.reactionEmoji}>
                  {emoji}
                  {people.length > 1 ? <Text style={[styles.reactionCount, { color: theme.textMuted }]}> {people.length}</Text> : null}
                </Text>
              ))}
          </View>
        ) : null}

        {showTail || seenBy ? (
          <View style={[styles.meta, { justifyContent: mine ? 'flex-end' : 'flex-start' }]}>
            {showTail ? (
              mine && message.status === 'failed' ? (
                <Pressable onPress={() => onRetry(message)} accessibilityRole="button">
                  <Text style={[styles.time, { color: theme.danger }]}>Tap to retry</Text>
                </Pressable>
              ) : (
                <Text style={[styles.time, { color: theme.textMuted }]}>
                  {message.editedAt ? 'Edited · ' : ''}
                  {timeLabel}
                  {mine && message.status === 'sending' ? ' · Sending' : ''}
                </Text>
              )
            ) : null}
            {seenBy ? (
              <View style={styles.seen}>
                <PersonAvatar username={seenBy} size={14} />
                <Text style={[styles.seenText, { color: theme.textMuted }]}>Seen</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        <Animated.View
          pointerEvents="none"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.heart,
            {
              opacity: heart,
              transform: [
                { scale: heart.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.15] }) },
              ],
            },
          ]}>
          <Text style={styles.heartText}>❤️</Text>
        </Animated.View>

      </View>
    </Animated.View>
  );
}

/** Message body by kind. Every tappable card links to a real screen. */
function MessageContent({
  message,
  mine,
  textColor,
  maxWidth,
}: {
  message: DmMessage;
  mine: boolean;
  textColor: string;
  maxWidth: number;
}) {
  const theme = useTheme();
  const posts = useProfileStore((state) => state.posts);
  const reels = useProfileStore((state) => state.reels);
  if (message.kind === 'text' || message.kind === 'link') {
    return <Text style={[styles.text, { color: textColor }]}>{message.text}</Text>;
  }

  if (message.kind === 'photo' || message.kind === 'video') {
    return (
      <View>
        <Image
          source={{ uri: message.media }}
          style={{
            width: maxWidth - 4,
            height: maxWidth * 0.78,
            borderRadius: 16,
            backgroundColor: theme.skeleton,
          }}
          resizeMode="cover"
        />
        {message.kind === 'video' ? (
          <View style={styles.videoBadge}>
            <Ionicons name="videocam" size={14} color="#FFFFFF" />
          </View>
        ) : null}
        {message.text ? (
          <Text style={[styles.text, { color: textColor, paddingHorizontal: 6, paddingTop: 6 }]}>
            {message.text}
          </Text>
        ) : null}
      </View>
    );
  }

  if (message.kind === 'voice') {
    return <VoiceContent message={message} mine={mine} textColor={textColor} />;
  }

  if (message.kind === 'call') {
    const missed = message.call?.status === 'missed';
    const declined = message.call?.status === 'declined';
    const label =
      message.call?.type === 'group'
        ? 'Group video call'
        : message.call?.type === 'video'
          ? 'Video call'
          : 'Audio call';
    return (
      <Pressable
        onPress={() =>
          go(
            `/direct/t/${message.threadId}/call/${
              message.call?.type === 'group'
                ? 'group'
                : message.call?.type === 'video'
                  ? 'video'
                  : 'audio'
            }`
          )
        }
        style={styles.callRow}
        accessibilityRole="button"
        accessibilityLabel={missed ? `Call ${message.call?.type} back` : 'Call back'}>
        {message.call?.thumbnail && !missed ? (
          <Image source={{ uri: message.call.thumbnail }} style={styles.callThumb} />
        ) : (
          <Ionicons
            name={
              message.call?.type === 'group'
                ? 'people'
                : message.call?.type === 'video'
                  ? 'videocam'
                  : 'call'
            }
            size={18}
            color={missed ? theme.danger : textColor}
          />
        )}
        <View>
          <Text style={{ color: missed ? theme.danger : textColor, fontSize: 14, fontWeight: '600' }}>
            {missed ? `Missed ${label.toLowerCase()}` : declined ? 'Declined call' : label}
          </Text>
          <Text style={{ color: textColor, fontSize: 11, opacity: 0.75 }}>
            {missed
              ? 'Tap to call back'
              : declined
                ? 'Tap to call back'
                : `Ended · ${duration(message.call?.durationMs)}`}
          </Text>
        </View>
      </Pressable>
    );
  }

  if (message.kind === 'location') {
    return (
      <Pressable
        onPress={() => message.locationId && go(`/explore/location/${message.locationId}`)}
        style={styles.card}
        accessibilityRole="button"
        accessibilityLabel={`Open ${message.locationName}`}>
        <Ionicons name="location" size={20} color={textColor} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: textColor, fontWeight: '600', fontSize: 14 }} numberOfLines={1}>
            {message.locationName}
          </Text>
          <Text style={{ color: textColor, fontSize: 11, opacity: 0.75 }}>View location</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={textColor} />
      </Pressable>
    );
  }

  if (message.kind === 'profile') {
    return (
      <Pressable
        onPress={() => message.username && go(`/profile/${message.username}`)}
        style={styles.card}
        accessibilityRole="button">
        {message.username ? <PersonAvatar username={message.username} size={34} /> : null}
        <View style={{ flex: 1 }}>
          <Text style={{ color: textColor, fontWeight: '700', fontSize: 14 }} numberOfLines={1}>
            {message.username}
          </Text>
          <Text style={{ color: textColor, fontSize: 11, opacity: 0.75 }}>View profile</Text>
        </View>
      </Pressable>
    );
  }

  if (message.kind === 'post' || message.kind === 'reel') {
    const post =
      message.kind === 'post'
        ? posts.find((item) => item.id === message.postId)
        : reels.find((item) => item.id === message.reelId);
    return (
      <Pressable
        onPress={() =>
          message.kind === 'post' && message.postId
            ? go(`/post/${message.postId}`)
            : message.reelId
              ? go(`/reel/${message.reelId}`)
              : undefined
        }
        style={styles.card}
        accessibilityRole="button">
        {post && 'image' in post ? (
          <Image source={{ uri: post.image }} style={styles.shareThumb} />
        ) : (
          <View style={[styles.shareThumb, { backgroundColor: theme.skeleton }]} />
        )}
        <View style={{ flex: 1 }}>
          <Text style={{ color: textColor, fontWeight: '600', fontSize: 13 }}>
            {message.kind === 'post' ? 'Shared a post' : 'Shared a reel'}
          </Text>
          <Text style={{ color: textColor, fontSize: 11, opacity: 0.75 }}>
            {message.kind === 'post' ? 'Tap to view post' : 'Tap to watch reel'}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={textColor} />
      </Pressable>
    );
  }

  if (message.kind === 'story') {
    return (
      <Pressable
        onPress={() => message.username && go(`/profile/${message.username}`)}
        style={styles.card}
        accessibilityRole="button">
        <View style={[styles.storyIcon, { borderColor: textColor }]}>
          <Ionicons name="ellipse" size={10} color={textColor} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: textColor, fontWeight: '600', fontSize: 13 }}>Story reply</Text>
          <Text style={{ color: textColor, fontSize: 11, opacity: 0.75 }} numberOfLines={1}>
            {message.text || 'Replied to a story'}
          </Text>
        </View>
      </Pressable>
    );
  }

  return <Text style={[styles.text, { color: textColor }]}>{message.text}</Text>;
}

/** Voice bubble: play/pause, a fake-but-stable wave and the length. */
function VoiceContent({
  message,
  mine,
  textColor,
}: {
  message: DmMessage;
  mine: boolean;
  textColor: string;
}) {
  const theme = useTheme();
  const player = useAudioPlayer(message.media ?? null);
  const status = useAudioPlayerStatus(player);
  const bars = [8, 14, 20, 12, 18, 10, 22, 14, 9, 16, 11, 19, 13, 8, 17, 12, 20, 9];
  const playing = status.playing;

  return (
    <View style={styles.voiceRow}>
      <Pressable
        onPress={() => {
          if (!message.media) return;
          if (playing) player.pause();
          else player.play();
        }}
        style={[styles.playButton, { backgroundColor: mine ? 'rgba(255,255,255,0.24)' : theme.background }]}
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Pause voice message' : 'Play voice message'}>
        <Ionicons name={playing ? 'pause' : 'play'} size={16} color={textColor} />
      </Pressable>
      <View style={styles.wave}>
        {bars.map((height, index) => (
          <View
            key={index}
            style={{
              width: 2.5,
              height,
              borderRadius: 2,
              backgroundColor: textColor,
              opacity: playing ? 0.95 : 0.6,
            }}
          />
        ))}
      </View>
      <Text style={{ color: textColor, fontSize: 11 }}>
        {status.duration ? duration(status.duration * 1000) : duration(message.durationMs)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    gap: 6,
  },
  avatarSlot: { width: 24, alignItems: 'center' },
  column: { flexShrink: 1, gap: 2 },
  bubble: { paddingHorizontal: 12, paddingVertical: 8, overflow: 'visible' },
  mediaBubble: { padding: 2, overflow: 'hidden' },
  text: { fontSize: 15, lineHeight: 20 },
  deleted: { fontStyle: 'italic', opacity: 0.8 },
  quote: { borderLeftWidth: 3, paddingLeft: 8, marginBottom: 6, opacity: 0.9 },
  quoteName: { fontSize: 12, fontWeight: '700' },
  quoteText: { fontSize: 12, opacity: 0.85 },
  noteRef: { flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 9, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8, paddingVertical: 6, marginBottom: 6 },
  noteRefTitle: { fontSize: 11, fontWeight: '700' },
  noteRefText: { fontSize: 11, opacity: 0.85, marginTop: 1 },
  reactions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    marginTop: -6,
    marginLeft: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  reactionEmoji: { fontSize: 13 },
  reactionCount: { fontSize: 11 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3, paddingHorizontal: 2 },
  time: { fontSize: 11 },
  seen: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  seenText: { fontSize: 11 },
  heart: {
    position: 'absolute',
    top: '30%',
    alignSelf: 'center',
  },
  heartText: { fontSize: 34 },
  videoBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 10,
    padding: 4,
  },
  callRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2, maxWidth: 220 },
  callThumb: { width: 34, height: 44, borderRadius: 7, backgroundColor: '#DBDBDB' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    paddingVertical: 4,
    maxWidth: 240,
  },
  shareThumb: { width: 34, height: 34, borderRadius: 6 },
  storyIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2, maxWidth: 230 },
  playButton: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  wave: { flexDirection: 'row', alignItems: 'center', gap: 2, flex: 1, minWidth: 90 },
});
