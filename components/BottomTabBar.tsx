/**
 * The five-slot bottom tab bar.
 *
 * Expo Router's Tabs renders this through `tabBar`, so the bar is the only
 * bottom navigation in the app:
 *
 *   Home      Filled black house on /home, grey outline elsewhere. A red badge
 *             shows the unread notifications. Long press -> Feed preferences.
 *             A second tap scrolls the feed to the top.
 *   Explore   Magnifier. A second tap refreshes the grid.
 *   Create    A larger + in a square. It is an action, not a tab: it opens
 *             `components/CreateSheet.tsx` over the current tab.
 *   Reels     Play. A dot marks new reels until the tab is opened once.
 *   Profile   Your own photo with a ring when your story is unseen. Long press
 *             -> Switch account, Add account, Settings.
 *
 * The bar shows only for the four routes inside `app/(tabs)`; every player,
 * chat, camera, story viewer and create step lives outside that group, so the
 * bar is gone there without a special case.
 *
 * State comes from `store/tabStore.ts`. The badge numbers are read from the
 * notification and DM stores on every render, then copied into the tab store so
 * a push event and a screen tap always agree.
 */
import { useEffect, useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { CreateSheet } from '@/components/CreateSheet';
import { ListRow, Sheet } from '@/components/profile/ui';
import { hasUnseenStories } from '@/store/storyStore';
import { useDmStore } from '@/store/dmStore';
import { useNotificationStore, useUnreadNotifications } from '@/store/notificationStore';
import { useProfileStore } from '@/store/profileStore';
import { useStoryStore } from '@/store/storyStore';
import { useTabStore, type TabKey } from '@/store/tabStore';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { go, goReplace } from '@/utils/navigation';

/** Route names inside app/(tabs)/_layout.tsx, in bar order. */
const TAB_ROUTES: { name: TabKey; label: string }[] = [
  { name: 'home', label: 'Home' },
  { name: 'explore', label: 'Explore' },
  { name: 'reels', label: 'Reels' },
  { name: 'profile', label: 'Profile' },
];

/** Five slots: the centre one is the Create action, not a route. */
const SLOTS: (TabKey | 'create')[] = ['home', 'explore', 'create', 'reels', 'profile'];

export function BottomTabBar({ state, navigation }: BottomTabBarProps) {
  const theme = useTheme();
  const { safeBottom } = useLayout();

  const activeRoute = (state.routes[state.index]?.name ?? 'home') as TabKey;
  const activeTab = useTabStore((store) => store.activeTab);
  const setActiveTab = useTabStore((store) => store.setActiveTab);
  const bumpScroll = useTabStore((store) => store.bumpScroll);
  const openCreateSheet = useTabStore((store) => store.openCreateSheet);
  const reelsDot = useTabStore((store) => store.reelsDot);
  const markReelsSeen = useTabStore((store) => store.markReelsSeen);
  const setBadge = useTabStore((store) => store.setBadge);
  const setFeedPref = useTabStore((store) => store.setFeedPref);
  const feedPrefs = useTabStore((store) => store.feedPrefs);

  // Badge sources: the notification list and the DM thread list.
  const unreadNotifications = useUnreadNotifications();
  const unreadDMs = useDmStore((store) =>
    store.threads.reduce((total, thread) => total + Math.max(0, thread.unread ?? 0), 0)
  );

  const me = useProfileStore((store) => store.me);
  const myAvatar = useProfileStore((store) => store.users[store.me]?.avatar);
  const stories = useStoryStore((store) => store.stories);
  const seen = useStoryStore((store) => store.seen);
  const ring = hasUnseenStories({ stories, seen }, me);

  // Keep the store in step with both lists, so sockets and taps agree.
  useEffect(() => {
    setBadge('notifications', unreadNotifications);
    setBadge('dms', unreadDMs);
  }, [unreadNotifications, unreadDMs, setBadge]);

  useEffect(() => {
    setActiveTab(activeRoute);
    if (activeRoute === 'reels') markReelsSeen();
  }, [activeRoute, setActiveTab, markReelsSeen]);

  // Read the list once on mount so a cold start still shows the badge.
  const hydrateNotifications = useNotificationStore((store) => store.hydrate);
  useEffect(() => {
    void hydrateNotifications();
  }, [hydrateNotifications]);

  // Local sheet state, so the bar is self-contained.
  const [feedOpen, setFeedOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const press = (name: TabKey) => {
    const index = state.routes.findIndex((route) => route.name === name);
    const isFocused = state.index === index && activeTab === name;

    if (isFocused) {
      // Instagram: a second tap returns the tab to the top.
      bumpScroll(name);
      return;
    }

    const event = navigation.emit({
      type: 'tabPress',
      target: state.routes[index]?.key,
      canPreventDefault: true,
    });
    if (event.defaultPrevented) return;
    navigation.navigate(name);
    setActiveTab(name);
  };

  return (
    <View>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: theme.background,
            borderTopColor: theme.border,
            paddingBottom: Math.max(safeBottom, 6),
          },
        ]}>
        {SLOTS.map((slot) => {
          if (slot === 'create') {
            return (
              <View key="create" style={styles.slot}>
                {renderCreate(openCreateSheet, theme.text)}
              </View>
            );
          }

          const tab = TAB_ROUTES.find((item) => item.name === slot) ?? TAB_ROUTES[0];
          const active = activeRoute === tab.name;
          const color = active ? theme.text : theme.textMuted;

          if (tab.name === 'profile') {
            return (
              <Pressable
                key={tab.name}
                onPress={() => press('profile')}
                onLongPress={() => setProfileOpen(true)}
                delayLongPress={350}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel="Profile"
                accessibilityHint="Long press for accounts and settings"
                style={styles.slot}>
                {myAvatar ? (
                  <Image
                    source={{ uri: myAvatar }}
                    style={[
                      styles.avatar,
                      { borderColor: active ? theme.text : theme.border },
                      ring && styles.avatarRing,
                    ]}
                  />
                ) : (
                  <View
                    style={[
                      styles.avatar,
                      styles.avatarFallback,
                      { backgroundColor: theme.surface, borderColor: active ? theme.text : theme.border },
                    ]}>
                    <Ionicons name="person" size={16} color={color} />
                  </View>
                )}
              </Pressable>
            );
          }

          const badge =
            tab.name === 'home' && unreadNotifications > 0 ? unreadNotifications : 0;
          const dot = tab.name === 'reels' && reelsDot;

          return (
            <Pressable
              key={tab.name}
              onPress={() => press(tab.name)}
              onLongPress={tab.name === 'home' ? () => setFeedOpen(true) : undefined}
              delayLongPress={350}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={
                tab.name === 'home' && badge
                  ? `Home, ${badge} unread notifications`
                  : tab.label
              }
              accessibilityHint={tab.name === 'home' ? 'Long press for feed preferences' : undefined}
              style={styles.slot}>
              <Ionicons
                name={
                  tab.name === 'home'
                    ? active
                      ? 'home'
                      : 'home-outline'
                    : tab.name === 'explore'
                      ? active
                        ? 'search'
                        : 'search-outline'
                      : active
                        ? 'play-circle'
                        : 'play-circle-outline'
                }
                size={25}
                color={color}
              />
              {badge > 0 ? (
                <View style={[styles.badge, { backgroundColor: theme.danger, borderColor: theme.background }]}>
                  <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
                </View>
              ) : null}
              {dot ? (
                <View style={[styles.dot, { backgroundColor: theme.accent, borderColor: theme.background }]} />
              ) : null}
            </Pressable>
          );
        })}

      </View>

      <CreateSheet />

      {/* Long press Home: feed preferences. */}
      <Sheet visible={feedOpen} onClose={() => setFeedOpen(false)} title="Feed preferences">
        <View style={styles.prefRow}>
          <View style={styles.prefBody}>
            <Text style={[styles.prefTitle, { color: theme.text }]}>Show suggested posts</Text>
            <Text style={[styles.prefSubtitle, { color: theme.textMuted }]}>
              Posts from accounts you do not follow.
            </Text>
          </View>
          <Switch
            value={feedPrefs.suggested}
            onValueChange={(value) => setFeedPref('suggested', value)}
            accessibilityLabel="Show suggested posts"
            trackColor={{ true: theme.accent, false: theme.border }}
            thumbColor="#FFFFFF"
          />
        </View>
        <View style={styles.prefRow}>
          <View style={styles.prefBody}>
            <Text style={[styles.prefTitle, { color: theme.text }]}>Snooze recommendations</Text>
            <Text style={[styles.prefSubtitle, { color: theme.textMuted }]}>
              Hide suggestions for 30 days.
            </Text>
          </View>
          <Switch
            value={feedPrefs.snooze}
            onValueChange={(value) => setFeedPref('snooze', value)}
            accessibilityLabel="Snooze recommendations"
            trackColor={{ true: theme.accent, false: theme.border }}
            thumbColor="#FFFFFF"
          />
        </View>
        <ListRow
          title="Favorites"
          subtitle="See the accounts you never want to miss"
          icon="star-outline"
          onPress={() => {
            setFeedOpen(false);
            go('/feed/saved');
          }}
        />
        <ListRow
          title="Following"
          subtitle="Only posts from people you follow"
          icon="people-outline"
          onPress={() => {
            setFeedOpen(false);
            goReplace('/home');
          }}
        />
        <ListRow title="Done" onPress={() => setFeedOpen(false)} />
      </Sheet>

      {/* Long press Profile: accounts and settings. */}
      <Sheet visible={profileOpen} onClose={() => setProfileOpen(false)} title={`@${me}`}>
        <ListRow
          title="Switch account"
          icon="swap-horizontal-outline"
          onPress={() => {
            setProfileOpen(false);
            go('/settings/account/switch');
          }}
        />
        <ListRow
          title="Add account"
          icon="person-add-outline"
          onPress={() => {
            setProfileOpen(false);
            go('/settings/account/add');
          }}
        />
        <ListRow
          title="Settings"
          icon="settings-outline"
          onPress={() => {
            setProfileOpen(false);
            go('/settings');
          }}
        />
        <ListRow title="Cancel" onPress={() => setProfileOpen(false)} />
      </Sheet>
    </View>
  );
}

/** The larger square + that opens CreateSheet. */
function renderCreate(onPress: () => void, color: string) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Create"
      accessibilityHint="Post, reel, story or live"
      style={({ pressed }) => [styles.createButton, pressed && styles.pressed]}>
      <View style={[styles.createSquare, { borderColor: color }]}>
        <Ionicons name="add" size={28} color={color} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 4,
  },
  slot: {
    flex: 1,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createButton: { alignItems: 'center', justifyContent: 'center' },
  createSquare: {
    width: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
  badge: {
    position: 'absolute',
    top: 6,
    right: '24%',
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  dot: {
    position: 'absolute',
    top: 10,
    right: '33%',
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1,
  },
  avatar: {
    width: 27,
    height: 27,
    borderRadius: 14,
    borderWidth: 1,
  },
  avatarRing: { borderWidth: 2 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingVertical: 8,
  },
  prefBody: { flex: 1, minWidth: 0 },
  prefTitle: { fontSize: 15, fontWeight: '600' },
  prefSubtitle: { fontSize: 12, marginTop: 2 },
});
