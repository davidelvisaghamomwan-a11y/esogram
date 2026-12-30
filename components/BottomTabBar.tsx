/**
 * The five-slot bottom tab bar.
 *
 * Expo Router's Tabs renders this through `tabBar`, so the bar is the only
 * bottom navigation in the app:
 *
 *   Home      Filled black house on /home, grey outline elsewhere. Long press
 *             -> Feed preferences. A second tap scrolls the feed to the top.
 *             No badge number is shown on this tab.
 *   Explore   Magnifier. A second tap refreshes the grid.
 *   Create    A larger + in a square. It is an action, not a tab: it opens
 *             the camera straight away at `/create-flow/camera?mode=post`.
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
import { Platform, StyleSheet, Switch, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { lightHaptic, selectionHaptic } from '@/lib/haptics';
import { Ionicons } from '@expo/vector-icons';
import { Icon } from '@/components/Icon';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import { EsogramLogo } from '@/components/EsogramLogo';
import { ListRow, Sheet } from '@/components/profile/ui';
import { hasUnseenStories } from '@/store/storyStore';
import { useDmStore } from '@/store/dmStore';
import { useNotificationStore, useUnreadNotifications } from '@/store/notificationStore';
import { useReelsStore } from '@/store/reelsStore';
import { useProfileStore } from '@/store/profileStore';
import { useStoryStore } from '@/store/storyStore';
import { useTabStore, type TabKey } from '@/store/tabStore';
import { openCreateCamera } from '@/src/navigation/createFlow';
import { useTheme } from '@/lib/theme';
import { useLayout, WEB_COMPACT_NAV_WIDTH, WEB_NAV_BREAKPOINT, WEB_NAV_WIDTH, WEB_WIDE_NAV_BREAKPOINT } from '@/lib/layout';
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
  const { safeBottom, tablet, width } = useLayout();
  const desktopWeb = Platform.OS === 'web' && width >= WEB_NAV_BREAKPOINT;
  const compactWeb = width < WEB_WIDE_NAV_BREAKPOINT;

  const activeRoute = (state.routes[state.index]?.name ?? 'home') as TabKey;
  // Reels fills the whole screen, so its fixed bottom bar sits over the video.
  const reelsOverlay = activeRoute === 'reels' && !desktopWeb;
  const barText = reelsOverlay ? '#FFFFFF' : theme.text;
  const barMuted = reelsOverlay ? 'rgba(255,255,255,0.65)' : theme.textMuted;
  const activeTab = useTabStore((store) => store.activeTab);
  const setActiveTab = useTabStore((store) => store.setActiveTab);
  const bumpScroll = useTabStore((store) => store.bumpScroll);
  const reelsDot = useTabStore((store) => store.reelsDot);
  const markReelsSeen = useTabStore((store) => store.markReelsSeen);
  const setBadge = useTabStore((store) => store.setBadge);
  const setFeedPref = useTabStore((store) => store.setFeedPref);
  const feedPrefs = useTabStore((store) => store.feedPrefs);

  // Badge source: the DM thread list. Home shows no number badge.
  const unreadDMs = useDmStore((store) =>
    store.threads.reduce((total, thread) => total + Math.max(0, thread.unread ?? 0), 0)
  );
  // Notifications uses the same count as the Home heart and alert bar.
  const unreadNotifications = useUnreadNotifications();

  const me = useProfileStore((store) => store.me);
  const myAvatar = useProfileStore((store) => store.users[store.me]?.avatar);
  const stories = useStoryStore((store) => store.stories);
  const seen = useStoryStore((store) => store.seen);
  const ring = hasUnseenStories({ stories, seen }, me);

  // Keep the store in step with the DM list, so sockets and taps agree.
  useEffect(() => {
    setBadge('notifications', unreadNotifications);
    setBadge('dms', unreadDMs);
  }, [unreadDMs, unreadNotifications, setBadge]);

  // Load the Reels page while the user is still on another tab, so opening
  // Reels starts the first video at once instead of waiting for the network.
  useEffect(() => {
    if (useReelsStore.getState().status === 'idle') void useReelsStore.getState().load();
  }, []);

  useEffect(() => {
    setActiveTab(activeRoute);
    if (activeRoute === 'reels') markReelsSeen();
  }, [activeRoute, setActiveTab, markReelsSeen]);

  // Read the list once on mount so a cold start still shows the badge.
  const hydrateNotifications = useNotificationStore((store) => store.hydrate);
  useEffect(() => {
    void hydrateNotifications();
  }, [hydrateNotifications]);

  // The centre + opens the camera at once. No menu or gallery in between.
  const openCamera = () => openCreateCamera();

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
    selectionHaptic();
    navigation.navigate(name);
    setActiveTab(name);
  };

  // Swipe left or right on the bar: next or previous tab, in bar order.
  // The gesture lives on the bar only, never over a list, so it cannot fight
  // a vertical feed, a horizontal story tray or a reel swipe.
  const swipeTab = (direction: 1 | -1) => {
    const order = TAB_ROUTES.map((tab) => tab.name);
    const current = order.indexOf(activeRoute);
    const next = current + direction;
    if (current < 0 || next < 0 || next >= order.length) return;
    press(order[next]);
  };

  const tabSwipe = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-24, 24])
    .failOffsetY([-24, 24])
    .onEnd((event) => {
      const dx = event.translationX;
      const fast = Math.abs(event.velocityX) >= 500 && Math.abs(dx) >= 16;
      const long = Math.abs(dx) >= 48;
      if (!fast && !long) return;
      if (Math.abs(dx) < Math.abs(event.translationY) * 1.5) return;
      swipeTab(dx < 0 ? 1 : -1);
    });

  return (
    <View style={desktopWeb ? { width: compactWeb ? WEB_COMPACT_NAV_WIDTH : WEB_NAV_WIDTH, alignSelf: 'stretch', backgroundColor: theme.background, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: theme.border } : reelsOverlay ? styles.reelsOverlay : undefined}>
      {desktopWeb ? (
        <View style={styles.desktopBar}>
          <Pressable onPress={() => press('home')} accessibilityRole="button" accessibilityLabel="Esogram home" style={styles.desktopLogo}>
            <EsogramLogo tone={theme.isDark ? 'light' : 'dark'} markWidth={compactWeb ? 30 : 38} fontSize={23} showWordmark={!compactWeb} />
          </Pressable>
          {([
            { key: 'home', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
            { key: 'search', label: 'Search', icon: 'search-outline', activeIcon: 'search' },
            { key: 'explore', label: 'Explore', icon: 'compass-outline', activeIcon: 'compass' },
            { key: 'reels', label: 'Reels', icon: 'film-outline', activeIcon: 'film' },
            { key: 'messages', label: 'Messages', icon: 'paper-plane-outline', activeIcon: 'paper-plane' },
            { key: 'notifications', label: 'Notifications', icon: 'heart-outline', activeIcon: 'heart' },
            { key: 'create', label: 'Create', icon: 'add-circle-outline', activeIcon: 'add-circle' },
            { key: 'profile', label: 'Profile', icon: 'person-outline', activeIcon: 'person' },
          ] as const).map((item) => {
            const selected = item.key === activeRoute;
            const badgeCount = item.key === 'messages' ? unreadDMs : item.key === 'notifications' ? unreadNotifications : 0;
            const onPress = () => {
              if (item.key === 'home' || item.key === 'explore' || item.key === 'reels' || item.key === 'profile') press(item.key);
              else if (item.key === 'create') { lightHaptic(); openCamera(); }
              else if (item.key === 'messages') go('/direct/inbox');
              else if (item.key === 'notifications') go('/notifications');
              else go('/search');
            };
            return (
              <Pressable
                key={item.key}
                onPress={onPress}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                accessibilityState={selected ? { selected: true } : undefined}
                style={({ pressed }) => [
                  styles.desktopItem,
                  compactWeb && styles.desktopCompactItem,
                  selected && { backgroundColor: theme.surface },
                  pressed && { backgroundColor: theme.surfaceAlt },
                ]}>
                <View style={styles.desktopIconWrap}>
                  {item.key === 'profile' ? (
                    <EsogramAvatar imageUrl={myAvatar} username={me} size={26} fallbackIcon="person" ringColor={ring ? theme.accent : undefined} ringWidth={1} />
                  ) : (
                    <Ionicons name={selected ? item.activeIcon : item.icon} size={26} color={theme.text} />
                  )}
                  {badgeCount > 0 ? (
                    <View style={[styles.desktopBadge, { borderColor: theme.background }]}>
                      <Text style={styles.desktopBadgeText}>{badgeCount > 9 ? '9+' : badgeCount}</Text>
                    </View>
                  ) : null}
                </View>
                {!compactWeb ? <Text style={[styles.desktopLabel, { color: theme.text, fontWeight: selected ? '700' : '400' }]}>{item.label}</Text> : null}
              </Pressable>
            );
          })}
          <Pressable
            onPress={() => go('/settings')}
            accessibilityRole="button"
            accessibilityLabel="More"
            style={({ pressed }) => [
              styles.desktopItem,
              styles.desktopSettings,
              compactWeb && styles.desktopCompactItem,
              pressed && { backgroundColor: theme.surfaceAlt },
            ]}>
            <Ionicons name="menu-outline" size={26} color={theme.text} />
            {!compactWeb ? <Text style={[styles.desktopLabel, { color: theme.text }]}>More</Text> : null}
          </Pressable>
        </View>
      ) : (
      <GestureDetector gesture={tabSwipe}>
      <View
        style={[
          styles.bar,
          {
            minHeight: tablet ? 72 : 60,
            backgroundColor: reelsOverlay ? 'rgba(0,0,0,0.55)' : theme.background,
            borderTopColor: reelsOverlay ? 'rgba(255,255,255,0.14)' : theme.border,
            paddingBottom: Math.max(safeBottom, 6),
          },
        ]}>
        {SLOTS.map((slot) => {
          if (slot === 'create') {
            return (
              <View key="create" style={styles.slot}>
                {renderCreate(openCamera, reelsOverlay ? '#FFFFFF' : theme.text)}
              </View>
            );
          }

          const tab = TAB_ROUTES.find((item) => item.name === slot) ?? TAB_ROUTES[0];
          const active = activeRoute === tab.name;
          const color = active ? barText : barMuted;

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
                style={[styles.slot, tablet ? { minHeight: 60 } : null]}>
                {/* 28 px: the photo, or the person icon when there is none. */}
                <EsogramAvatar
                  imageUrl={myAvatar}
                  username={me}
                  size={tablet ? 32 : 28}
                  fallbackIcon="person"
                  ringColor={ring ? theme.accent : undefined}
                  ringWidth={1}
                />
              </Pressable>
            );
          }

          const dot = tab.name === 'reels' && reelsDot;

          return (
            <Pressable
              key={tab.name}
              onPress={() => press(tab.name)}
              onLongPress={tab.name === 'home' ? () => setFeedOpen(true) : undefined}
              delayLongPress={350}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={tab.label}
              accessibilityHint={tab.name === 'home' ? 'Long press for feed preferences' : undefined}
              style={styles.slot}>
              <Icon
                name={
                  tab.name === 'home'
                    ? active
                      ? 'home-filled'
                      : 'home'
                    : tab.name === 'explore'
                      ? 'search'
                      : active
                        ? 'reels-filled'
                        : 'reels'
                }
                size={tablet ? 30 : 26}
                color={color}
              />
              {dot ? (
                <View style={[styles.dot, { backgroundColor: theme.accent, borderColor: reelsOverlay ? '#000000' : theme.background }]} />
              ) : null}
            </Pressable>
          );
        })}

      </View>
      </GestureDetector>
      )}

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

/** The larger square + that opens the camera. */
function renderCreate(onPress: () => void, color: string) {
  return (
    <Pressable
      onPress={() => {
        lightHaptic();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel="Create"
      accessibilityHint="Opens the camera"
      style={({ pressed }) => [styles.createButton, pressed && styles.pressed]}>
      <Icon name="create" size={31} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  reelsOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 20,
    elevation: 20,
  },
  desktopBar: { flex: 1, paddingHorizontal: 12, paddingVertical: 16 },
  desktopLogo: { minHeight: 76, justifyContent: 'center', paddingHorizontal: 10, marginBottom: 12 },
  desktopItem: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 12, borderRadius: 8, marginBottom: 4 },
  desktopCompactItem: { justifyContent: 'center', paddingHorizontal: 0 },
  desktopIconWrap: { position: 'relative', width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  desktopBadge: {
    position: 'absolute',
    top: -5,
    right: -7,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#FF3040',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desktopBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  desktopLabel: { fontSize: 16, flexShrink: 1 },
  desktopCount: { fontSize: 12, fontWeight: '700', marginLeft: 'auto' },
  desktopSettings: { marginTop: 'auto' },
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
