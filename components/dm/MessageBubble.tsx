/**
 * One chat bubble.
 *
 * The design rules, in code:
 * - own message: blue (#3797F0) on the right, white text
 * - other message: #EFEFEF light / #262626 dark on the left, black/white text
 * - radius 20, with a 4 px tail on the bottom corner of the last bubble in a
 *   sender group; max width 75%
 * - time is 11 px grey, only under the last bubble of a group
 * - a seen avatar is drawn under the last own message the other person read
 * - double tap drops a heart that scales in; long press opens the reaction bar
 * - drag a bubble to the right to reply
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import {
  Animated,
  Image,
  Linking,
  PanResponder,
  Pressable as RNPressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { lightHaptic } from '@/lib/haptics';
import { useTheme } from '@/lib/theme';
import { toImageSource } from '@/lib/feed';
import { useLayout } from '@/lib/layout';
import type { DmMessage } from '@/lib/dmData';
import { clockTime, duration, previewOf, textTokens } from '@/lib/dm/format';
import { useProfileStore } from '@/store/profileStore';
import { emojiOnlyCount } from '@/data/mockStickers';
import { PollBubble, QuestionBubble, QuizBubble } from '@/components/dm/InteractionBubbles';
import { GiftBubble } from '@/components/dm/GiftBubble';
import { GifBubble } from '@/components/giphy/GifBubble';
import { PersonAvatar } from '@/components/dm/ui';
import { LiveLocationCard } from '@/components/dm/LiveLocationCard';
import { VoiceBubble } from '@/components/dm/VoiceBubble';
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
  /** Other bubble colour and text colour for the active chat theme. */
  otherBubbleColor?: string;
  otherBubbleTextColor?: string;
  /** Username of the person who has read this own message. */
  seenBy?: string;
  /** The message this one quotes, when it is a reply. */
  replyTo?: DmMessage;
  onLongPress: (message: DmMessage) => void;
  onDoubleTap: (message: DmMessage) => void;
  onSwipeReply: (message: DmMessage) => void;
  onRetry: (message: DmMessage) => void;
  /** Tap the seen avatar: who read it, and when. */
  onOpenSeen?: () => void;
  /** Tap a reaction chip: who picked it. */
  onOpenReactions?: () => void;
  /** Tap a photo, video, GIF or sticker: the full-screen viewer. */
  onOpenMedia?: (message: DmMessage) => void;
  /** End an own live location share early. */
  onStopLive?: (message: DmMessage) => void;
  /** False on later replies in the same story group: thumbnail shows once. */
  showStoryThumb?: boolean;
  /** Tap an expired/deleted story thumbnail: flash "Story unavailable". */
  onStoryUnavailable?: () => void;
};

export function MessageBubble({
  message,
  mine,
  showTail,
  showAvatar,
  bubbleColor,
  bubbleTextColor,
  otherBubbleColor,
  otherBubbleTextColor,
  seenBy,
  replyTo,
  onLongPress,
  onDoubleTap,
  onSwipeReply,
  onRetry,
  onOpenSeen,
  onOpenReactions,
  onOpenMedia,
  onStopLive,
  showStoryThumb = true,
  onStoryUnavailable,
}: Props) {
  const theme = useTheme();
  const { width } = useLayout();
  const me = useProfileStore((state) => state.me);
  const enter = useRef(new Animated.Value(0)).current;
  const heart = useRef(new Animated.Value(0)).current;
  const swipe = useRef(new Animated.Value(0)).current;
  const lastTap = useRef(0);
  const mediaTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (mediaTimer.current) clearTimeout(mediaTimer.current);
    },
    []
  );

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

  const mediaKinds: DmMessage['kind'][] = ['photo', 'video', 'gif', 'sticker'];

  const handleTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      if (mediaTimer.current) clearTimeout(mediaTimer.current);
      lastTap.current = 0;
      popHeart();
      onDoubleTap(message);
      return;
    }
    lastTap.current = now;
    // One tap on media waits for a possible second tap, then opens the viewer.
    if (onOpenMedia && mediaKinds.includes(message.kind)) {
      if (mediaTimer.current) clearTimeout(mediaTimer.current);
      mediaTimer.current = setTimeout(() => onOpenMedia(message), 300);
    }
  };

  // A call log is always a neutral grey bubble, even for your own call: a red
  // "Missed" label on blue is hard to read.
  const neutral = !mine || message.kind === 'call';
  const ownBubble = bubbleColor ?? theme.dmOwnBubble;
  const ownText = bubbleTextColor ?? theme.dmOwnText;
  const otherBubble = otherBubbleColor ?? theme.dmOtherBubble;
  const otherText = otherBubbleTextColor ?? theme.dmOtherText;
  const background = neutral ? otherBubble : ownBubble;
  const textColor = neutral ? otherText : ownText;
  // Bubble: 75% on a phone, 70% on a large phone or tablet.
  const maxWidth = Math.round(Math.min(width * (width > 430 ? 0.7 : 0.75), 520));
  const radius = 20;
  const tailRadius = 4;

  const timeLabel = clockTime(message.createdAt);

  if (message.kind === 'story') {
    const unavailable = Boolean(message.storyUnavailable) || (!message.storyId && !message.storyHighlightId);
    const label = message.storyHighlightId
      ? (mine ? 'You replied to their highlight' : 'Replied to your highlight')
      : message.storyLike
        ? (mine ? 'You liked their story' : 'Liked your story')
        : (mine ? 'You replied to their story' : 'Replied to your story');
    const openStory = () => {
      if (unavailable) {
        onStoryUnavailable?.();
        return;
      }
      if (message.storyHighlightId && message.storyOwner) {
        go(`/profile/${encodeURIComponent(message.storyOwner)}/highlight/${encodeURIComponent(message.storyHighlightId)}${message.storyId ? `?storyId=${encodeURIComponent(message.storyId)}` : ''}`);
        return;
      }
      if (message.storyId) {
        go(`/story/${encodeURIComponent(message.storyId)}`);
        return;
      }
      onStoryUnavailable?.();
    };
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
        <View style={[styles.column, { alignItems: mine ? 'flex-end' : 'flex-start', maxWidth }]}>
          {showStoryThumb ? (
            <>
              <Text style={[styles.storyLabel, { color: theme.textMuted }]}>{label}</Text>
              <RNPressable
                onPress={openStory}
                accessibilityRole="button"
                accessibilityLabel={unavailable ? 'Story unavailable' : label}
                style={[styles.storyThumbWrap, { opacity: unavailable ? 0.55 : 1 }]}>
                <View style={[styles.storyThumbFrame, { backgroundColor: theme.skeleton }]}>
                  {message.media ? (
                    <Image source={toImageSource(message.media)} style={styles.storyThumbImage} resizeMode="cover" />
                  ) : (
                    <View style={styles.storyThumbFallback}>
                      <Ionicons name="albums-outline" size={22} color={theme.textMuted} />
                    </View>
                  )}
                  {message.storyVideo && !unavailable ? (
                    <View style={styles.storyPlayBadge}>
                      <Ionicons name="play" size={14} color="#FFFFFF" />
                    </View>
                  ) : null}
                </View>
                {message.storyLike ? (
                  <View style={[styles.storyHeartBadge, { backgroundColor: theme.background, borderColor: theme.background }]}>
                    <Ionicons name="heart" size={15} color="#ED4956" />
                  </View>
                ) : null}
              </RNPressable>
            </>
          ) : null}
          {!message.storyLike ? (
            <RNPressable
              onPress={handleTap}
              onLongPress={() => {
                lightHaptic();
                onLongPress(message);
              }}
              delayLongPress={320}
              accessibilityRole="text"
              accessibilityLabel={mine ? previewOf(message, true) : `${message.senderId}: ${previewOf(message)}`}
              style={[
                styles.bubble,
                {
                  backgroundColor: background,
                  maxWidth,
                  marginTop: showStoryThumb ? 4 : 0,
                  borderTopLeftRadius: radius,
                  borderTopRightRadius: radius,
                  borderBottomLeftRadius: !mine && showTail ? tailRadius : radius,
                  borderBottomRightRadius: mine && showTail ? tailRadius : radius,
                },
              ]}>
              <Text style={[styles.text, { color: textColor }]}>
                {message.deleted ? (mine ? 'You unsent a message' : 'Message unsent') : message.text}
              </Text>
            </RNPressable>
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
                    {timeLabel}
                    {mine && message.status === 'sending' ? ' · Sending' : ''}
                  </Text>
                )
              ) : null}
              {seenBy ? (
                <Pressable
                  onPress={onOpenSeen}
                  style={styles.seen}
                  accessibilityRole="button"
                  accessibilityLabel={`Seen by ${seenBy}. Show who saw this`}>
                  <Text style={[styles.seenText, { color: theme.textMuted }]}>· Seen</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      </Animated.View>
    );
  }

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
        <RNPressable
          onPress={handleTap}
          onLongPress={() => {
            lightHaptic();
            onLongPress(message);
          }}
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
            message.kind === 'sticker' ||
            message.kind === 'gif' ||
            message.kind === 'poll' ||
            message.kind === 'question' ||
            message.kind === 'quiz' ||
            message.kind === 'gift'
              ? styles.bareBubble
              : null,
            message.kind === 'sticker' ||
            message.kind === 'gif' ||
            message.kind === 'poll' ||
            message.kind === 'question' ||
            message.kind === 'quiz' ||
            message.kind === 'gift'
              ? { padding: 0, backgroundColor: 'transparent', maxWidth: 260 }
              : null,
            message.kind === 'text' && emojiOnlyCount(message.text) > 0
              ? { paddingHorizontal: 0, paddingVertical: 0, backgroundColor: 'transparent' }
              : null,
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
              ownBubble={ownBubble}
              otherBubble={otherBubble}
              ownText={ownText}
              otherText={otherText}
              onStopLive={onStopLive}
            />
          )}
        </RNPressable>

        {Object.keys(message.reactions).length > 0 ? (
          <Pressable
            onPress={onOpenReactions}
            accessibilityRole="button"
            accessibilityLabel="See who reacted"
            style={[styles.reactions, { backgroundColor: theme.elevated, borderColor: theme.border }]}>
            {Object.entries(message.reactions)
              .filter(([, people]) => people.length > 0)
              .map(([emoji, people]) => (
                <Text key={emoji} style={styles.reactionEmoji}>
                  {emoji}
                  {people.length > 1 ? <Text style={[styles.reactionCount, { color: theme.textMuted }]}> {people.length}</Text> : null}
                </Text>
              ))}
          </Pressable>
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
                  {mine && message.status !== 'sending' && !seenBy ? ' · Sent' : ''}
                </Text>
              )
            ) : null}
            {seenBy ? (
              <Pressable
                onPress={onOpenSeen}
                style={styles.seen}
                accessibilityRole="button"
                accessibilityLabel={`Seen by ${seenBy}. Show who saw this`}>
                <Text style={[styles.seenText, { color: theme.textMuted }]}>· Seen</Text>
              </Pressable>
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

/**
 * A text bubble with its links live: a URL opens the browser, an @mention opens
 * the profile, a #hashtag opens the tag page.
 */
function MessageText({ text, color, big = 0 }: { text: string; color: string; big?: number }) {
  const tokens = textTokens(text);
  // 1 emoji alone is 64 px, 2–3 are 48 px, more are normal text.
  const size = big === 1 ? 64 : big > 1 && big <= 3 ? 48 : 0;
  if (tokens.length === 1 && tokens[0].type === 'text') {
    return <Text style={[styles.text, { color }, size ? { fontSize: size, lineHeight: size * 1.15 } : null]}>{text}</Text>;
  }
  return (
    <Text style={[styles.text, { color }, size ? { fontSize: size, lineHeight: size * 1.15 } : null]}>
      {tokens.map((token, index) => {
        if (token.type === 'text') return <Text key={index}>{token.text}</Text>;
        return (
          <Text
            key={index}
            style={[styles.link, { color }]}
            onPress={() => {
              if (token.type === 'url') {
                const url = /^https?:/i.test(token.text) ? token.text : `https://${token.text}`;
                void Linking.openURL(url);
              } else if (token.type === 'mention') {
                go(`/profile/${token.text.slice(1)}`);
              } else {
                go(`/explore/tag/${token.text.slice(1)}`);
              }
            }}>
            {token.text}
          </Text>
        );
      })}
    </Text>
  );
}

/** Message body by kind. Every tappable card links to a real screen. */
function MessageContent({
  message,
  mine,
  textColor,
  maxWidth,
  ownBubble,
  otherBubble,
  ownText,
  otherText,
  onStopLive,
}: {
  message: DmMessage;
  mine: boolean;
  textColor: string;
  maxWidth: number;
  ownBubble: string;
  otherBubble: string;
  ownText: string;
  otherText: string;
  onStopLive?: (message: DmMessage) => void;
}) {
  const theme = useTheme();
  const posts = useProfileStore((state) => state.posts);
  const reels = useProfileStore((state) => state.reels);
  if (message.kind === 'text' || message.kind === 'link') {
    return (
      <MessageText text={message.text ?? ''} color={textColor} big={emojiOnlyCount(message.text)} />
    );
  }

  if (message.kind === 'disappearing') {
    return (
      <View style={styles.disappearing}>
        <Ionicons name="timer-outline" size={14} color={textColor} />
        <Text style={[styles.text, { color: textColor, flexShrink: 1 }]}>{message.text}</Text>
      </View>
    );
  }

  // Poll, question and quiz cards read their state from `store/pollStore.ts`.
  if (message.kind === 'poll' && message.interactionId) {
    return <PollBubble pollId={message.interactionId} />;
  }
  if (message.kind === 'question' && message.interactionId) {
    return <QuestionBubble questionId={message.interactionId} />;
  }
  if (message.kind === 'quiz' && message.interactionId) {
    return <QuizBubble quizId={message.interactionId} />;
  }

  if (message.kind === 'gift' && message.interactionId) {
    return <GiftBubble giftId={message.interactionId} />;
  }

  if (message.kind === 'gif' && message.media) {
    // A GIF is a bubble: it plays muted at once, a tap pauses it.
    return (
      <GifBubble
        gifUrl={message.media}
        videoUrl={message.gifMp4}
        title={message.text}
        width={200}
        height={150}
      />
    );
  }

  if (message.kind === 'sticker' || message.kind === 'gif') {
    const isGif = message.kind === 'gif';
    return (
      <View
        style={{
          width: isGif ? 200 : 160,
          height: isGif ? 150 : 160,
          borderRadius: isGif ? 14 : 0,
          overflow: 'hidden',
          backgroundColor: isGif ? '#000000' : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        {message.media ? (
          <Image source={{ uri: message.media }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          // A sticker without art is drawn from its emoji at full size.
          <Text style={{ fontSize: 96 }}>{message.text}</Text>
        )}
        {isGif ? (
          <View style={styles.videoBadge}>
            <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800' }}>GIF</Text>
          </View>
        ) : null}
      </View>
    );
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
    // The full voice bubble: play, waveform progress, countdown, 1x chip,
    // transcription. It reads `store/voiceStore.ts` for the personal parts.
    return (
      <VoiceBubble
        message={message}
        mine={mine}
        ownBubble={ownBubble}
        otherBubble={otherBubble}
        ownText={ownText}
        otherText={otherText}
      />
    );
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

  if (message.kind === 'live_location') {
    return (
      <LiveLocationCard
        message={message}
        mine={mine}
        onStop={onStopLive ? () => onStopLive(message) : undefined}
      />
    );
  }

  if (message.kind === 'profile') {
    return (
      <Pressable
        onPress={() => message.storyId ? go(`/story/${encodeURIComponent(message.storyId)}`) : message.username && go(`/profile/${message.username}`)}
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
    const unavailable = Boolean(message.storyUnavailable) || !message.storyId;
    const title = unavailable
      ? 'Story unavailable'
      : message.storyReply
        ? (mine ? 'Replied to their story' : 'Replied to your story')
        : 'Story';
    return (
      <View>
      <Pressable
        onPress={() => !unavailable && message.storyId && go(`/story/${encodeURIComponent(message.storyId)}`)}
        disabled={unavailable}
        style={styles.card}
        accessibilityRole="button"
        accessibilityLabel={title}>
        {message.media && !unavailable ? <Image source={toImageSource(message.media)} style={styles.shareThumb} /> : <View style={[styles.storyIcon, { borderColor: textColor }]}>
          <Ionicons name="ellipse" size={10} color={textColor} />
        </View>}
        <View style={{ flex: 1 }}>
          <Text style={{ color: textColor, fontWeight: '600', fontSize: 13 }}>{title}</Text>
          <Text style={{ color: textColor, fontSize: 11, opacity: 0.75 }} numberOfLines={2}>
            {unavailable ? 'This story is no longer available' : message.storyCaption || 'Tap to view'}
          </Text>
        </View>
      </Pressable>
      {message.text ? <Text style={[styles.text, { color: textColor, marginTop: 8 }]}>{message.text}</Text> : null}
      </View>
    );
  }

  return <Text style={[styles.text, { color: textColor }]}>{message.text}</Text>;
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
  bareBubble: { padding: 0, backgroundColor: 'transparent' },
  disappearing: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 230 },
  text: { fontSize: 15, lineHeight: 20 },
  link: { textDecorationLine: 'underline', fontWeight: '600' },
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
  storyLabel: { fontSize: 11, fontWeight: '500', marginBottom: 4, paddingHorizontal: 2 },
  storyThumbWrap: { width: 90, height: 160 },
  storyThumbFrame: { width: 90, height: 160, borderRadius: 12, overflow: 'hidden' },
  storyThumbImage: { width: '100%', height: '100%' },
  storyThumbFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  storyPlayBadge: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyHeartBadge: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
