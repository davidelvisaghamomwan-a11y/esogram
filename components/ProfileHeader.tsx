/**
 * Profile header: top bar, avatar, counters, name, bio, links, actions and the
 * highlights row.
 *
 * Every element that looks tappable is tappable and calls back into the profile
 * screen, which owns the sheets and the navigation:
 *
 *   username         -> account menu sheet
 *   plus             -> create sheet (post/reel/story/live)
 *   hamburger        -> /settings
 *   avatar           -> photo picker (own) or first highlight (other)
 *   posts            -> scroll to top of the grid
 *   followers        -> /profile/:username/followers
 *   following        -> /profile/:username/following
 *   bio link         -> the URL, or /profile/:username/links when there are many
 *   edit profile     -> /profile/:username/edit
 *   share profile    -> share sheet with the deep link
 *   follow           -> follow / unfollow the account
 *   highlights       -> viewer; long press -> edit/delete/share sheet
 *   mutual line      -> /profile/:username/mutual
 *   own close count  -> /settings/close-friends
 */
import { Ionicons } from '@expo/vector-icons';
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { formatMutualProof, mutualHandles } from '@/data/mockCloseFriends';
import { canSeeCloseFriendsContent, isCloseFriendOf } from '@/store/closeFriendsStore';
import { useSettingsStore } from '@/store/settingsStore';
import { go } from '@/utils/navigation';
import { useLayout } from '@/lib/layout';
import { useResponsive } from '@/hooks/useResponsive';
import type { Highlight, ProfileUser } from '@/lib/profileData';
import { followersOf, useProfileStore } from '@/store/profileStore';
import { useVerifiedStore } from '@/store/verifiedStore';
import { PrimaryButton } from '@/components/profile/ui';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';

function compactCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${Math.round(value / 1000)}K`;
  if (value >= 1_000) return `${(value / 1000).toFixed(1)}K`;
  return String(value);
}

export function ProfileHeader({
  username,
  onAccountMenu,
  onCreate,
  onSettings,
  onAvatarPress,
  onPostsPress,
  onFollowersPress,
  onFollowingPress,
  onEditProfile,
  onShareProfile,
  onFollowPress,
  onMessagePress,
  onLinksPress,
  onHighlightPress,
  onHighlightLongPress,
  onNewHighlight,
}: {
  username: string;
  onAccountMenu: () => void;
  onCreate: () => void;
  onSettings: () => void;
  onAvatarPress: () => void;
  onPostsPress: () => void;
  onFollowersPress: () => void;
  onFollowingPress: () => void;
  onEditProfile: () => void;
  onShareProfile: () => void;
  onFollowPress: () => void;
  onMessagePress: () => void;
  onLinksPress: () => void;
  onHighlightPress: (highlightId: string) => void;
  onHighlightLongPress: (highlight: Highlight) => void;
  onNewHighlight: () => void;
}) {
  const theme = useTheme();
  const { gutter } = useLayout();
  const { isSmall, isLarge, isTablet } = useResponsive();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const posts = useProfileStore((state) => state.posts);
  const following = useProfileStore((state) => state.following);
  const highlights = useProfileStore((state) => state.highlights);
  const closeFriendCount = useSettingsStore((state) => state.closeFriends.length);
  // The tick on your own profile follows the subscription, not the seed data.
  const subscribed = useVerifiedStore((state) => state.isVerified);

  const account: ProfileUser | undefined = users[username];
  if (!account) return null;

  const isMe = username === me;
  const postCount = posts.filter(
    (post) =>
      post.username === username &&
      (post.audience !== 'close_friends' || canSeeCloseFriendsContent(username, me))
  ).length;
  const followerCount = followersOf({ users, following }, username).length;
  const followingCount = (following[username] ?? []).length;
  const isFollowing = isMe ? false : (following[me] ?? []).includes(username);
  const visibleLinks = account.links.filter((link) => link.visible);
  const myHighlights = highlights.filter((highlight) => highlight.ownerUsername === username);
  const mutual = isMe ? [] : mutualHandles(me, username, following);
  // The line names the shared accounts themselves: "Followed by lina_bakes".
  const closeFriendViewer = !isMe && isCloseFriendOf(username, me);
  // Small 70, normal 85, large 90, tablet 100 (the centred column).
  const avatarSize = isTablet ? 100 : isLarge ? 90 : isSmall ? 70 : 85;
  const showVerified = isMe ? subscribed : account.isVerified;

  return (
    <View style={{ paddingHorizontal: gutter }}>
      {/* Top bar: account menu, create, settings */}
      <View style={styles.topBar}>
        <Pressable
          onPress={onAccountMenu}
          style={styles.usernameButton}
          accessibilityRole="button"
          accessibilityLabel={`${account.username} account menu`}>
          <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
            {account.username}
          </Text>
          {showVerified ? (
            <VerifiedBadge
              username={account.username}
              isVerified={showVerified}
              showUsername={false}
              size={14}
            />
          ) : null}
          {/* A private account shows the lock from Settings → Privacy. */}
          {account.isPrivate ? (
            <Ionicons
              name="lock-closed"
              size={12}
              color={theme.text}
              style={styles.privateLock}
              accessibilityLabel="Private account"
            />
          ) : null}
          <Ionicons name="chevron-down" size={16} color={theme.text} />
        </Pressable>

        <View style={styles.topActions}>
          {isMe ? (
            <Pressable
              onPress={onCreate}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Create">
              <Ionicons name="add-circle-outline" size={26} color={theme.text} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={onSettings}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Settings">
            <Ionicons name="menu" size={28} color={theme.text} />
          </Pressable>
        </View>
      </View>

      {/* Avatar and counters */}
      <View style={styles.identityRow}>
        <Pressable onPress={onAvatarPress} accessibilityRole="button" accessibilityLabel="Profile photo">
          <Image
            source={{ uri: account.avatar }}
            style={{
              width: avatarSize,
              height: avatarSize,
              borderRadius: avatarSize / 2,
              backgroundColor: theme.skeleton,
            }}
          />
          {isMe ? (
            <View style={[styles.addBadge, { backgroundColor: theme.accent, borderColor: theme.background }]}>
              <Ionicons name="add" size={14} color={theme.onAccent} />
            </View>
          ) : null}
        </Pressable>

        <View style={styles.statsRow}>
          <Pressable
            onPress={onPostsPress}
            style={styles.stat}
            accessibilityRole="button"
            accessibilityLabel={`${postCount} posts`}>
            <Text style={[styles.statValue, { color: theme.text }]}>{compactCount(postCount)}</Text>
            <Text style={[styles.statLabel, { color: theme.text }]}>Posts</Text>
          </Pressable>
          <Pressable
            onPress={onFollowersPress}
            style={styles.stat}
            accessibilityRole="button"
            accessibilityLabel={`${followerCount} followers`}>
            <Text style={[styles.statValue, { color: theme.text }]}>{compactCount(followerCount)}</Text>
            <Text style={[styles.statLabel, { color: theme.text }]}>Followers</Text>
          </Pressable>
          <Pressable
            onPress={onFollowingPress}
            style={styles.stat}
            accessibilityRole="button"
            accessibilityLabel={`${followingCount} following`}>
            <Text style={[styles.statValue, { color: theme.text }]}>{compactCount(followingCount)}</Text>
            <Text style={[styles.statLabel, { color: theme.text }]}>Following</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.nameRow}>
        <Text style={[styles.displayName, { color: theme.text }]}>{account.displayName}</Text>
      </View>
      {closeFriendViewer ? (
        <View
          style={[styles.closeFriendBadge, { backgroundColor: theme.closeFriendBg }]}
          accessibilityLabel="You are a Close Friend of this account">
          <Ionicons name="star" size={11} color={theme.closeFriend} />
          <Text style={[styles.closeFriendText, { color: theme.closeFriend }]}>Close Friend</Text>
        </View>
      ) : null}
      {showVerified && account.verifiedLabel ? (
        <Text style={[styles.verifiedLabel, { color: theme.accent }]}>
          {account.verifiedLabel}
        </Text>
      ) : null}
      {account.pronouns ? (
        <Text style={[styles.pronouns, { color: theme.textMuted }]}>{account.pronouns}</Text>
      ) : null}
      <Text style={[styles.bio, { color: theme.text }]}>{account.bio}</Text>

      {/* Social proof: both accounts follow these people. */}
      {!isMe && mutual.length ? (
        <Pressable
          onPress={() => go(`/profile/${username}/mutual`)}
          style={styles.mutualLink}
          accessibilityRole="button"
          accessibilityLabel={`${mutual.length} mutual followers. Open the list.`}>
          <Ionicons name="people-outline" size={14} color={theme.textMuted} />
          <Text style={[styles.mutualText, { color: theme.textMuted }]} numberOfLines={2}>
            {formatMutualProof(mutual, mutual.length)}
          </Text>
          <Ionicons name="chevron-forward" size={13} color={theme.textMuted} />
        </Pressable>
      ) : null}

      {/* Owner shortcut to the private list. */}
      {isMe ? (
        <Pressable
          onPress={() => go('/settings/close-friends')}
          style={styles.mutualLink}
          accessibilityRole="button"
          accessibilityLabel={`${closeFriendCount} close friends. Open the list.`}>
          <Ionicons name="star" size={13} color={theme.closeFriend} />
          <Text style={[styles.mutualText, { color: theme.textMuted }]}>
            {closeFriendCount} {closeFriendCount === 1 ? 'Close Friend' : 'Close Friends'}
          </Text>
          <Ionicons name="chevron-forward" size={13} color={theme.textMuted} />
        </Pressable>
      ) : null}

      {/* One visible link opens the URL. Two or more open the link page. */}
      {visibleLinks.length === 1 ? (
        <Pressable
          onPress={() => void Linking.openURL(visibleLinks[0].url)}
          accessibilityRole="link"
          style={styles.bioLink}>
          <Ionicons name="link-outline" size={14} color={theme.accent} />
          <Text style={[styles.bioLinkText, { color: theme.accent }]} numberOfLines={1}>
            {visibleLinks[0].url.replace(/^https?:\/\//, '')}
          </Text>
        </Pressable>
      ) : visibleLinks.length > 1 ? (
        <Pressable onPress={onLinksPress} accessibilityRole="button" style={styles.bioLink}>
          <Ionicons name="link-outline" size={14} color={theme.accent} />
          <Text style={[styles.bioLinkText, { color: theme.accent }]}>
            {visibleLinks.length} links
          </Text>
        </Pressable>
      ) : null}

      {/* Edit / share (own) or follow / message (other) */}
      <View style={styles.actionsRow}>
        {isMe ? (
          <>
            <View style={styles.actionGrow}>
              <PrimaryButton label="Edit profile" variant="secondary" onPress={onEditProfile} />
            </View>
            <View style={styles.actionGrow}>
              <PrimaryButton label="Share profile" variant="secondary" onPress={onShareProfile} />
            </View>
          </>
        ) : (
          <>
            <View style={styles.actionGrow}>
              <PrimaryButton
                label={isFollowing ? 'Following' : 'Follow'}
                variant={isFollowing ? 'secondary' : 'primary'}
                onPress={onFollowPress}
              />
            </View>
            <View style={styles.actionGrow}>
              <PrimaryButton label="Message" variant="secondary" onPress={onMessagePress} />
            </View>
          </>
        )}
        <Pressable
          onPress={onShareProfile}
          style={[styles.shareButton, { borderColor: theme.border, backgroundColor: theme.surface }]}
          accessibilityRole="button"
          accessibilityLabel="Share profile">
          <Ionicons name="person-add-outline" size={18} color={theme.text} />
        </Pressable>
      </View>

      {/* Highlights */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.highlightsRow}>
        {isMe ? (
          <Pressable
            onPress={onNewHighlight}
            style={styles.highlightItem}
            accessibilityRole="button"
            accessibilityLabel="New highlight">
            <View style={[styles.highlightCircle, styles.newHighlight, { borderColor: theme.border }]}>
              <Ionicons name="add" size={28} color={theme.text} />
            </View>
            <Text style={[styles.highlightLabel, { color: theme.text }]} numberOfLines={1}>
              New
            </Text>
          </Pressable>
        ) : null}
        {myHighlights.map((highlight) => (
          <Pressable
            key={highlight.id}
            onPress={() => onHighlightPress(highlight.id)}
            onLongPress={() => onHighlightLongPress(highlight)}
            delayLongPress={400}
            style={styles.highlightItem}
            accessibilityRole="button"
            accessibilityLabel={`${highlight.title} highlight`}>
            <View style={[styles.highlightCircle, { borderColor: theme.border }]}>
              <Image source={{ uri: highlight.stories[0]?.image }} style={styles.highlightImage} />
            </View>
            <Text style={[styles.highlightLabel, { color: theme.text }]} numberOfLines={1}>
              {highlight.title}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  privateLock: { marginLeft: 4 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
  },
  usernameButton: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  username: { fontSize: 20, fontWeight: '700' },
  topActions: { flexDirection: 'row', alignItems: 'center' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  identityRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 16 },
  addBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsRow: { flex: 1, flexDirection: 'row', justifyContent: 'space-around' },
  stat: { alignItems: 'center', paddingHorizontal: 4, paddingVertical: 4 },
  statValue: { fontSize: 17, fontWeight: '700' },
  statLabel: { fontSize: 13, marginTop: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 12 },
  displayName: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  closeFriendBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
    paddingHorizontal: 8,
    height: 22,
    borderRadius: 11,
  },
  closeFriendText: { fontSize: 11, fontWeight: '700' },
  mutualLink: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 5, paddingVertical: 2 },
  mutualText: { flexShrink: 1, fontSize: 12, lineHeight: 16, fontWeight: '500' },
  verifiedLabel: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  pronouns: { fontSize: 12, marginTop: 1 },
  bio: { fontSize: 14, lineHeight: 19, marginTop: 3 },
  bioLink: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4, paddingVertical: 2 },
  bioLinkText: { fontSize: 13, fontWeight: '600' },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  actionGrow: { flex: 1 },
  shareButton: {
    width: 44,
    height: 48,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  highlightsRow: { gap: 16, paddingVertical: 16, paddingRight: 8 },
  highlightItem: { alignItems: 'center', width: 70 },
  highlightCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 3,
    overflow: 'hidden',
  },
  highlightImage: { width: '100%', height: '100%', borderRadius: 28 },
  newHighlight: { alignItems: 'center', justifyContent: 'center', borderStyle: 'dashed' },
  highlightLabel: { fontSize: 12, marginTop: 5 },
});
