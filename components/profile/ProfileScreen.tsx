/**
 * The profile screen, shared by both routes that show a profile:
 *
 *   app/(tabs)/profile.tsx            -> /profile          (current user)
 *   app/profile/[username]/index.tsx  -> /profile/:username (deep link target)
 *
 * Deep links that land here:
 *   instaclone://profile/alex_travels
 *   instaclone://profile/alex_travels?tab=reels
 *   https://instaclone.app/profile/alex_travels
 *
 * The header (`components/ProfileHeader`), tabs (`components/ProfileTabs`) and
 * grid (`components/ProfileGrid`) are separate components. This screen owns the
 * sheets and the navigation, so every tap lands on a route.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import type { Highlight, ProfileUser } from '@/lib/profileData';
import { useProfileStore } from '@/store/profileStore';
import { useLiveStore } from '@/store/liveStore';
import { formatScheduleTime } from '@/lib/mockLive';
import {
  generateHighlightLink,
  generateLinkInBioLink,
  generateProfileLink,
} from '@/utils/deepLink';
import { go, goReplace } from '@/utils/navigation';
import { ProfileHeader } from '@/components/ProfileHeader';
import { ProfileTabs, type ProfileTabKey } from '@/components/ProfileTabs';
import { ProfileGrid, type GridItem } from '@/components/ProfileGrid';
import { ListRow, Notice, PrimaryButton, Sheet, useNotice } from '@/components/profile/ui';

export function ProfileScreen() {
  const params = useLocalSearchParams<{ username?: string; user?: string; tab?: string }>();
  const router = useRouter();
  const theme = useTheme();
  const scrollRef = useRef<ScrollView>(null);

  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const posts = useProfileStore((state) => state.posts);
  const reels = useProfileStore((state) => state.reels);
  const highlights = useProfileStore((state) => state.highlights);
  const toggleFollow = useProfileStore((state) => state.toggleFollow);
  // Upcoming Live: the soonest reminder kept by the live store.
  const nextLive = useLiveStore((state) =>
    state.scheduled
      .filter((item) => new Date(item.startsAt).getTime() > Date.now())
      .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())[0]
  );
  const updateAvatar = useProfileStore((state) => state.updateAvatar);
  const deleteHighlight = useProfileStore((state) => state.deleteHighlight);

  const requested = params.username ?? params.user;
  const username = (typeof requested === 'string' && requested) || me;
  const account: ProfileUser | undefined = users[username];
  const isMe = username === me;
  const { notice, show } = useNotice();

  const initialTab: ProfileTabKey =
    params.tab === 'reels' ? 'reels' : params.tab === 'tagged' ? 'tagged' : 'posts';
  const [tab, setTab] = useState<ProfileTabKey>(initialTab);

  // Another profile can be opened while this screen is mounted (`router.push`).
  useFocusEffect(
    useCallback(() => {
      setTab(params.tab === 'reels' ? 'reels' : params.tab === 'tagged' ? 'tagged' : 'posts');
    }, [params.tab])
  );

  const myPosts = useMemo(
    () => (account ? posts.filter((post) => post.username === account.username) : []),
    [account, posts]
  );
  const myReels = useMemo(
    () => (account ? reels.filter((reel) => reel.username === account.username) : []),
    [account, reels]
  );
  const taggedPosts = useMemo(
    () => (account ? posts.filter((post) => post.tagged.includes(account.username)) : []),
    [account, posts]
  );

  const [accountSheet, setAccountSheet] = useState(false);
  const [createSheet, setCreateSheet] = useState(false);
  const [shareSheet, setShareSheet] = useState(false);
  const [highlightSheet, setHighlightSheet] = useState<Highlight | null>(null);
  const [switchSheet, setSwitchSheet] = useState(false);

  /** Avatar on your own profile opens the photo picker (PUT /users/me/avatar). */
  const pickAvatar = useCallback(async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      show('Photo access is needed to change your photo.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (result.canceled || !result.assets[0]) return;
    updateAvatar(result.assets[0].uri);
    show('Profile photo updated');
  }, [show, updateAvatar]);

  const openAvatar = () => {
    if (!account) return;
    if (isMe) {
      void pickAvatar();
      return;
    }
    // Another profile: the avatar opens its first highlight.
    const first = highlights.find((highlight) => highlight.ownerUsername === account.username);
    if (first) {
      go(`/profile/${account.username}/highlight/${first.id}`);
    } else {
      show('No highlights yet');
    }
  };

  /** Posts counter: back to the top of this screen, where the grid starts. */
  const openPosts = () => {
    setTab('posts');
    router.setParams({ tab: 'posts' });
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const changeTab = (next: ProfileTabKey) => {
    setTab(next);
    // Keeps the URL shareable: /profile/:username?tab=reels
    router.setParams({ tab: next });
  };

  const shareProfile = async () => {
    if (!account) return;
    const url = generateProfileLink(account.username);
    setShareSheet(false);
    try {
      await Share.share({ message: `${account.displayName} (@${account.username}) on Instaclone\n${url}`, url });
    } catch {
      show('Could not open the share sheet.');
    }
  };

  const copyProfileLink = async () => {
    if (!account) return;
    await Clipboard.setStringAsync(generateProfileLink(account.username));
    setShareSheet(false);
    show('Link copied');
  };

  const shareHighlight = async (highlight: Highlight) => {
    if (!account) return;
    setHighlightSheet(null);
    await Share.share({
      message: `See “${highlight.title}” by @${account.username}\n${generateHighlightLink(account.username, highlight.id)}`,
    });
  };

  const confirmLogOut = () => {
    setAccountSheet(false);
    Alert.alert('Log out?', 'You will need to log in again to use this account.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log Out', style: 'destructive', onPress: () => goReplace('/login') },
    ]);
  };

  if (!account) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <View style={styles.missing}>
          <Ionicons name="person-circle-outline" size={64} color={theme.textMuted} />
          <Text style={[styles.missingTitle, { color: theme.text }]}>Profile not found</Text>
          <Text style={[styles.missingText, { color: theme.textMuted }]}>@{username} does not exist.</Text>
          <PrimaryButton label="Back" onPress={() => go('/profile')} />
        </View>
      </SafeAreaView>
    );
  }

  const gridItems: GridItem[] =
    tab === 'reels'
      ? myReels.map((reel) => ({
          key: `reel-${reel.id}`,
          id: reel.id,
          type: 'reel' as const,
          image: reel.image,
          views: reel.views,
        }))
      : (tab === 'tagged' ? taggedPosts : myPosts).map((post) => ({
          key: `post-${post.id}`,
          id: post.id,
          type: 'post' as const,
          image: post.image,
        }));

  const gridEmptyText =
    tab === 'reels' ? 'No reels yet.' : tab === 'tagged' ? 'No tagged posts yet.' : 'No posts yet.';

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView
        ref={scrollRef}
        // The tabs stay sticky; the Upcoming Live card adds one child before
        // them only on your own profile.
        stickyHeaderIndices={[isMe && nextLive ? 2 : 1]}
        contentContainerStyle={{ paddingBottom: 48 }}
        showsVerticalScrollIndicator={false}>
        {/* Child 0: header */}
        <ProfileHeader
          username={account.username}
          onAccountMenu={() => setAccountSheet(true)}
          onCreate={() => setCreateSheet(true)}
          onSettings={() => go('/settings')}
          onAvatarPress={openAvatar}
          onPostsPress={openPosts}
          onFollowersPress={() => go(`/profile/${account.username}/followers`)}
          onFollowingPress={() => go(`/profile/${account.username}/following`)}
          onEditProfile={() => go(`/profile/${account.username}/edit`)}
          onShareProfile={() => setShareSheet(true)}
          onFollowPress={() => toggleFollow(account.username)}
          onMessagePress={() => go(`/direct/${account.username}`)}
          onLinksPress={() => go(`/profile/${account.username}/links`)}
          onHighlightPress={(highlightId) => go(`/profile/${account.username}/highlight/${highlightId}`)}
          onHighlightLongPress={(highlight) => setHighlightSheet(highlight)}
          onNewHighlight={() => go(`/profile/${account.username}/highlight/create`)}
        />

        {/* Upcoming Live: only on your own profile, and only when a reminder
            exists. A tap goes to Go live with the title already filled. */}
        {isMe && nextLive ? (
          <Pressable
            onPress={() => go('/live/schedule')}
            accessibilityRole="button"
            accessibilityLabel="Upcoming live"
            style={[styles.upcomingCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.upcomingIcon}>
              <Ionicons name="videocam" size={18} color="#FFFFFF" />
            </View>
            <View style={styles.upcomingBody}>
              <Text style={[styles.upcomingTitle, { color: theme.text }]} numberOfLines={1}>
                Upcoming Live · {nextLive.title}
              </Text>
              <Text style={[styles.upcomingMeta, { color: theme.textMuted }]} numberOfLines={1}>
                {formatScheduleTime(nextLive.startsAt)}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
          </Pressable>
        ) : null}

        {/* Child 1: sticky tabs */}
        <ProfileTabs active={tab} onChange={changeTab} />

        {/* Child 2: grid */}
        <ProfileGrid
          items={gridItems}
          emptyText={gridEmptyText}
          onPressPost={(postId) => go(`/post/${postId}`)}
          onPressReel={(reelId) => go(`/reel/${reelId}`)}
        />
      </ScrollView>

      {/* Account menu: switch, add, log out */}
      <Sheet visible={accountSheet} onClose={() => setAccountSheet(false)} title={account.username}>
        <ListRow
          title="Switch account"
          subtitle="Open another profile"
          icon="swap-horizontal-outline"
          onPress={() => {
            setAccountSheet(false);
            setSwitchSheet(true);
          }}
        />
        <ListRow
          title="Add account"
          icon="person-add-outline"
          onPress={() => {
            setAccountSheet(false);
            go('/login');
          }}
        />
        <ListRow title="Log out" destructive icon="log-out-outline" onPress={confirmLogOut} />
      </Sheet>

      <Sheet visible={switchSheet} onClose={() => setSwitchSheet(false)} title="Switch account">
        {Object.keys(users).map((handle) => (
          <ListRow
            key={handle}
            title={handle}
            subtitle={users[handle].displayName}
            onPress={() => {
              setSwitchSheet(false);
              go(`/profile/${handle}`);
            }}
            right={
              handle === me ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : undefined
            }
          />
        ))}
      </Sheet>

      {/* Create menu */}
      <Sheet visible={createSheet} onClose={() => setCreateSheet(false)} title="Create">
        <ListRow title="Post" icon="image-outline" onPress={() => { setCreateSheet(false); go('/create/post'); }} />
        <ListRow title="Reel" icon="videocam-outline" onPress={() => { setCreateSheet(false); go('/create/reel'); }} />
        <ListRow title="Story" icon="aperture-outline" onPress={() => { setCreateSheet(false); go('/create/story'); }} />
        <ListRow title="Live" icon="radio-outline" onPress={() => { setCreateSheet(false); go('/create/live'); }} />
      </Sheet>

      {/* Share profile */}
      <Sheet visible={shareSheet} onClose={() => setShareSheet(false)} title="Share profile">
        <View style={styles.sharePreview}>
          <Image source={{ uri: account.avatar }} style={styles.shareAvatar} />
          <View style={styles.sharePreviewText}>
            <Text style={[styles.shareName, { color: theme.text }]}>{account.displayName}</Text>
            <Text style={[styles.shareHandle, { color: theme.textMuted }]} numberOfLines={1}>
              {generateProfileLink(account.username).replace(/^https?:\/\//, '')}
            </Text>
          </View>
        </View>
        <PrimaryButton label="Share profile" onPress={() => void shareProfile()} />
        <View style={styles.sheetGap} />
        <PrimaryButton label="Copy link" variant="secondary" onPress={() => void copyProfileLink()} />
        <View style={styles.sheetGap} />
        <PrimaryButton
          label="Manage links"
          variant="ghost"
          onPress={() => {
            setShareSheet(false);
            go(`/profile/${account.username}/links`);
          }}
        />
      </Sheet>

      {/* Long press a highlight */}
      <Sheet
        visible={highlightSheet !== null}
        onClose={() => setHighlightSheet(null)}
        title={highlightSheet?.title}>
        {highlightSheet ? (
          <>
            <ListRow
              title="Edit highlight"
              icon="create-outline"
              onPress={() => {
                const target = highlightSheet.id;
                setHighlightSheet(null);
                go(`/profile/${account.username}/highlight/edit/${target}`);
              }}
            />
            <ListRow
              title="Delete highlight"
              destructive
              icon="trash-outline"
              onPress={() => {
                const target = highlightSheet.id;
                setHighlightSheet(null);
                Alert.alert('Delete highlight?', 'The stories inside it stay in your archive.', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: () => {
                      deleteHighlight(target);
                      show('Highlight deleted');
                    },
                  },
                ]);
              }}
            />
            <ListRow
              title="Share highlight"
              icon="share-outline"
              onPress={() => highlightSheet && void shareHighlight(highlightSheet)}
            />
            <ListRow
              title="Open link-in-bio page"
              icon="link-outline"
              onPress={() => {
                setHighlightSheet(null);
                go(`/profile/${account.username}/links`);
              }}
            />
            <PrimaryButton
              label="Copy link"
              variant="ghost"
              onPress={async () => {
                await Clipboard.setStringAsync(generateLinkInBioLink(account.username));
                setHighlightSheet(null);
                show('Link copied');
              }}
            />
          </>
        ) : null}
      </Sheet>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  upcomingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  upcomingIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#ED4956',
    alignItems: 'center',
    justifyContent: 'center',
  },
  upcomingBody: { flex: 1, minWidth: 0 },
  upcomingTitle: { fontSize: 14, fontWeight: '700' },
  upcomingMeta: { fontSize: 12, marginTop: 2 },
  sharePreview: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  shareAvatar: { width: 48, height: 48, borderRadius: 24 },
  sharePreviewText: { flex: 1 },
  shareName: { fontSize: 15, fontWeight: '700' },
  shareHandle: { fontSize: 12, marginTop: 2 },
  sheetGap: { height: 8 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 32 },
  missingTitle: { fontSize: 20, fontWeight: '700' },
  missingText: { fontSize: 14, marginBottom: 12 },
});
