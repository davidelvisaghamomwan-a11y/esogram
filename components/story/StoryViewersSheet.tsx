/**
 * Story viewers sheet — the white 70% panel behind the eye and heart buttons.
 *
 * Design rules (why it looks like this):
 *   - It slides up over the story instead of opening a full page, so the owner
 *     keeps the story in view and knows what the numbers refer to.
 *   - Header shows the eye, the total and the word "Viewers", so the number is
 *     read in one look; the search icon expands in place.
 *   - Viewers, Likes and Replies are tabs, because a like is not a view and a
 *     reply is not a like. The counts sit in the tab labels.
 *   - Rows put the avatar left, name and relationship middle, and Follow right,
 *     so the owner can follow back without leaving the sheet.
 *   - "Top" puts close friends first, then people you follow back, then people
 *     who follow you, then everyone else. "Recent" and "Followers First" are
 *     the two other orders.
 *   - Only the owner sees this list. A 403 shows "Only you can see this".
 *
 * Seen / realtime: the list reads `store/storyViewersStore.ts`, so a socket
 * `new_viewer` adds a row at the top, pops the count and fades the row in for
 * two seconds. `lastAdded` is set by the realtime handler.
 *
 * Deep links: each tab has a route file:
 *   /story/:id/viewers  /story/:id/likes  /story/:id/replies  /story/:id/insights
 * `syncLinks` makes a tab tap move the URL, so Back returns to the story and a
 * shared link opens the right tab.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  FlatList,
  Modal,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { followRemote, unfollowRemote } from '@/lib/followApi';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { useTheme } from '@/lib/theme';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { timeAgoLabel, type StoryReplyRow, type ViewerRow } from '@/lib/mockStoryViewers';
import type { Story } from '@/lib/storyData';
import { useProfileStore } from '@/store/profileStore';
import { useStoryStore } from '@/store/storyStore';
import { useStoryViewersStore, viewerRank } from '@/store/storyViewersStore';
import { go, goBack } from '@/utils/navigation';
import {
  buildStoryInsightsLink,
  buildStoryLikesLink,
  buildStoryRepliesLink,
  buildStorySettingsLink,
  buildStoryViewersLink,
} from '@/utils/storyViewersDeepLink';
import { fonts2026 } from '@/src/theme/fonts2026';

function useViewerStyles() {
  const theme = useTheme();
  return useMemo(() => {
    const C = { background: theme.background, surface: theme.surface, text: theme.text,
      secondary: theme.textMuted, blue: theme.accent, onAccent: theme.onAccent,
      followingBg: theme.surface, heart: theme.danger, border: theme.border, green: theme.accent };
    return { C, styles: createStyles(C) };
  }, [theme]);
}

export type ViewerTab = 'viewers' | 'likes' | 'replies';
export type ViewerSort = 'top' | 'recent' | 'followers';

type Props = {
  story: Story | null;
  visible: boolean;
  onClose: () => void;
  initialTab?: ViewerTab;
  /**
   * Route screens set this so a tab tap changes the URL. The in-story sheet
   * leaves it false: moving to another route would close the story.
   */
  syncLinks?: boolean;
  /** Deep link id, used when the route param is a story id, not a handle. */
  storyId?: string;
};

const SORTS: { key: ViewerSort; label: string }[] = [
  { key: 'top', label: 'Top' },
  { key: 'recent', label: 'Recent' },
  { key: 'followers', label: 'Followers First' },
];

function haptic(style: Haptics.ImpactFeedbackStyle = Haptics.ImpactFeedbackStyle.Light) {
  if (Platform.OS === 'web') return;
  Haptics.impactAsync(style).catch(() => {});
}

export function StoryViewersSheet({ story, visible, onClose, initialTab = 'viewers', syncLinks, storyId }: Props) {
  const { C, styles } = useViewerStyles();
  const insets = useSafeAreaInsets();
  const id = storyId ?? story?.id ?? '';
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const followingMap = useProfileStore((state) => state.following);
  const removeFollower = useProfileStore((state) => state.removeFollower);

  const canView = useStoryViewersStore((state) => state.canView);
  const ensure = useStoryViewersStore((state) => state.ensure);
  const viewersMap = useStoryViewersStore((state) => state.viewers);
  const likesMap = useStoryViewersStore((state) => state.likes);
  const repliesMap = useStoryViewersStore((state) => state.replies);
  const lastAdded = useStoryViewersStore((state) => state.lastAdded);
  const addReply = useStoryViewersStore((state) => state.addReply);
  const likeReply = useStoryViewersStore((state) => state.likeReply);
  const hideFrom = useStoryViewersStore((state) => state.hideFrom);

  const hidden = useStoryStore((state) => state.settings.hideFrom);
  const allStories = useStoryStore((state) => state.stories);

  const [tab, setTab] = useState<ViewerTab>(initialTab);
  // The story bottom bar opens this sheet on Viewers or Likes; follow the prop.
  useEffect(() => {
    if (visible) setTab(initialTab);
  }, [initialTab, visible]);
  const [sort, setSort] = useState<ViewerSort>('recent');
  const [sortOpen, setSortOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [section, setSection] = useState<'story' | 'today'>('story');
  const [toast, setToast] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [actionUser, setActionUser] = useState<ViewerRow | null>(null);
  const [followUser, setFollowUser] = useState<ViewerRow | null>(null);
  const [viewerError, setViewerError] = useState(false);

  // Count pop: the number scales up when a new viewer lands.
  const countScale = useRef(new Animated.Value(1)).current;
  const sheetY = useRef(new Animated.Value(0)).current;
  const toastOpacity = useRef(new Animated.Value(0)).current;

  const owner = story?.username ?? '';
  const isOwner = Boolean(story && owner === me);

  // Device rows first, then GET /api/stories/:id/viewers. When the call fails
  // (offline or 403) the sheet keeps the device rows as the fallback.
  useEffect(() => {
    if (!visible || !id || !isOwner) return;
    ensure(id);
    if (!story?.remoteId) return;
    let active = true;
    setViewerError(false);
    void useStoryViewersStore.getState().syncViewers(id).then((ok) => { if (active && !ok) setViewerError(true); });
    return () => { active = false; };
  }, [ensure, id, isOwner, visible, story?.remoteId]);

  useEffect(() => {
    if (tab !== 'viewers' || section !== 'today' || !isOwner) return;
    for (const item of allStories[owner] ?? []) ensure(item.id);
  }, [allStories, ensure, isOwner, owner, section, tab]);

  useEffect(() => {
    if (!lastAdded || lastAdded.storyId !== id) return;
    setHighlight(lastAdded.username);
    countScale.setValue(1.25);
    Animated.spring(countScale, { toValue: 1, useNativeDriver: true, friction: 4 }).start();
    const timer = setTimeout(() => setHighlight(null), 2000);
    return () => clearTimeout(timer);
  }, [countScale, id, lastAdded]);

  useEffect(() => {
    if (!toast) return;
    toastOpacity.setValue(0);
    Animated.timing(toastOpacity, { toValue: 1, duration: 120, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(toastOpacity, { toValue: 0, duration: 180, useNativeDriver: true }).start(() =>
        setToast(null)
      );
    }, 1800);
    return () => clearTimeout(timer);
  }, [toast, toastOpacity]);

  // Swipe down on the handle/header to close. A short drag springs back.
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) => gesture.dy > 6,
      onPanResponderMove: (_, gesture) => {
        if (gesture.dy > 0) sheetY.setValue(gesture.dy);
      },
      onPanResponderRelease: (_, gesture) => {
        if (gesture.dy > 90) {
          Animated.timing(sheetY, { toValue: 600, duration: 160, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(onClose);
        } else {
          Animated.spring(sheetY, { toValue: 0, useNativeDriver: true }).start();
        }
      },
    })
  ).current;

  const baseViewers = viewersMap[id] ?? [];
  const likes = likesMap[id] ?? [];
  const replies = repliesMap[id] ?? [];

  /** Union of every story this account posted today, latest view per person. */
  const todayViewers = useMemo(() => {
    const union = new Map<string, ViewerRow>();
    for (const item of allStories[owner] ?? []) {
      for (const row of viewersMap[item.id] ?? []) {
        const previous = union.get(row.username);
        if (!previous || new Date(row.viewedAtTimestamp) > new Date(previous.viewedAtTimestamp)) {
          union.set(row.username, { ...row, liked: row.liked || Boolean(previous?.liked) });
        }
      }
    }
    return Array.from(union.values());
  }, [allStories, owner, viewersMap]);

  const source = section === 'today' && tab === 'viewers' ? todayViewers : baseViewers;
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const rows = (tab === 'likes' ? likes : source).map((row) => ({
      ...row, isFollowing: (followingMap[me] ?? []).includes(row.username),
    }));
    const visibleRows = rows.filter(
      (row) =>
        !hidden.includes(row.username) &&
        (!needle ||
          row.username.toLowerCase().includes(needle) ||
          row.name.toLowerCase().includes(needle))
    );
    const sorted = [...visibleRows];
    if (sort === 'recent') {
      sorted.sort(
        (a, b) => new Date(b.viewedAtTimestamp).getTime() - new Date(a.viewedAtTimestamp).getTime()
      );
    } else if (sort === 'followers') {
      sorted.sort((a, b) => Number(b.isFollower) - Number(a.isFollower) || viewerRank(a) - viewerRank(b));
    } else {
      sorted.sort(
        (a, b) =>
          viewerRank(a) - viewerRank(b) ||
          new Date(b.viewedAtTimestamp).getTime() - new Date(a.viewedAtTimestamp).getTime()
      );
    }
    return sorted;
  }, [hidden, likes, query, sort, source, tab, followingMap, me]);

  const openProfile = (username: string) => {
    onClose();
    setTimeout(() => go(`/profile/${username}`), 160);
  };

  const switchTab = (next: ViewerTab) => {
    haptic();
    setTab(next);
    setQuery('');
    setSortOpen(false);
    // Deep-link sync: the URL follows the tab, so Back closes the whole sheet
    // and a copied link opens the same list. Only route screens pass this.
    if (!syncLinks || !id) return;
    if (next === 'likes') router.replace(buildStoryLikesLink(id) as never);
    else if (next === 'replies') router.replace(buildStoryRepliesLink(id) as never);
    else router.replace(buildStoryViewersLink(id) as never);
  };

  const follow = async (row: ViewerRow) => {
    if (!guardRestrictedAction('follow')) return;
    haptic(Haptics.ImpactFeedbackStyle.Medium);
    const result = row.isFollowing ? await unfollowRemote(row.username) : await followRemote(row.username);
    if (!result.ok) { setToast('Could not update following. Try again.'); return; }
    if ('requested' in result && result.requested) { setToast('Follow request sent'); return; }
    useProfileStore.setState((state) => {
      const current = state.following[state.me] ?? [];
      const next = row.isFollowing ? current.filter((name) => name !== row.username) :
        current.includes(row.username) ? current : [...current, row.username];
      return { following: { ...state.following, [state.me]: next } };
    });
    setToast(row.isFollowing ? `Unfollowed @${row.username}` : `Following @${row.username}`);
  };

  const hide = async (row: ViewerRow) => {
    const hidden = await hideFrom(row.username);
    setActionUser(null);
    setToast(hidden ? `@${row.username} can no longer see your story` : 'Could not update story privacy. Try again.');
  };

  const remove = (row: ViewerRow) => {
    removeFollower(row.username);
    setActionUser(null);
    setToast(`Removed @${row.username} from followers`);
  };

  const shareStory = () => {
    onClose();
    setTimeout(() => go(`/story/${owner}`), 120);
  };

  const renderViewer = ({ item }: { item: ViewerRow }) => (
    <Pressable
      onPress={() => openProfile(item.username)}
      onLongPress={() => {
        haptic(Haptics.ImpactFeedbackStyle.Medium);
        setActionUser(item);
      }}
      delayLongPress={280}
      style={[styles.row, highlight === item.username && styles.rowNew]}
      accessibilityRole="button"
      accessibilityLabel={`${item.username}, ${item.viewedAt}`}
    >
      <Avatar source={item.avatarUrl || users[item.username]?.avatar} name={item.username} size={40} />
      <View style={styles.rowText}>
        <View style={styles.nameLine}>
          <Text style={styles.username} numberOfLines={1}>
            {item.username}
          </Text>
          <VerifiedBadge
            username={item.username}
            isVerified={Boolean(item.isVerified)}
            showUsername={false}
            size={13}
          />
          {item.isCloseFriend ? (
            <Ionicons name="star" size={12} color={C.green} style={{ marginLeft: 4 }} />
          ) : null}
          {tab === 'viewers' && item.liked ? (
            <Ionicons name="heart" size={12} color={C.heart} style={{ marginLeft: 4 }} />
          ) : null}
        </View>
        <Text style={styles.meta} numberOfLines={1}>
          {item.viewedAt} • {item.isFollower ? 'Follows you' : 'Not following'}
        </Text>
      </View>

      {item.username === me ? null : tab === 'replies' ? null : (
        <Pressable
          onPress={(event) => {
            event.stopPropagation();
            if (item.isFollowing) setFollowUser(item);
            else follow(item);
          }}
          style={[styles.follow, item.isFollowing ? styles.following : null]}
          accessibilityRole="button"
          accessibilityLabel={`${item.isFollowing ? 'Following' : 'Follow'} ${item.username}`}
        >
          <Text style={[styles.followText, item.isFollowing && styles.followingText]}>
            {item.isFollowing ? 'Following' : 'Follow'}
          </Text>
        </Pressable>
      )}
    </Pressable>
  );

  const renderReply = ({ item }: { item: StoryReplyRow }) => {
    const row = baseViewers.find((viewer) => viewer.username === item.username);
    return (
      <Pressable
        onPress={() => go(`/profile/${item.username}`)}
        style={styles.row}
        accessibilityRole="button"
        accessibilityLabel={`Reply from ${item.username}: ${item.text}`}
      >
        <Avatar source={users[item.username]?.avatar} name={item.username} size={40} />
        <View style={styles.rowText}>
          <View style={styles.nameLine}>
            <Text style={styles.username}>{item.username}</Text>
            <VerifiedBadge
              username={item.username}
              isVerified={Boolean(row?.isVerified)}
              showUsername={false}
              size={13}
            />
          </View>
          <Text style={styles.replyText}>{item.text}</Text>
          <Text style={styles.meta}>{timeAgoLabel(item.at)}</Text>
        </View>
        <Pressable
          onPress={() => likeReply(id, item.id)}
          hitSlop={8}
          accessibilityLabel={item.liked ? 'Unlike reply' : 'Like reply'}
        >
          <Ionicons name={item.liked ? 'heart' : 'heart-outline'} size={18} color={item.liked ? C.heart : C.secondary} />
        </Pressable>
        <Pressable
          onPress={() => go(`/direct/${item.username}`)}
          hitSlop={8}
          accessibilityLabel={`Reply to ${item.username} in Direct`}
        >
          <Ionicons name="arrow-undo-outline" size={18} color={C.secondary} />
        </Pressable>
      </Pressable>
    );
  };

  const total = tab === 'likes' ? likes.length : tab === 'replies' ? replies.length : source.length;
  const visibleCount = tab === 'likes' ? likes.length : tab === 'replies' ? replies.length : baseViewers.length;

  if (!story) {
    return null;
  }

  // Deep link opened by someone who does not own the story: 403.
  if (visible && !isOwner) {
    return (
      <Modal visible transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.lockedRoot}>
          <View style={styles.lockedCard}>
            <Ionicons name="lock-closed" size={30} color={C.secondary} />
            <Text style={styles.lockedTitle}>Only owner can see viewers</Text>
            <Text style={styles.lockedText}>Viewers, likes and replies are private to the story owner.</Text>
            <Pressable onPress={onClose} style={styles.lockedButton} accessibilityRole="button">
              <Text style={styles.lockedButtonText}>Back to story</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close viewers sheet" />
        <Animated.View
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 10), transform: [{ translateY: sheetY }] }]}
        >
          <View style={styles.dragArea} {...pan.panHandlers}>
            <View style={styles.handle} />
            <View style={styles.header}>
              <Ionicons name={tab === 'likes' ? 'heart' : 'eye'} size={18} color={tab === 'likes' ? C.heart : C.secondary} />
              <Text style={styles.title}>
                {tab === 'likes' ? 'Likes' : tab === 'replies' ? 'Replies' : 'Viewers'}{' '}
                <Animated.Text style={[styles.titleCount, { transform: [{ scale: countScale }] }]}>
                  {total}
                </Animated.Text>
              </Text>
              <View style={{ flex: 1 }} />
              <Pressable
                onPress={() => setSearchOpen((open) => !open)}
                hitSlop={10}
                accessibilityLabel={searchOpen ? 'Close search' : 'Search viewers'}
              >
                <Ionicons name={searchOpen ? 'close' : 'search'} size={20} color={C.text} />
              </Pressable>
              <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close" style={{ marginLeft: 14 }}>
                <Ionicons name="close" size={22} color={C.text} />
              </Pressable>
            </View>
          </View>

          {searchOpen ? (
            <View style={styles.searchBar}>
              <Ionicons name="search" size={15} color={C.secondary} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search viewers"
                placeholderTextColor={C.secondary}
                style={styles.searchInput}
                autoCapitalize="none"
                autoFocus
                accessibilityLabel="Search viewers by name or username"
              />
            </View>
          ) : null}

          <View style={styles.tabs}>
            {(
              [
                ['viewers', 'Viewers', baseViewers.length],
                ['likes', 'Likes', likes.length],
                ['replies', 'Replies', replies.length],
              ] as [ViewerTab, string, number][]
            ).map(([key, label, count]) => (
              <Pressable key={key} onPress={() => switchTab(key)} style={styles.tab} accessibilityRole="tab">
                <Text style={[styles.tabText, tab === key && styles.tabActive]}>
                  {label} {count}
                </Text>
                {tab === key ? <View style={styles.tabUnderline} /> : null}
              </Pressable>
            ))}
          </View>

          {tab !== 'replies' ? (
            <View style={styles.toolbar}>
              {tab === 'viewers' ? (
                <View style={styles.sections}>
                  {(['story', 'today'] as const).map((value) => (
                    <Pressable
                      key={value}
                      onPress={() => setSection(value)}
                      style={[styles.sectionChip, section === value && styles.sectionChipOn]}
                      accessibilityRole="button"
                      accessibilityLabel={value === 'story' ? 'This story' : 'All stories today'}
                    >
                      <Text style={[styles.sectionText, section === value && styles.sectionTextOn]}>
                        {value === 'story' ? 'This Story' : 'All Stories Today'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <View />
              )}
              <Pressable
                onPress={() => setSortOpen((open) => !open)}
                style={styles.sort}
                accessibilityLabel={`Sort: ${SORTS.find((item) => item.key === sort)?.label}`}
              >
                <Text style={styles.sortText}>{SORTS.find((item) => item.key === sort)?.label}</Text>
                <Ionicons name="chevron-down" size={12} color={C.text} />
              </Pressable>
            </View>
          ) : null}

          {sortOpen ? (
            <View style={styles.sortMenu}>
              {SORTS.map((item) => (
                <Pressable
                  key={item.key}
                  onPress={() => {
                    setSort(item.key);
                    setSortOpen(false);
                  }}
                  style={styles.sortRow}
                >
                  <Text style={[styles.sortRowText, sort === item.key && styles.sortRowOn]}>{item.label}</Text>
                  {sort === item.key ? <Ionicons name="checkmark" size={15} color={C.text} /> : null}
                </Pressable>
              ))}
            </View>
          ) : null}

          {tab === 'replies' ? (
            <FlatList
              data={replies}
              keyExtractor={(item) => item.id}
              renderItem={renderReply}
              contentContainerStyle={styles.list}
              ListEmptyComponent={
                <View style={styles.empty}>
                  <Ionicons name="chatbubble-outline" size={34} color={C.secondary} />
                  <Text style={styles.emptyTitle}>No replies yet</Text>
                  <Text style={styles.emptyText}>Replies to your story show up here.</Text>
                </View>
              }
            />
          ) : (
            <FlatList
              data={filtered}
              keyExtractor={(item) => item.id}
              renderItem={renderViewer}
              contentContainerStyle={styles.list}
              ListEmptyComponent={
                <View style={styles.empty}>
                  <Ionicons name={tab === 'likes' ? 'heart-outline' : 'eye-outline'} size={34} color={C.secondary} />
                  <Text style={styles.emptyTitle}>
                    {query ? 'No match' : tab === 'likes' ? 'No likes yet' : viewerError ? 'Could not load viewers' : 'No viewers yet'}
                  </Text>
                  <Text style={styles.emptyText}>
                    {query
                      ? 'Try another name.'
                      : tab === 'likes'
                        ? 'Likes show here when people tap the heart.'
                        : viewerError ? 'Check your connection and reopen this list.' : 'Share your story to get more views'}
                  </Text>
                  {!query && tab === 'viewers' && !viewerError ? (
                    <Pressable onPress={shareStory} style={styles.emptyButton} accessibilityRole="button">
                      <Text style={styles.emptyButtonText}>Share Story</Text>
                    </Pressable>
                  ) : null}
                </View>
              }
            />
          )}

          <View style={styles.footer}>
            <Pressable
              onPress={() => {
                onClose();
                setTimeout(() => go(buildStoryInsightsLink(id)), 120);
              }}
              style={styles.footerLink}
              accessibilityRole="button"
              accessibilityLabel="See insights"
            >
              <Text style={styles.footerText}>See Insights</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                onClose();
                setTimeout(() => go(buildStorySettingsLink()), 120);
              }}
              style={styles.footerLink}
              accessibilityRole="button"
              accessibilityLabel="Hide story from someone"
            >
              <Text style={styles.footerText}>Hide Story From...</Text>
            </Pressable>
          </View>

          {toast ? (
            <Animated.View style={[styles.toast, { opacity: toastOpacity }]} pointerEvents="none">
              <Text style={styles.toastText}>{toast}</Text>
            </Animated.View>
          ) : null}

          <Text style={styles.privacy}>
            {visibleCount} {tab === 'likes' ? 'likes' : tab === 'replies' ? 'replies' : 'viewers'} • Only you can see this
          </Text>
        </Animated.View>
      </View>

      {/* Following button sheet: Unfollow / Mute / View Profile. */}
      <ActionSheet
        visible={Boolean(followUser)}
        onClose={() => setFollowUser(null)}
        rows={[
          {
            label: `Unfollow @${followUser?.username ?? ''}`,
            destructive: true,
            onPress: () => {
              if (followUser) {
                void follow(followUser);
              }
              setFollowUser(null);
            },
          },
          {
            label: 'Mute',
            onPress: () => {
              if (followUser) setToast(`Muted @${followUser.username}`);
              setFollowUser(null);
            },
          },
          {
            label: 'View Profile',
            onPress: () => {
              if (followUser) openProfile(followUser.username);
              setFollowUser(null);
            },
          },
        ]}
      />

      {/* Long press: the five quick actions for one viewer. */}
      <ActionSheet
        visible={Boolean(actionUser)}
        onClose={() => setActionUser(null)}
        title={actionUser ? `@${actionUser.username}` : undefined}
        rows={[
          {
            label: 'View Profile',
            onPress: () => {
              if (actionUser) openProfile(actionUser.username);
              setActionUser(null);
            },
          },
          {
            label: 'Send Message',
            onPress: () => {
              const username = actionUser?.username;
              setActionUser(null);
              if (username) go(`/direct/${username}`);
            },
          },
          {
            label: 'Hide Story From This User',
            destructive: true,
            onPress: () => actionUser && hide(actionUser),
          },
          {
            label: 'Remove Follower',
            destructive: true,
            onPress: () => actionUser && remove(actionUser),
          },
          {
            label: 'Block',
            destructive: true,
            onPress: () => {
              setActionUser(null);
              go('/settings/blocked');
            },
          },
        ]}
      />
    </Modal>
  );
}

function ActionSheet({
  visible,
  onClose,
  rows,
  title,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  rows: { label: string; onPress: () => void; destructive?: boolean }[];
}) {
  const insets = useSafeAreaInsets();
  const { C, styles } = useViewerStyles();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.actionRoot}>
        <Pressable style={styles.actionBackdrop} onPress={onClose} accessibilityLabel="Close actions" />
        <View style={[styles.actionCard, { paddingBottom: insets.bottom + 8 }]}>
          <View style={styles.handleDark} />
          {title ? <Text style={styles.actionTitle}>{title}</Text> : null}
          {rows.map((row) => (
            <Pressable
              key={row.label}
              onPress={() => {
                haptic(Haptics.ImpactFeedbackStyle.Light);
                row.onPress();
              }}
              style={styles.actionRow}
              accessibilityRole="button"
            >
              <Text style={[styles.actionText, row.destructive && { color: C.heart }]}>{row.label}</Text>
            </Pressable>
          ))}
          <Pressable onPress={onClose} style={[styles.actionRow, styles.actionCancel]} accessibilityRole="button">
            <Text style={styles.actionText}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/** The full-page fallback when a link opens the sheet without the story alive. */
export function StoryViewersLocked({ onClose }: { onClose: () => void }) {
  const { C, styles } = useViewerStyles();
  return (
    <View style={styles.lockedRoot}>
      <View style={styles.lockedCard}>
        <Ionicons name="lock-closed" size={30} color={C.secondary} />
        <Text style={styles.lockedTitle}>Only owner can see viewers</Text>
        <Text style={styles.lockedText}>This link is private. Ask the owner to share their insights instead.</Text>
        <Pressable onPress={onClose} style={styles.lockedButton} accessibilityRole="button">
          <Text style={styles.lockedButtonText}>Back</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Route screens keep the story behind the sheet as a dark still. */
export function StorySheetBackdrop({ onClose }: { onClose: () => void }) {
  const { styles } = useViewerStyles();
  return <Pressable style={styles.routeBackdrop} onPress={onClose} accessibilityLabel="Close sheet" />;
}

const createStyles = (C: { background: string; surface: string; text: string; secondary: string; blue: string; onAccent: string; followingBg: string; heart: string; border: string; green: string }) => StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.35)' },
  routeBackdrop: { flex: 1, backgroundColor: C.background },
  sheet: {
    height: '70%',
    backgroundColor: C.background,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    overflow: 'hidden',
  },
  dragArea: { paddingBottom: 2 },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: C.border,
    marginTop: 8,
  },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 10, paddingBottom: 8, gap: 6 },
  title: { fontFamily: fonts2026.sansBold, fontSize: 24, color: C.text },
  titleCount: { fontFamily: fonts2026.sansBold, fontSize: 20, color: C.text },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: C.surface,
    marginHorizontal: 12,
    marginBottom: 6,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 36,
  },
  searchInput: { flex: 1, color: C.text, fontSize: 14, paddingVertical: 0 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  tab: { flex: 1, alignItems: 'center', paddingTop: 8, paddingBottom: 9 },
  tabText: { fontSize: 14, fontWeight: '500', color: C.secondary },
  tabActive: { color: C.text, fontWeight: '700' },
  tabUnderline: { position: 'absolute', bottom: 0, height: 2, width: '60%', backgroundColor: C.text, borderRadius: 1 },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  sections: { flexDirection: 'row', gap: 6 },
  sectionChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, backgroundColor: C.surface },
  sectionChipOn: { backgroundColor: C.text },
  sectionText: { fontSize: 11, fontWeight: '600', color: C.secondary },
  sectionTextOn: { color: C.background },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4 },
  sortText: { fontSize: 12, fontWeight: '600', color: C.text },
  sortMenu: {
    position: 'absolute',
    right: 12,
    top: 158,
    backgroundColor: C.background,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    paddingVertical: 4,
    zIndex: 20,
    elevation: 8,
    minWidth: 168,
  },
  sortRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10 },
  sortRowText: { fontSize: 13, color: C.text },
  sortRowOn: { fontWeight: '700' },
  list: { paddingBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 9 },
  rowNew: { backgroundColor: C.surface },
  rowText: { flex: 1, minWidth: 0 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0 },
  username: { fontFamily: fonts2026.sansBold, fontSize: 18, color: C.text, flexShrink: 1, minWidth: 0 },
  meta: { fontFamily: fonts2026.body, fontSize: 15, color: C.secondary, marginTop: 2 },
  replyText: { fontSize: 13, color: C.text, marginTop: 3 },
  follow: { backgroundColor: C.blue, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 6, minWidth: 78, alignItems: 'center' },
  following: { backgroundColor: C.followingBg },
  followText: { color: C.onAccent, fontFamily: fonts2026.sansBold, fontSize: 16 },
  followingText: { color: C.text },
  empty: { alignItems: 'center', paddingTop: 44, gap: 6, paddingHorizontal: 30 },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: C.text },
  emptyText: { fontSize: 13, color: C.secondary, textAlign: 'center' },
  emptyButton: { marginTop: 10, backgroundColor: C.blue, borderRadius: 9, paddingHorizontal: 18, paddingVertical: 9 },
  emptyButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  footer: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.border,
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 18,
  },
  footerLink: { flex: 1 },
  footerText: { fontSize: 13, fontWeight: '600', color: C.blue },
  privacy: { fontSize: 10, color: C.secondary, textAlign: 'center', paddingBottom: 4 },
  toast: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 74,
    backgroundColor: 'rgba(0,0,0,0.86)',
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  toastText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  lockedRoot: { flex: 1, backgroundColor: C.background, alignItems: 'center', justifyContent: 'center', padding: 30 },
  lockedCard: { backgroundColor: C.surface, borderRadius: 16, padding: 24, alignItems: 'center', gap: 8, width: '100%' },
  lockedTitle: { fontSize: 16, fontWeight: '700', color: C.text, textAlign: 'center' },
  lockedText: { fontSize: 13, color: C.secondary, textAlign: 'center' },
  lockedButton: { marginTop: 8, backgroundColor: C.blue, borderRadius: 9, paddingHorizontal: 18, paddingVertical: 9 },
  lockedButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  actionRoot: { flex: 1, justifyContent: 'flex-end' },
  actionBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.4)' },
  actionCard: { backgroundColor: C.background, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 6 },
  handleDark: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.border, marginBottom: 6 },
  actionTitle: { fontSize: 13, fontWeight: '700', color: C.secondary, textAlign: 'center', paddingVertical: 8 },
  actionRow: { paddingVertical: 14, alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  actionCancel: { marginTop: 4 },
  actionText: { fontSize: 14, color: C.text, fontWeight: '600' },
});
