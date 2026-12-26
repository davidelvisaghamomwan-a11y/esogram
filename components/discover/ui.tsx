import { EMPTY_ARRAY } from '@/lib/stableEmpty';
/**
 * Shared Search pieces: the follow pill, section headers, the empty answer and
 * the one follow action every row uses.
 *
 * Colours come from `useExplorePalette()`, which is the #FFFFFF / #000000 /
 * #737373 / #EFEFEF / #DBDBDB set the brief asks for. The follow blue is the
 * exact #0095F6; the Following fill is #EFEFEF.
 */
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Image, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useExplorePalette } from '@/lib/exploreTheme';
import { usePrivateStore } from '@/store/privateStore';
import { useProfileStore } from '@/store/profileStore';
import { go } from '@/utils/navigation';
import { profileRoute } from '@/lib/profileQueries';

export const FOLLOW_BLUE = '#0095F6';
export const FOLLOW_GREY = '#EFEFEF';

export type FollowState = 'follow' | 'following' | 'requested';

/**
 * The one follow behaviour for Search.
 *
 *   public account   follow at once
 *   private account  send a request; the pill reads Requested
 *   already asked    a second tap cancels the request
 *
 * Haptics fire on the tap, not on the network answer, so the button never
 * feels dead while the mock request resolves.
 */
export function useFollowAction() {
  const toggleFollow = useProfileStore((state) => state.toggleFollow);
  const users = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following[state.me] ?? EMPTY_ARRAY);
  const sendFollowRequest = usePrivateStore((state) => state.sendFollowRequest);
  const cancelRequest = usePrivateStore((state) => state.cancelRequest);
  const requested = usePrivateStore((state) => state.requested);

  return (person: { username: string; isPrivate?: boolean }) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const isPrivate = person.isPrivate ?? Boolean(users[person.username]?.isPrivate);
    if (requested.includes(person.username)) {
      void cancelRequest(person.username);
      return;
    }
    if (isPrivate && !following.includes(person.username)) {
      void sendFollowRequest(person.username);
      return;
    }
    toggleFollow(person.username);
  };
}

/** Blue Follow, grey Following, grey Requested. 32 px tall, 8 px radius. */
export function FollowPill({
  state,
  onPress,
  label,
  compact = false,
}: {
  state: FollowState;
  onPress: () => void;
  label?: string;
  compact?: boolean;
}) {
  const palette = useExplorePalette();
  const following = state !== 'follow';
  const text = label ?? (state === 'following' ? 'Following' : state === 'requested' ? 'Requested' : 'Follow');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={text}
      style={[
        styles.follow,
        compact ? styles.followCompact : null,
        {
          backgroundColor: following ? (palette.isDark ? '#262626' : FOLLOW_GREY) : FOLLOW_BLUE,
        },
      ]}>
      <Text
        style={[
          styles.followText,
          compact ? styles.followTextCompact : null,
          { color: following ? palette.text : '#FFFFFF' },
        ]}
        numberOfLines={1}>
        {text}
      </Text>
    </Pressable>
  );
}

/** "Accounts" + "See all". The action is the only blue text on the row. */
export function SectionHeader({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  const palette = useExplorePalette();
  return (
    <View style={styles.sectionRow}>
      <Text style={[styles.sectionTitle, { color: palette.text }]}>{title}</Text>
      {action && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={action}
          hitSlop={8}>
          <Text style={[styles.sectionAction, { color: FOLLOW_BLUE }]}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** The dead end is never blank: it says the word back and offers a reset. */
export function EmptyResults({
  query,
  onReset,
  onExplore,
}: {
  query: string;
  onReset: () => void;
  onExplore?: () => void;
}) {
  const palette = useExplorePalette();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyArt, { borderColor: palette.border }]}>
        <Ionicons name="search" size={30} color={palette.secondary} />
        <View style={[styles.emptyLine, { backgroundColor: palette.border }]} />
        <View style={[styles.emptyLine, styles.emptyLineShort, { backgroundColor: palette.border }]} />
      </View>
      <Text style={[styles.emptyTitle, { color: palette.text }]} numberOfLines={2}>
        No results for “{query}”
      </Text>
      <Text style={[styles.emptyText, { color: palette.secondary }]}>
        Check the spelling, or search for a person, a hashtag or a place.
      </Text>
      <Pressable
        onPress={onReset}
        accessibilityRole="button"
        accessibilityLabel="Try a different search"
        style={[styles.emptyButton, { borderColor: palette.border }]}>
        <Text style={[styles.emptyButtonText, { color: palette.text }]}>
          Try a different search
        </Text>
      </Pressable>
      {onExplore ? (
        <Pressable onPress={onExplore} accessibilityRole="button" accessibilityLabel="Open Explore">
          <Text style={[styles.emptyLink, { color: FOLLOW_BLUE }]}>Open Explore</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A heading under the field: "Recent" + "Clear all". */
export function RecentHeader({ onClear }: { onClear: () => void }) {
  const palette = useExplorePalette();
  return (
    <View style={styles.recentHeader}>
      <Text style={[styles.sectionTitle, { color: palette.text }]}>Recent</Text>
      <Pressable
        onPress={onClear}
        accessibilityRole="button"
        accessibilityLabel="Clear all recent searches"
        hitSlop={8}>
        <Text style={[styles.clearAll, { color: FOLLOW_BLUE }]}>Clear all</Text>
      </Pressable>
    </View>
  );
}

/** The grey # tile for a hashtag with no post image yet. */
export function HashTile({
  image,
  size,
  radius = 8,
}: {
  image?: string;
  size: number;
  radius?: number;
}) {
  const palette = useExplorePalette();
  if (image) {
    return (
      <Image
        source={{ uri: image }}
        style={{ width: size, height: size, borderRadius: radius, backgroundColor: palette.skeleton }}
      />
    );
  }
  return (
    <View
      style={[
        styles.hashTile,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: palette.searchBg,
        },
      ]}>
      <Text style={[styles.hashMark, { color: palette.text, fontSize: size * 0.42 }]}>#</Text>
    </View>
  );
}

/** Where a row goes when it is opened from Search. */
export function openPerson(username: string, profile?: import('@/lib/profileQueries').PartialProfile) {
  Haptics.selectionAsync().catch(() => {});
  go(profileRoute(profile ? { ...profile, username: profile.username || username } : { username }));
}

export function openTag(tag: string) {
  Haptics.selectionAsync().catch(() => {});
  go(`/explore/tag/${encodeURIComponent(tag)}`);
}

export function openPlace(placeId: string) {
  Haptics.selectionAsync().catch(() => {});
  go(`/explore/place/${encodeURIComponent(placeId)}`);
}

export function openPlaceMap(placeId: string) {
  Haptics.selectionAsync().catch(() => {});
  go(`/explore/place/${encodeURIComponent(placeId)}/map`);
}

export function openAudio(audioId: string) {
  Haptics.selectionAsync().catch(() => {});
  go(`/reels/audio/${encodeURIComponent(audioId)}`);
}

export const discoverStyles = StyleSheet.create({
  screen: { flex: 1 },
});

const styles = StyleSheet.create({
  follow: {
    minHeight: 32,
    minWidth: 88,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followCompact: { minHeight: 30, minWidth: 76, paddingHorizontal: 10 },
  followText: { fontSize: 14, fontWeight: '700' },
  followTextCompact: { fontSize: 13 },

  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 18,
    paddingBottom: 8,
    gap: 8,
  },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  sectionAction: { fontSize: 14, fontWeight: '600' },

  recentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 16,
    paddingBottom: 8,
  },
  clearAll: { fontSize: 14, fontWeight: '600' },

  empty: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 48, gap: 10 },
  emptyArt: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    marginBottom: 6,
  },
  emptyLine: { width: 26, height: 2, borderRadius: 1 },
  emptyLineShort: { width: 16 },
  emptyTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyText: { fontSize: 14, lineHeight: 19, textAlign: 'center' },
  emptyButton: {
    marginTop: 8,
    minHeight: 40,
    paddingHorizontal: 18,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyButtonText: { fontSize: 14, fontWeight: '700' },
  emptyLink: { fontSize: 14, fontWeight: '600', paddingVertical: 6 },

  hashTile: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  hashMark: { fontWeight: '700' },
});
