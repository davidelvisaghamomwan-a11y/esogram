/**
 * One row of Activity.
 *
 * No card, no shadow: a row is a line in a timeline. Avatar 44 on the left, the
 * sentence in the middle, the thumbnail or the one action on the right, and a
 * short time under the sentence. Unread is a #F5F5F5 background plus a blue
 * dot, so the eye finds new rows without reading them.
 *
 * A left swipe pulls the row over two actions, Mute and Delete. A long press
 * opens the same actions in a sheet. Both use the one handler the screen passes.
 */
import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import {
  Animated,
  Image,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { toImageSource } from '@/lib/feed';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import {
  actorAvatar,
  shortTimeAgo,
  type AppNotification,
} from '@/lib/notificationData';
import { useNotificationPalette } from '@/lib/notificationTheme';
import { useProfileStore } from '@/store/profileStore';
import { VerifiedInline } from '@/components/verified/VerifiedBadge';

const EMPTY_FOLLOWING: string[] = [];
const ACTION_WIDTH = 76;
const SWIPE_WIDTH = ACTION_WIDTH * 2;

type Props = {
  notification: AppNotification;
  onPress: () => void;
  onLongPress: () => void;
  onFollow: () => void;
  onConfirm: () => void;
  onReject: () => void;
  onWatch: () => void;
  onWish: () => void;
  onMute: () => void;
  onDelete: () => void;
};

export function NotificationRow({
  notification,
  onPress,
  onLongPress,
  onFollow,
  onConfirm,
  onReject,
  onWatch,
  onWish,
  onMute,
  onDelete,
}: Props) {
  const palette = useNotificationPalette();
  const users = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following[state.me] ?? EMPTY_FOLLOWING);
  const translateX = useRef(new Animated.Value(0)).current;
  const open = useRef(false);
  // The actions are drawn only while a swipe is in play, so a closed row can
  // never show a red edge at the screen border.
  const [showActions, setShowActions] = useState(false);

  const snap = (toOpen: boolean) => {
    open.current = toOpen;
    if (toOpen) setShowActions(true);
    Animated.spring(translateX, {
      toValue: toOpen ? -SWIPE_WIDTH : 0,
      useNativeDriver: true,
      bounciness: 0,
      speed: 18,
    }).start(() => {
      if (!toOpen) setShowActions(false);
    });
  };

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) =>
        Math.abs(gesture.dx) > 10 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
      // Capture wins over the inner Pressable, on the native touch system and
      // on the web pointer events alike.
      onMoveShouldSetPanResponderCapture: (_, gesture) => {
        const swipe = Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy);
        if (swipe) setShowActions(true);
        return swipe;
      },
      onPanResponderMove: (_, gesture) => {
        const base = open.current ? -SWIPE_WIDTH : 0;
        const next = Math.max(-SWIPE_WIDTH, Math.min(0, base + gesture.dx));
        translateX.setValue(next);
      },
      onPanResponderRelease: (_, gesture) => {
        const base = open.current ? -SWIPE_WIDTH : 0;
        snap(base + gesture.dx < -SWIPE_WIDTH / 2);
      },
      onPanResponderTerminate: () => snap(open.current),
    })
  ).current;

  const actor = notification.actor ? users[notification.actor] : undefined;
  const actorUsername = actor?.username ?? notification.actor;
  // A suggested row follows `suggestedUser` (the new account), not the actor
  // who follows them. A normal follow row still follows the actor.
  const followTarget = notification.suggestedUser ?? notification.actor;
  const isFollowing = followTarget ? following.includes(followTarget) : false;
  const isRequest = notification.kind === 'follow_request';

  const handlePress = () => {
    if (open.current) {
      snap(false);
      return;
    }
    onPress();
  };

  const right = (() => {
    if (isRequest) {
      return (
        <View style={styles.requestButtons}>
          <Pressable
            onPress={onConfirm}
            style={[styles.smallButton, { backgroundColor: palette.blue }]}
            accessibilityRole="button"
            accessibilityLabel={`Confirm ${notification.actor}`}>
            <Text style={styles.smallButtonText}>Confirm</Text>
          </Pressable>
          <Pressable
            onPress={onReject}
            style={[styles.smallButton, { backgroundColor: palette.greyButton }]}
            accessibilityRole="button"
            accessibilityLabel={`Delete request from ${notification.actor}`}>
            <Text style={[styles.smallButtonText, { color: palette.text }]}>Delete</Text>
          </Pressable>
        </View>
      );
    }

    if (notification.kind === 'follow' || notification.kind === 'suggested') {
      return (
        <Pressable
          onPress={onFollow}
          style={[
            styles.followButton,
            { backgroundColor: isFollowing ? palette.greyButton : palette.blue },
          ]}
          accessibilityRole="button"
          accessibilityLabel={
            isFollowing ? `Following ${followTarget}` : `Follow ${followTarget}`
          }>
          <Text style={[styles.followText, { color: isFollowing ? palette.text : palette.onBlue }]}>
            {isFollowing ? 'Following' : 'Follow'}
          </Text>
        </Pressable>
      );
    }

    if (notification.kind === 'birthday') {
      return (
        <Pressable
          onPress={onWish}
          style={[styles.followButton, { backgroundColor: palette.blue }]}
          accessibilityRole="button"
          accessibilityLabel={`Send a birthday wish to ${notification.actor}`}>
          <Text style={styles.followText}>Send wish</Text>
        </Pressable>
      );
    }

    if (notification.kind === 'live') {
      return (
        <Pressable
          onPress={onWatch}
          style={[styles.followButton, { backgroundColor: palette.danger }]}
          accessibilityRole="button"
          accessibilityLabel={`Watch ${notification.actor} live`}>
          <Text style={styles.followText}>Watch</Text>
        </Pressable>
      );
    }

    if (notification.thumbnail) {
      return (
        <Image
          source={toImageSource(notification.thumbnail)}
          style={[styles.thumbnail, { backgroundColor: palette.skeleton }]}
          accessibilityIgnoresInvertColors
        />
      );
    }

    if (notification.kind === 'system' || notification.kind === 'memory' || notification.kind === 'moderation_removed') {
      return (
        <View style={[styles.systemIcon, { backgroundColor: palette.greyButton }]}>
          <Ionicons
            name={notification.kind === 'system' || notification.kind === 'moderation_removed' ? 'shield-checkmark-outline' : 'sparkles-outline'}
            size={22}
            color={palette.secondary}
          />
        </View>
      );
    }

    return null;
  })();

  return (
    <View
      style={[
        styles.wrap,
        { backgroundColor: notification.read ? palette.background : palette.unread },
      ]}>
      {/* The two actions sit behind the row, revealed by the left swipe. */}
      {showActions ? (
      <View style={styles.actions}>
        <Pressable
          onPress={() => {
            snap(false);
            onMute();
          }}
          style={[styles.action, { backgroundColor: '#737373' }]}
          accessibilityRole="button"
          accessibilityLabel="Mute this user">
          <Ionicons name="notifications-off-outline" size={20} color="#FFFFFF" />
          <Text style={styles.actionText}>Mute</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            snap(false);
            onDelete();
          }}
          style={[styles.action, { backgroundColor: '#ED4956' }]}
          accessibilityRole="button"
          accessibilityLabel="Delete notification">
          <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
          <Text style={styles.actionText}>Delete</Text>
        </Pressable>
      </View>
      ) : null}

      <Animated.View style={{ transform: [{ translateX }] }} {...pan.panHandlers}>
        <Pressable
          onPress={handlePress}
          onLongPress={onLongPress}
          delayLongPress={350}
          style={({ pressed }) => [
            styles.row,
            { backgroundColor: notification.read ? palette.background : palette.unread },
            pressed ? { opacity: 0.7 } : null,
          ]}
          accessibilityRole="button"
          accessibilityLabel={
            `${notification.actor ? `${notification.actor} ` : ''}${notification.text}${notification.detail ? `. ${notification.detail}` : ''}`
          }>
          {actorUsername ? (
            <EsogramAvatar
              imageUrl={actorAvatar(notification)}
              username={actorUsername}
              size={44}
            />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: palette.greyButton }]}>
              <Ionicons
                name={notification.kind === 'system' || notification.kind === 'moderation_removed' ? 'shield-checkmark-outline' : 'sparkles-outline'}
                size={22}
                color={palette.secondary}
              />
            </View>
          )}

          <View style={styles.body}>
            <Text style={[styles.sentence, { color: palette.text }]} numberOfLines={2}>
              {actorUsername ? (
                <Text style={styles.username}>
                  {notification.kind === 'suggested' ? 'Suggested for you' : `${notification.kind === 'tag_post' ? '@' : ''}${actorUsername}`}
                </Text>
              ) : null}
              {actor && notification.kind !== 'suggested' ? (
                <VerifiedInline
                  username={actor.username}
                  isVerified={Boolean(actor.isVerified)}
                  size={12}
                />
              ) : null}
              <Text style={[styles.sentenceRest, { color: palette.text }]}>
                {actorUsername
                  ? notification.kind === 'suggested'
                    ? ` ${notification.text} @${notification.suggestedUser ?? actorUsername}`
                    : ` ${notification.text}`
                  : notification.text}
              </Text>
            </Text>
            {notification.detail && !(notification.kind === 'moderation_removed' && notification.text.includes(' was removed:')) ? (
              <Text style={[styles.detail, { color: palette.secondary }]} numberOfLines={notification.kind === 'moderation_removed' ? undefined : 2}>
                {notification.detail}
              </Text>
            ) : null}
            <Text style={[styles.time, { color: palette.secondary }]}>
              {shortTimeAgo(notification.at)}
            </Text>
          </View>

          <View style={styles.right}>
            {right}
            {!notification.read ? (
              <View style={[styles.unreadDot, { backgroundColor: palette.blue }]} />
            ) : null}
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden' },
  actions: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  action: { width: ACTION_WIDTH, alignItems: 'center', justifyContent: 'center', gap: 2 },
  actionText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 64,
  },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, minWidth: 0 },
  sentence: { fontSize: 14, lineHeight: 18 },
  username: { fontWeight: '700' },
  sentenceRest: {},
  detail: { fontSize: 13, marginTop: 2 },
  time: { fontSize: 14, marginTop: 3 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  thumbnail: { width: 44, height: 44 },
  unreadDot: { width: 8, height: 8, borderRadius: 4 },
  followButton: {
    minWidth: 76,
    minHeight: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  followText: { fontSize: 13, fontWeight: '700' },
  requestButtons: { gap: 6 },
  smallButton: {
    minWidth: 78,
    minHeight: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  smallButtonText: { fontSize: 12, fontWeight: '700' },
  systemIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
});
