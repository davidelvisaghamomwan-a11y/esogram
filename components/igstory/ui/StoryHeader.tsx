/**
 * Top row of a story, as in Instagram: avatar (with a blue + badge on your own
 * story), username in bold, time posted in grey. No close button: swipe down or
 * the Android back button closes the story. Sits under the progress bar.
 */
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StoryRing, type StoryRingState } from './StoryRing';

const AVATAR = 32;
const BADGE = 14;

export type StoryHeaderProps = {
  username: string;
  avatarUrl?: string | null;
  timeLabel: string;
  /** Your own story shows a blue + badge on the avatar. */
  ownBadge?: boolean;
  ringState?: StoryRingState;
  onPressOwner?: () => void;
};

export function StoryHeader({ username, avatarUrl, timeLabel, ownBadge = false, ringState = 'seen', onPressOwner }: StoryHeaderProps) {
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
        <Text style={styles.name} numberOfLines={1}>
          {username}
        </Text>
        <Text style={styles.time}>{timeLabel}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 3,
  },
  owner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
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
  name: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
    maxWidth: 170,
  },
  time: {
    color: '#D1D5DB',
    fontSize: 13,
  },
});
