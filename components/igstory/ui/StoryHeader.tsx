/**
 * Top row of a story, as in Instagram: avatar (a blue + badge on your own story),
 * username in bold, time posted in grey ("11m", "3h"), and the song line below
 * ("♪ artist • title") when the story has music. A ⋮ on the right opens the
 * story's menu. There is no close button: swipe down or Android back closes it.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StoryRing, type StoryRingState } from './StoryRing';

const AVATAR = 32;
const BADGE = 14;
const TOUCH_TARGET = 48;

export type StoryHeaderProps = {
  username: string;
  avatarUrl?: string | null;
  /** Short time posted, such as "11m" or "3h". */
  timeLabel: string;
  /** Song line, such as "Jidenna • Bambi". */
  music?: string;
  /** Your own story shows a blue + badge on the avatar. */
  ownBadge?: boolean;
  ringState?: StoryRingState;
  onPressOwner?: () => void;
  onMore?: () => void;
  /** Other people's stories show a close X on the right instead of a menu. */
  onClose?: () => void;
};

export function StoryHeader({
  username,
  avatarUrl,
  timeLabel,
  music,
  ownBadge = false,
  ringState = 'seen',
  onPressOwner,
  onMore,
  onClose,
}: StoryHeaderProps) {
  return (
    <View style={styles.row}>
      <Pressable
        onPress={onPressOwner}
        disabled={!onPressOwner}
        accessibilityRole="button"
        accessibilityLabel={`Open ${username}'s profile`}
        style={styles.owner}
      >
        <View>
          <StoryRing state={ringState} size={AVATAR + 8} gap={2}>
            {avatarUrl ? <Image source={{ uri: avatarUrl }} style={styles.avatar} /> : <View style={styles.avatarEmpty} />}
          </StoryRing>
          {ownBadge ? (
            <View style={styles.badge} accessibilityLabel="Your story">
              <Text style={styles.badgePlus}>+</Text>
            </View>
          ) : null}
        </View>
        <View style={styles.text}>
          <View style={styles.nameLine}>
            <Text style={styles.name} numberOfLines={1}>
              {username}
            </Text>
            <Text style={styles.time}>{timeLabel}</Text>
          </View>
          {music ? (
            <View style={styles.musicLine}>
              <Ionicons name="musical-notes" size={12} color="#FFFFFF" />
              <Text style={styles.music} numberOfLines={1}>
                {music}
              </Text>
            </View>
          ) : null}
        </View>
      </Pressable>
      {onClose ? (
        <Pressable onPress={onClose} style={styles.more} accessibilityRole="button" accessibilityLabel="Close story">
          <Ionicons name="close" size={26} color="#FFFFFF" />
        </Pressable>
      ) : onMore ? (
        <Pressable onPress={onMore} style={styles.more} accessibilityRole="button" accessibilityLabel="Story menu">
          <Ionicons name="ellipsis-vertical" size={20} color="#FFFFFF" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'absolute',
    left: 12,
    right: 4,
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 3,
  },
  owner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  avatar: {
    width: AVATAR,
    height: AVATAR,
  },
  avatarEmpty: {
    width: AVATAR,
    height: AVATAR,
    backgroundColor: '#4B4B4B',
  },
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: BADGE + 4,
    height: BADGE + 4,
    borderRadius: (BADGE + 4) / 2,
    backgroundColor: '#0095F6',
    borderWidth: 1.5,
    borderColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgePlus: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    lineHeight: 14,
  },
  text: {
    flexShrink: 1,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  name: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
    maxWidth: 200,
  },
  time: {
    color: '#D1D5DB',
    fontSize: 13,
  },
  musicLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 1,
  },
  music: {
    color: '#FFFFFF',
    fontSize: 12,
    flexShrink: 1,
  },
  more: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
