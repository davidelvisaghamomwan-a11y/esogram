/**
 * Small pieces for the followers / following screens.
 *
 * Every colour comes from `useTheme()`. The light palette is white, black,
 * #737373 grey, #DBDBDB borders, a blue follow button and a grey secondary
 * button. Dark mode follows the same roles.
 */
import { useRef } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useTheme } from '@/lib/theme';
import { Ionicons } from '@expo/vector-icons';
import type {
  FollowCategory,
  FollowCategoryMeta,
  FollowSort,
} from '@/data/mockFollowers';

/* -------------------------------------------------------------------------- */
/* Follow button                                                              */
/* -------------------------------------------------------------------------- */

export type FollowButtonState = 'follow' | 'following' | 'requested';

export function FollowStateButton({
  state,
  onPress,
  accessibilityLabel,
  label,
  chevron = false,
  compact = false,
}: {
  state: FollowButtonState;
  onPress: () => void;
  accessibilityLabel?: string;
  /** Overrides the visible text, e.g. "Unfollow" in Least Interacted. */
  label?: string;
  /** A "∨" after "Following": the button opens a small menu. */
  chevron?: boolean;
  compact?: boolean;
}) {
  const theme = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const primary = state === 'follow';
  const text =
    label ?? (state === 'following' ? 'Following' : state === 'requested' ? 'Requested' : 'Follow');

  const press = () => {
    // The button answers the tap before the store re-renders the row.
    Animated.sequence([
      Animated.timing(scale, { toValue: 0.92, duration: 70, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, friction: 5, tension: 180, useNativeDriver: true }),
    ]).start();
    onPress();
  };

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPress={press}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? text}
        accessibilityState={{ selected: !primary }}
        style={({ pressed }) => [
          styles.follow,
          compact && styles.followCompact,
          {
            backgroundColor: primary ? theme.accent : theme.skeleton,
            borderColor: primary ? theme.accent : theme.border,
            opacity: pressed ? 0.75 : 1,
          },
        ]}>
        <Text
          style={[
            styles.followText,
            { color: primary ? theme.onAccent : theme.text },
          ]}
          numberOfLines={1}>
          {text}
        </Text>
        {chevron && state === 'following' ? (
          <Ionicons
            name="chevron-down"
            size={compact ? 13 : 15}
            color={theme.text}
            style={styles.followChevron}
          />
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

/* -------------------------------------------------------------------------- */
/* Tabs                                                                       */
/* -------------------------------------------------------------------------- */

export function FollowTabs({
  mode,
  onSelect,
}: {
  mode: 'followers' | 'following';
  onSelect: (mode: 'followers' | 'following') => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.tabs, { borderBottomColor: theme.border }]}>
      {(
        [
          { id: 'followers', label: 'Followers' },
          { id: 'following', label: 'Following' },
        ] as const
      ).map((tab) => {
        const active = tab.id === mode;
        return (
          <Pressable
            key={tab.id}
            onPress={() => onSelect(tab.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={tab.label}
            style={styles.tab}>
            <Text
              style={[
                styles.tabText,
                { color: active ? theme.text : theme.textMuted },
              ]}>
              {tab.label}
            </Text>
            {active ? (
              <View style={[styles.tabUnderline, { backgroundColor: theme.text }]} />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Chips                                                                      */
/* -------------------------------------------------------------------------- */

export function FollowCategoryChips({
  categories,
  active,
  onSelect,
}: {
  categories: FollowCategoryMeta[];
  active: FollowCategory;
  onSelect: (category: FollowCategory) => void;
}) {
  const theme = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chipRow}>
      {categories.map((category) => {
        const selected = category.id === active;
        return (
          <Pressable
            key={category.id}
            onPress={() => onSelect(category.id)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={`${category.label} category`}
            style={[
              styles.chip,
              {
                backgroundColor: selected ? theme.text : theme.background,
                borderColor: selected ? theme.text : theme.border,
              },
            ]}>
            <Text
              style={[styles.chipText, { color: selected ? theme.background : theme.text }]}
              numberOfLines={1}>
              {category.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function FollowSortChips({
  sort,
  onSelect,
}: {
  sort: FollowSort;
  onSelect: (sort: FollowSort) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.sortRow}>
      {(
        [
          { id: 'top', label: 'Top' },
          { id: 'recent', label: 'Recent' },
        ] as const
      ).map((item) => {
        const active = item.id === sort;
        return (
          <Pressable
            key={item.id}
            onPress={() => onSelect(item.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`Sort by ${item.label}`}
            style={[
              styles.sortChip,
              { backgroundColor: active ? theme.surface : 'transparent' },
            ]}>
            <Text
              style={[
                styles.sortText,
                { color: active ? theme.text : theme.textMuted },
              ]}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Stars and labels                                                           */
/* -------------------------------------------------------------------------- */

export function CloseFriendStar({ size = 13 }: { size?: number }) {
  const theme = useTheme();
  return (
    <Text
      style={{ color: theme.dmOnline, fontSize: size, fontWeight: '700' }}
      accessibilityLabel="Close friend">
      ★
    </Text>
  );
}

export function RowStatusLabel({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <Text style={[styles.statusLabel, { color: theme.textMuted }]} numberOfLines={1}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  follow: {
    minWidth: 92,
    height: 32,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 14,
  },
  followCompact: { minWidth: 78, height: 30, paddingHorizontal: 10 },
  followText: { fontSize: 14, fontWeight: '700' },
  followChevron: { marginTop: 1 },

  tabs: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginTop: 4,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabText: { fontSize: 14, fontWeight: '700' },
  tabUnderline: {
    position: 'absolute',
    left: '22%',
    right: '22%',
    bottom: -StyleSheet.hairlineWidth,
    height: 1.5,
    borderRadius: 1,
  },

  chipRow: { gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  chip: {
    height: 34,
    flexShrink: 0,
    alignSelf: 'center',
    alignItems: 'center',
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  chipText: { fontSize: 13, fontWeight: '600' },

  sortRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingBottom: 8 },
  sortChip: { minHeight: 30, borderRadius: 8, paddingHorizontal: 12, justifyContent: 'center' },
  sortText: { fontSize: 13, fontWeight: '600' },

  statusLabel: { fontSize: 12, lineHeight: 16, marginTop: 1 },
});
