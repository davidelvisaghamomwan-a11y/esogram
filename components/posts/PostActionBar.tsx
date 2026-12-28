import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Icon } from '@/components/Icon';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/lib/theme';
import { guardRestrictedAction, useRestrictedActionBlocked } from '@/lib/restrictedActions';

type Props = {
  liked: boolean;
  saved: boolean;
  onLike: () => void;
  onComment: () => void;
  /** False hides the comment button when the author turned comments off. */
  allowComments?: boolean;
  onShare: () => void;
  onSave: () => void;
  /** The viewer has reposted this post. */
  reposted?: boolean;
  /** How many accounts reposted this post. */
  reposts?: number;
  /** Opens the repost confirmation or removal sheet. */
  onRepost?: () => void;
  /** The gift button, after Share: it owns its own sheet. */
  gift?: ReactNode;
};

/**
 * Heart, comment and share on the left; bookmark on the right.
 *
 * The icons are outlines until they are active: the heart turns red and fills,
 * the bookmark turns black and fills. The heart also pops (0.8 -> 1.2 -> 1) on
 * every tap, which makes a like feel physical without a full animation.
 */
export function PostActionBar({
  liked,
  saved,
  onLike,
  onComment,
  allowComments = true,
  onShare,
  onSave,
  reposted = false,
  reposts = 0,
  onRepost,
  gift,
}: Props) {
  const theme = useTheme();
  const likeScale = useRef(new Animated.Value(1)).current;
  const saveScale = useRef(new Animated.Value(1)).current;
  const likeShake = useRef(new Animated.Value(0)).current;
  const likeBlocked = useRestrictedActionBlocked('like');

  const pop = (value: Animated.Value) => {
    value.setValue(0.8);
    Animated.sequence([
      Animated.spring(value, { toValue: 1.2, useNativeDriver: true, speed: 40, bounciness: 0 }),
      Animated.spring(value, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 8 }),
    ]).start();
  };

  useEffect(() => {
    if (liked) pop(likeScale);
  }, [liked, likeScale]);

  return (
    <View style={styles.actions}>
      <Pressable
        onPress={() => {
          if (likeBlocked && !guardRestrictedAction('like')) {
            likeShake.setValue(0);
            Animated.sequence([
              Animated.timing(likeShake, { toValue: -6, duration: 45, useNativeDriver: true }),
              Animated.timing(likeShake, { toValue: 6, duration: 45, useNativeDriver: true }),
              Animated.timing(likeShake, { toValue: -3, duration: 45, useNativeDriver: true }),
              Animated.timing(likeShake, { toValue: 0, duration: 45, useNativeDriver: true }),
            ]).start();
            return;
          }
          pop(likeScale);
          onLike();
        }}
        style={styles.action}
        accessibilityRole="button"
        accessibilityLabel={liked ? 'Unlike' : 'Like'}
        accessibilityState={{ selected: liked, disabled: likeBlocked }}>
        <Animated.View style={{ transform: [{ scale: likeScale }, { translateX: likeShake }] }}>
          <Icon
            name={liked ? 'heart-filled' : 'heart'}
            size={26}
            color={liked ? theme.danger : theme.text}
          />
        </Animated.View>
      </Pressable>

      {allowComments ? (
        <Pressable
          onPress={onComment}
          style={styles.action}
          accessibilityRole="button"
          accessibilityLabel="Comments">
          <Icon name="comment" size={24} color={theme.text} />
        </Pressable>
      ) : null}

      <Pressable
        onPress={onShare}
        style={styles.action}
        accessibilityRole="button"
        accessibilityLabel="Share">
        <Icon name="share" size={24} color={theme.text} />
      </Pressable>

      {onRepost ? (
        <Pressable
          onPress={onRepost}
          style={styles.action}
          accessibilityRole="button"
          accessibilityLabel={reposted ? 'Remove repost' : `Repost, ${reposts}`}
          accessibilityState={{ selected: reposted }}>
          <View style={styles.repostRow}>
            <Ionicons name="repeat" size={25} color={reposted ? '#8B5CF6' : theme.text} />
            {reposts > 0 ? (
              <Text style={[styles.repostCount, { color: reposted ? '#8B5CF6' : theme.textMuted }]}>
                {reposts > 999 ? `${(reposts / 1000).toFixed(1).replace('.0', '')}K` : reposts}
              </Text>
            ) : null}
          </View>
        </Pressable>
      ) : null}

      {gift}

      <View style={styles.spacer} />

      <Pressable
        onPress={() => {
          pop(saveScale);
          onSave();
        }}
        style={styles.action}
        accessibilityRole="button"
        accessibilityLabel={saved ? 'Remove from saved' : 'Save'}
        accessibilityState={{ selected: saved }}>
        <Animated.View style={{ transform: [{ scale: saveScale }] }}>
          <Icon name={saved ? 'bookmark-filled' : 'bookmark'} size={24} color={theme.text} />
        </Animated.View>
      </Pressable>

    </View>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 6,
    paddingRight: 6,
    paddingTop: 2,
  },
  // Each icon sits in a 48 x 48 target so small screens are not a miss-tap.
  action: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repostRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  repostCount: { fontSize: 12, fontWeight: '600' },
  spacer: {
    flex: 1,
  },
});
