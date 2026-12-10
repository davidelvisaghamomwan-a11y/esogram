/**
 * Horizontal "Suggested for you" section.
 *
 * It appears in the Feed after the third post, under another user's bio, and at
 * the bottom of the Followers / Following lists. The same 160 px cards are
 * used everywhere; only the title, the See All target and the reason change.
 *
 * Follow: the button becomes Following at once, the card stays for one second,
 * then slides out and the next card slides in. Dismiss: the card leaves at once
 * and the 3 s Undo bar appears.
 */
import { useEffect, useRef, useState } from 'react';
import {
  LayoutAnimation,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';
import { categoryForProfile, type SuggestedUser } from '@/data/mockSuggested';
import { useLayout } from '@/lib/layout';
import { useSuggestedPalette } from '@/lib/suggestedTheme';
import { useFollowStore } from '@/store/followStore';
import { useSuggestedStore } from '@/store/suggestedStore';
import { go } from '@/utils/navigation';
import { SuggestedCard } from './SuggestedCard';
import { SuggestedUndoSnackbar } from './SuggestedUndoSnackbar';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export type SuggestedSectionVariant = 'feed' | 'profile' | 'followers' | 'explore';

export function SuggestedSection({
  variant,
  username,
}: {
  variant: SuggestedSectionVariant;
  /** The profile or followers owner, for the route and the reason line. */
  username?: string;
}) {
  const palette = useSuggestedPalette();
  const { gutter } = useLayout();
  const suggested = useSuggestedStore((state) => state.suggested);
  const preferences = useSuggestedStore((state) => state.preferences);
  const followPreferences = useFollowStore((state) => state.preferences);
  const [leaving, setLeaving] = useState<string[]>([]);
  const [pending, setPending] = useState<Record<string, 'following' | 'requested'>>({});
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
    },
    []
  );

  if (variant === 'feed' && !preferences.showInFeed) return null;
  if (variant === 'profile' && !preferences.showInProfile) return null;
  if (variant === 'followers' && !followPreferences.showSuggestedPeople) return null;

  const rows = suggested
    .filter((user) => !leaving.includes(user.username))
    .filter((user) => {
      if (!preferences.useContacts && user.reason === 'contacts') return false;
      if (!preferences.useLocation && user.nearby) return false;
      if (variant === 'profile' && username) {
        return user.category === categoryForProfile(username);
      }
      return true;
    })
    .filter((user) => (!user.isFollowing && !user.isRequested) || Boolean(pending[user.username]))
    .slice(0, 8);

  if (!rows.length) return null;

  const title = variant === 'profile' ? 'Suggested' : 'Suggested for you';
  const seeAll =
    variant === 'profile' && username
      ? `/profile/${encodeURIComponent(username)}/suggested`
      : '/explore/people';
  const reasonOverride =
    variant === 'followers' && username ? `Because you follow @${username}` : undefined;

  const removeAfterFollow = (user: SuggestedUser) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setLeaving((current) => [...current, user.username]);
    setPending((current) => {
      const next = { ...current };
      delete next[user.username];
      return next;
    });
  };

  const onFollow = (user: SuggestedUser) => {
    const result = useSuggestedStore.getState().followUser(user.username);
    if (result === 'none') return;
    setPending((current) => ({ ...current, [user.username]: result }));
    const timer = setTimeout(() => removeAfterFollow(user), 1000);
    timers.current.push(timer);
  };

  const onDismiss = (user: SuggestedUser) => {
    // The store removes the row. Undo adds it back, so a local `leaving` flag
    // here would keep the restored card hidden forever.
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    useSuggestedStore.getState().dismissUser(user.username);
  };

  return (
    <View style={styles.wrap}>
      <View style={[styles.head, { paddingHorizontal: gutter }]}>
        <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
        <Pressable
          onPress={() => go(seeAll)}
          accessibilityRole="button"
          accessibilityLabel="See all suggested people"
          hitSlop={8}>
          <Text style={[styles.seeAll, { color: palette.follow }]}>See All</Text>
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.row, { paddingHorizontal: gutter }]}>
        {rows.map((user) => (
          <SuggestedCard
            key={user.username}
            user={user}
            onOpen={() => go(`/profile/${encodeURIComponent(user.username)}`)}
            onFollow={() => onFollow(user)}
            onDismiss={() => onDismiss(user)}
            stateOverride={pending[user.username]}
            reasonOverride={reasonOverride}
          />
        ))}
      </ScrollView>
      <SuggestedUndoSnackbar />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 8, paddingBottom: 14, position: 'relative' },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
  },
  title: { fontSize: 15, fontWeight: '700' },
  seeAll: { fontSize: 14, fontWeight: '700' },
  row: { gap: 12 },
});
