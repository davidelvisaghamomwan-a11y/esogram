/**
 * The blue verification tick and, when a username is passed, the username
 * beside it. One component keeps the tick the same size everywhere it appears:
 * profile, feed, captions, comments, DM, search, stories, reels, followers and
 * notifications.
 *
 * The tick is 14 px by default, with a 4 px gap. It is small on purpose: trust
 * next to a name, not decoration. The tick pops in once when it mounts.
 *
 * Tapping the tick opens the global VerifiedInfoSheet. It does not open the
 * profile, even when the row around it is a profile link.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import {
  Animated,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { useVerifiedSheetStore } from '@/store/verifiedSheetStore';
import { useProfileStore } from '@/store/profileStore';

/** Instagram's verified blue, the same in light and dark. */
export const VERIFIED_BLUE = '#0095F6';

type BadgeProps = {
  /** The handle the sheet shows. Without it the component is a tick only. */
  username?: string;
  isVerified?: boolean;
  /** Render the username beside the tick. Default: true when a username is passed. */
  showUsername?: boolean;
  size?: number;
  label?: string;
  /** White on a blue gradient card; blue by default. */
  color?: string;
  usernameStyle?: StyleProp<TextStyle>;
  gap?: number;
  onPressUsername?: () => void;
};

export function VerifiedBadge({
  username,
  isVerified = false,
  showUsername = Boolean(username),
  size = 14,
  label = 'Verified account',
  color = VERIFIED_BLUE,
  usernameStyle,
  gap = 4,
  onPressUsername,
}: BadgeProps) {
  const openSheet = useVerifiedSheetStore((state) => state.open);
  const profileVerified = useProfileStore((state) => username ? Boolean(state.users[username]?.isVerified) : false);
  const verified = Boolean(isVerified || profileVerified);
  const scale = useRef(new Animated.Value(0)).current;

  // The badge pops in when a profile becomes verified, so the change is seen.
  useEffect(() => {
    if (!verified) return;
    scale.setValue(0);
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      friction: 5,
      tension: 140,
    }).start();
  }, [verified, scale]);

  if (!verified) {
    return showUsername && username ? (
      <Text style={usernameStyle} numberOfLines={1}>
        {username}
      </Text>
    ) : null;
  }

  const tick = (
    <Animated.View style={{ transform: [{ scale }], flexShrink: 0 }}>
      <Pressable
        onPress={(event: GestureResponderEvent) => {
          event.stopPropagation?.();
          if (username) openSheet(username);
        }}
        disabled={!username}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={username ? `${label}: @${username}` : label}
        style={styles.tickButton}>
        {color === VERIFIED_BLUE ? (
          <Image
            source={require('@/assets/images/icons/verified.png')}
            style={[
              styles.tick,
              {
                width: size,
                height: size,
                shadowColor: color,
                shadowOpacity: 0.3,
              },
            ]}
          />
        ) : (
          <Ionicons name="checkmark-circle" size={size} color={color} style={styles.tick} />
        )}
      </Pressable>
    </Animated.View>
  );

  if (!username || !showUsername) return tick;

  return (
    <View style={[styles.row, { gap }]}>
      <Text
        style={[styles.username, usernameStyle]}
        numberOfLines={1}
        onPress={onPressUsername}
        suppressHighlighting>
        {username}
      </Text>
      {tick}
    </View>
  );
}

/**
 * An inline version for text that already contains the username. It draws the
 * real blue tick image inside a Text and opens the same sheet on tap.
 */
export function VerifiedInline({
  username,
  isVerified = false,
  size = 12,
}: {
  username: string;
  isVerified?: boolean;
  size?: number;
}) {
  const openSheet = useVerifiedSheetStore((state) => state.open);
  const profileVerified = useProfileStore((state) => Boolean(state.users[username]?.isVerified));
  if (!isVerified && !profileVerified) return null;

  return (
    <Text
      onPress={(event: GestureResponderEvent) => {
        event.stopPropagation?.();
        openSheet(username);
      }}
      accessibilityRole="button"
      accessibilityLabel={`Verified account: @${username}`}
      suppressHighlighting
      style={{ fontSize: size, lineHeight: size + 1 }}>
      <Image
        source={require('@/assets/images/icons/verified.png')}
        style={{ width: size, height: size, marginLeft: 4, resizeMode: 'contain' }}
      />
    </Text>
  );
}

/**
 * Settings-only pending state. A clock and "Under Review" never go in the feed:
 * a waiting account is not verified yet.
 */
export function VerifiedPendingBadge({ size = 14 }: { size?: number }) {
  return (
    <View style={styles.pending}>
      <Ionicons name="time" size={size} color="#737373" />
      <Text style={styles.pendingText}>Under Review</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minWidth: 0 },
  username: { fontSize: 14, fontWeight: '700', flexShrink: 1, minWidth: 0 },
  tickButton: { alignItems: 'center', justifyContent: 'center' },
  tick: {
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 2,
    elevation: 1,
  },
  pending: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  pendingText: { fontSize: 11, fontWeight: '700', color: '#737373' },
});
