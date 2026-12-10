/**
 * Shared Close Friends pieces.
 *
 * Green means Close Friends everywhere: the 2 px avatar ring, the star badge,
 * the info card and the Add button accent. Colours come from the theme.
 */
import { Ionicons } from '@expo/vector-icons';
import { useRef } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';

export function CloseFriendAvatar({
  avatar,
  size = 44,
  ring = true,
}: {
  avatar?: string;
  size?: number;
  ring?: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.avatarWrap,
        {
          width: size + 6,
          height: size + 6,
          borderRadius: (size + 6) / 2,
          borderColor: ring ? theme.closeFriend : 'transparent',
        },
      ]}>
      <Image
        source={{ uri: avatar }}
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: theme.skeleton,
        }}
      />
      {ring ? (
        <View
          style={[
            styles.starBadge,
            { backgroundColor: theme.closeFriend, borderColor: theme.background },
          ]}
          accessibilityLabel="Close friend">
          <Ionicons name="star" size={8} color={theme.onAccent} />
        </View>
      ) : null}
    </View>
  );
}

export function CloseFriendStar({ size = 14 }: { size?: number }) {
  const theme = useTheme();
  return (
    <Ionicons
      name="star"
      size={size}
      color={theme.closeFriend}
      accessibilityLabel="Close friend"
    />
  );
}

/** Add is blue. Remove is the grey secondary action. */
export function CloseFriendButton({
  mode,
  onPress,
  username,
  compact = false,
}: {
  mode: 'add' | 'remove';
  onPress: () => void;
  username: string;
  compact?: boolean;
}) {
  const theme = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const primary = mode === 'add';

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPress={() => {
          Animated.sequence([
            Animated.timing(scale, { toValue: 0.92, duration: 70, useNativeDriver: true }),
            Animated.spring(scale, { toValue: 1, friction: 5, tension: 180, useNativeDriver: true }),
          ]).start();
          onPress();
        }}
        accessibilityRole="button"
        accessibilityLabel={primary ? `Add ${username} to Close Friends` : `Remove ${username} from Close Friends`}
        style={({ pressed }) => [
          styles.button,
          compact && styles.buttonCompact,
          {
            backgroundColor: primary ? theme.accent : theme.skeleton,
            borderColor: primary ? theme.accent : theme.border,
            opacity: pressed ? 0.72 : 1,
          },
        ]}>
        <Text
          style={[styles.buttonText, { color: primary ? theme.onAccent : theme.text }]}
          numberOfLines={1}>
          {primary ? 'Add' : 'Remove'}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

export function CloseFriendsInfoCard() {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.infoCard,
        { backgroundColor: theme.closeFriendBg, borderColor: theme.closeFriend },
      ]}>
      <View style={[styles.infoIcon, { backgroundColor: theme.closeFriend }]}>
        <Ionicons name="star" size={18} color={theme.onAccent} />
      </View>
      <View style={styles.infoText}>
        <Text style={[styles.infoTitle, { color: theme.text }]}>Close Friends</Text>
        <Text style={[styles.infoBody, { color: theme.textMuted }]}>
          People on your Close Friends list can see your Close Friends stories, posts and
          notes. Only you can see who is on your list.
        </Text>
      </View>
    </View>
  );
}

export function CloseFriendsTabs({
  tab,
  members,
  onSelect,
}: {
  tab: 'members' | 'suggestions';
  members: number;
  onSelect: (tab: 'members' | 'suggestions') => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.tabs, { borderBottomColor: theme.border }]}>
      {(
        [
          { id: 'members', label: `Close Friends (${members})` },
          { id: 'suggestions', label: 'Suggestions' },
        ] as const
      ).map((item) => {
        const active = item.id === tab;
        return (
          <Pressable
            key={item.id}
            onPress={() => onSelect(item.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={item.label}
            style={styles.tab}>
            <Text style={[styles.tabText, { color: active ? theme.text : theme.textMuted }]}>
              {item.label}
            </Text>
            {active ? (
              <View style={[styles.underline, { backgroundColor: theme.text }]} />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  avatarWrap: { borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  starBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    minWidth: 84,
    height: 32,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  buttonCompact: { minWidth: 72, height: 30, paddingHorizontal: 9 },
  buttonText: { fontSize: 14, fontWeight: '700' },
  infoCard: {
    flexDirection: 'row',
    gap: 12,
    marginHorizontal: 12,
    marginTop: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
  },
  infoIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoText: { flex: 1, gap: 3 },
  infoTitle: { fontSize: 16, fontWeight: '700' },
  infoBody: { fontSize: 13, lineHeight: 18 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, marginTop: 10 },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  tabText: { fontSize: 13, fontWeight: '700' },
  underline: { position: 'absolute', bottom: -0.5, left: '18%', right: '18%', height: 1.5, borderRadius: 1 },
});
