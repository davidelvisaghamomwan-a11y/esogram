/**
 * Shared Explore pieces: header, search pill, category chips, follow buttons,
 * people rows, section titles, skeleton wall and the toast.
 *
 * Every colour comes from `useExplorePalette()`, so the wall is exact white in
 * light mode and exact black in dark mode while the rest of the app keeps its
 * softer greys.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, type ReactNode } from 'react';
import {
  Animated,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MediaSource } from '@/lib/feed';
import { useExplorePalette } from '@/lib/exploreTheme';
import { EXPLORE_CATEGORIES, type ExploreCategory } from '@/lib/exploreData';
import { goBack } from '@/utils/navigation';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { EsogramAvatar } from '@/components/EsogramAvatar';

/* -------------------------------------------------------------------------- */
/* Header                                                                     */
/* -------------------------------------------------------------------------- */

export function ExploreHeader({
  title,
  subtitle,
  right,
  onBack,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onBack?: () => void;
}) {
  const palette = useExplorePalette();
  return (
    <View style={[styles.header, { borderBottomColor: palette.border, backgroundColor: palette.background }]}>
      <Pressable
        onPress={onBack ?? (() => goBack())}
        style={styles.headerButton}
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={6}>
        <Ionicons name="chevron-back" size={26} color={palette.text} />
      </Pressable>
      <View style={styles.headerCenter}>
        <Text style={[styles.headerTitle, { color: palette.text }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.headerSubtitle, { color: palette.secondary }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={styles.headerRight}>{right}</View>
    </View>
  );
}

/** The one social action every Explore page has: copy or share its link. */
export function ShareLinkButton({ onPress, label = 'Share' }: { onPress: () => void; label?: string }) {
  const palette = useExplorePalette();
  return (
    <Pressable
      onPress={onPress}
      style={styles.headerButton}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}>
      <Ionicons name="paper-plane-outline" size={22} color={palette.text} />
    </Pressable>
  );
}

/* -------------------------------------------------------------------------- */
/* Search pill                                                                */
/* -------------------------------------------------------------------------- */

export function SearchPill({
  onPress,
  onLongPress,
}: {
  onPress: () => void;
  /** Long press opens Explore preferences; the tap must not also fire. */
  onLongPress?: () => void;
}) {
  const palette = useExplorePalette();
  const held = useRef(false);
  return (
    <Pressable
      onLongPress={
        onLongPress
          ? () => {
              held.current = true;
              onLongPress();
            }
          : undefined
      }
      delayLongPress={450}
      onPress={() => {
        if (held.current) {
          held.current = false;
          return;
        }
        onPress();
      }}
      style={[styles.pill, { backgroundColor: palette.searchBg }]}
      accessibilityRole="search"
      accessibilityLabel="Search">
      <Ionicons name="search" size={17} color={palette.secondary} />
      <Text style={[styles.pillText, { color: palette.secondary }]} numberOfLines={1}>
        Search
      </Text>
    </Pressable>
  );
}

/* -------------------------------------------------------------------------- */
/* Category chips                                                             */
/* -------------------------------------------------------------------------- */

export function CategoryChips({
  active,
  onSelect,
  categories = EXPLORE_CATEGORIES,
}: {
  active: string;
  onSelect: (category: ExploreCategory) => void;
  categories?: ExploreCategory[];
}) {
  const palette = useExplorePalette();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chipRow}
      style={styles.chipScroll}>
      {categories.map((category) => {
        const selected = category.id === active;
        return (
          <Pressable
            key={category.id}
            onPress={() => onSelect(category)}
            style={[
              styles.chip,
              {
                backgroundColor: selected ? palette.chipActiveBg : palette.chipBg,
                borderColor: selected ? palette.chipActiveBg : palette.border,
              },
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={`${category.label} category`}>
            <Text
              style={[
                styles.chipText,
                { color: selected ? palette.chipActiveText : palette.chipText },
              ]}
              numberOfLines={1}>
              {category.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** A smaller chip row: sub-categories, related tags, nearby places. */
export function SmallChips({
  items,
  active,
  onSelect,
}: {
  items: { id: string; label: string }[];
  active?: string;
  onSelect: (item: { id: string; label: string }) => void;
}) {
  const palette = useExplorePalette();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.smallChipRow}>
      {items.map((item) => {
        const selected = item.id === active;
        return (
          <Pressable
            key={item.id}
            onPress={() => onSelect(item)}
            style={[
              styles.smallChip,
              {
                backgroundColor: selected ? palette.chipActiveBg : 'transparent',
                borderColor: selected ? palette.chipActiveBg : palette.border,
              },
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={item.label}>
            <Text
              style={[
                styles.smallChipText,
                { color: selected ? palette.chipActiveText : palette.text },
              ]}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/* -------------------------------------------------------------------------- */
/* Buttons                                                                    */
/* -------------------------------------------------------------------------- */

/** Instagram's follow button: blue fill, or grey fill once following. */
export function FollowButton({
  following,
  onPress,
  label,
  compact = false,
}: {
  following: boolean;
  onPress: () => void;
  label?: string;
  compact?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.follow,
        compact ? styles.followCompact : null,
        { backgroundColor: following ? '#EFEFEF' : '#0095F6' },
      ]}
      accessibilityRole="button"
      accessibilityLabel={label ?? (following ? 'Following' : 'Follow')}>
      <Text style={[styles.followText, { color: following ? '#000000' : '#FFFFFF' }]}>
        {following ? 'Following' : 'Follow'}
      </Text>
    </Pressable>
  );
}

export function PrimaryButton({ label, onPress, tone = 'dark' }: { label: string; onPress: () => void; tone?: 'dark' | 'light' }) {
  const palette = useExplorePalette();
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.primary,
        {
          backgroundColor: tone === 'dark' ? palette.chipActiveBg : palette.chipBg,
        },
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <Text
        style={[
          styles.primaryText,
          { color: tone === 'dark' ? palette.chipActiveText : palette.text },
        ]}>
        {label}
      </Text>
    </Pressable>
  );
}

/* -------------------------------------------------------------------------- */
/* Rows                                                                       */
/* -------------------------------------------------------------------------- */

export function SectionTitle({ children, action, onAction }: { children: ReactNode; action?: string; onAction?: () => void }) {
  const palette = useExplorePalette();
  return (
    <View style={styles.sectionRow}>
      <Text style={[styles.sectionTitle, { color: palette.text }]}>{children}</Text>
      {action && onAction ? (
        <Pressable onPress={onAction} accessibilityRole="button" accessibilityLabel={action} hitSlop={6}>
          <Text style={styles.sectionAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Avatar + username + name + follow, used by people and search lists. */
export function PersonRow({
  username,
  name,
  avatar,
  subtitle,
  verified,
  following,
  onPress,
  onFollow,
  right,
}: {
  username: string;
  name?: string;
  avatar: MediaSource;
  subtitle?: string;
  verified?: boolean;
  following?: boolean;
  onPress: () => void;
  onFollow?: () => void;
  right?: ReactNode;
}) {
  const palette = useExplorePalette();
  return (
    <Pressable
      onPress={onPress}
      style={styles.personRow}
      accessibilityRole="button"
      accessibilityLabel={username}>
      <EsogramAvatar imageUrl={avatar} username={username} size={46} />
      <View style={styles.personText}>
        <View style={styles.nameLine}>
          <Text style={[styles.username, { color: palette.text }]} numberOfLines={1}>
            {username}
          </Text>
          <VerifiedBadge
            username={username}
            isVerified={Boolean(verified)}
            showUsername={false}
            size={13}
          />
        </View>
        {name ? (
          <Text style={[styles.personName, { color: palette.secondary }]} numberOfLines={1}>
            {name}
          </Text>
        ) : null}
        {subtitle ? (
          <Text style={[styles.personSubtitle, { color: palette.secondary }]} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ?? (onFollow ? <FollowButton following={Boolean(following)} onPress={onFollow} compact /> : null)}
    </Pressable>
  );
}

/* -------------------------------------------------------------------------- */
/* Skeleton                                                                   */
/* -------------------------------------------------------------------------- */

/** The blank wall shown while page one loads: twelve pulsing squares. */
export function ExploreSkeleton({ columns = 3 }: { columns?: number }) {
  const palette = useExplorePalette();
  const pulse = useRef(new Animated.Value(0.55)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 750, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.55, duration: 750, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Animated.View style={[styles.skeletonGrid, { opacity: pulse }]} accessibilityLabel="Loading explore">
      {Array.from({ length: columns * 4 }).map((_, index) => (
        <View key={index} style={[styles.skeletonCell, { backgroundColor: palette.skeleton }]} />
      ))}
    </Animated.View>
  );
}

/* -------------------------------------------------------------------------- */
/* Toast                                                                      */
/* -------------------------------------------------------------------------- */

export function ExploreToast({
  text,
  onUndo,
  onDismiss,
}: {
  text: string;
  onUndo?: () => void;
  onDismiss: () => void;
}) {
  const palette = useExplorePalette();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    const timer = setTimeout(onDismiss, 3000);
    return () => clearTimeout(timer);
  }, [text, onDismiss]);

  return (
    <View style={[styles.toastWrap, { bottom: 24 + insets.bottom }]} pointerEvents="box-none">
      <View style={[styles.toast, { backgroundColor: palette.isDark ? '#262626' : '#000000' }]}>
        <Text style={styles.toastText} numberOfLines={2}>
          {text}
        </Text>
        {onUndo ? (
          <Pressable onPress={onUndo} accessibilityRole="button" accessibilityLabel="Undo">
            <Text style={styles.toastAction}>Undo</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Small pieces                                                               */
/* -------------------------------------------------------------------------- */

/** A section title with a horizontal row of content under it. */
export function Section({
  title,
  action,
  onAction,
  children,
  style,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.section, style]}>
      <SectionTitle action={action} onAction={onAction}>
        {title}
      </SectionTitle>
      {children}
    </View>
  );
}

/** A pale map card: streets, a pin, and a tap that opens Google Maps. */
export function MapPreview({ label, onPress }: { label: string; onPress: () => void }) {
  const palette = useExplorePalette();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.map, { backgroundColor: palette.isDark ? '#1A1A1A' : '#E9ECEF' }]}
      accessibilityRole="button"
      accessibilityLabel={`Open ${label} in Maps`}>
      {[0.2, 0.42, 0.64, 0.86].map((top) => (
        <View
          key={`h-${top}`}
          style={[styles.mapLineH, { top: `${top * 100}%`, backgroundColor: palette.isDark ? '#2E2E2E' : '#D6DBE0' }]}
        />
      ))}
      {[0.16, 0.38, 0.6, 0.82].map((left) => (
        <View
          key={`v-${left}`}
          style={[styles.mapLineV, { left: `${left * 100}%`, backgroundColor: palette.isDark ? '#2E2E2E' : '#D6DBE0' }]}
        />
      ))}
      <View style={styles.mapPinWrap}>
        <Ionicons name="location" size={26} color="#ED4956" />
      </View>
      <View style={styles.mapBadge}>
        <Ionicons name="navigate" size={12} color="#FFFFFF" />
        <Text style={styles.mapBadgeText}>Open in Maps</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 4,
  },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerCenter: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  headerTitle: { fontSize: 16, fontWeight: '700' },
  headerSubtitle: { fontSize: 11, marginTop: 1 },
  headerRight: { minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' },

  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 38,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  pillText: { fontSize: 16 },

  chipScroll: { flexGrow: 0 },
  chipRow: { gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  chip: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    minHeight: 32,
    justifyContent: 'center',
  },
  chipText: { fontSize: 14, fontWeight: '500' },

  smallChipRow: { gap: 8, paddingHorizontal: 12, paddingBottom: 10 },
  smallChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    minHeight: 28,
    justifyContent: 'center',
  },
  smallChipText: { fontSize: 13, fontWeight: '500' },

  follow: {
    minHeight: 32,
    minWidth: 92,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  followCompact: { minWidth: 76, minHeight: 30 },
  followText: { fontSize: 13, fontWeight: '700' },

  primary: {
    minHeight: 40,
    borderRadius: 8,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { fontSize: 14, fontWeight: '700' },

  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 16,
    paddingBottom: 8,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  sectionAction: { fontSize: 14, fontWeight: '700', color: '#0095F6' },
  section: { paddingBottom: 4 },

  personRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, gap: 11 },
  avatar: { width: 46, height: 46, borderRadius: 23 },
  personText: { flex: 1, minWidth: 0 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  username: { fontSize: 14, fontWeight: '700', flexShrink: 1, minWidth: 0 },
  personName: { fontSize: 13, marginTop: 1 },
  personSubtitle: { fontSize: 12, marginTop: 2 },

  skeletonGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  skeletonCell: { width: '33.33%', aspectRatio: 1, margin: 0.5 },

  toastWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 16 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    maxWidth: 440,
  },
  toastText: { color: '#FFFFFF', fontSize: 13, flexShrink: 1 },
  toastAction: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },

  map: { height: 150, marginHorizontal: 12, borderRadius: 10, overflow: 'hidden' },
  mapLineH: { position: 'absolute', left: 0, right: 0, height: 2 },
  mapLineV: { position: 'absolute', top: 0, bottom: 0, width: 2 },
  mapPinWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  mapBadge: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  mapBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
});
