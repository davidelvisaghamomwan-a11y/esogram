/**
 * Top row of a story: the person's ring and avatar, name, time posted, and close.
 * Tapping the name or avatar opens their profile (when onPressOwner is given).
 */
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StoryRing, type StoryRingState } from './StoryRing';

const TOUCH_TARGET = 48;

export type StoryHeaderProps = {
  username: string;
  avatarUrl?: string | null;
  timeLabel: string;
  ringState?: StoryRingState;
  onPressOwner?: () => void;
  onClose: () => void;
};

export function StoryHeader({
  username,
  avatarUrl,
  timeLabel,
  ringState = 'seen',
  onPressOwner,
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
        <StoryRing state={ringState} size={36} gap={2}>
          {avatarUrl ? <Image source={{ uri: avatarUrl }} style={styles.avatar} /> : <View style={styles.avatarEmpty} />}
        </StoryRing>
        <Text style={styles.name} numberOfLines={1}>
          {username}
        </Text>
        <Text style={styles.time}>{timeLabel}</Text>
      </Pressable>
      <View style={styles.spacer} />
      <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Close story">
        <Text style={styles.closeText}>✕</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'absolute',
    left: 12,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 3,
  },
  owner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  avatar: {
    width: 32,
    height: 32,
  },
  avatarEmpty: {
    width: 32,
    height: 32,
    backgroundColor: '#4B4B4B',
  },
  name: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
    maxWidth: 160,
  },
  time: {
    color: '#D1D5DB',
    fontSize: 13,
  },
  spacer: {
    flex: 1,
  },
  close: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    color: '#FFFFFF',
    fontSize: 22,
  },
});
