/**
 * Profile header: top bar, avatar, counters, name, bio, links, actions and the
 * highlights row.
 *
 * Every element that looks tappable is tappable and calls back into the profile
 * screen, which owns the sheets and the navigation:
 *
 *   back arrow       -> previous screen (another account)
 *   username         -> account menu sheet
 *   bell with check  -> post notifications for this account
 *   three dots       -> report / block / share sheet (another account)
 *   live icon        -> /live/go live stream setup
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
 *   monetization     -> /monetization
 */
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import { formatMutualProof, mutualHandles } from '@/data/mockCloseFriends';
import { isCloseFriendOf } from '@/store/closeFriendsStore';
import { useSettingsStore } from '@/store/settingsStore';
import { go } from '@/utils/navigation';
import { useLayout } from '@/lib/layout';
import { useResponsive } from '@/hooks/useResponsive';
import type { ProfileUser } from '@/lib/profileData';
import { useProfileStore } from '@/store/profileStore';
import type { ProfileQueryData } from '@/lib/profileQueries';
import { PrimaryButton } from '@/components/profile/ui';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import { StoryThumbnail } from '@/components/story/StoryMedia';
import { useHighlightData } from '@/hooks/useHighlightData';
import { listHighlights, type HighlightSummary } from '@/lib/highlightApi';
import { StoryRing } from '@/components/story/StoryRing';
import { hasUnseenStories, useStoryStore } from '@/store/storyStore';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { useHighlightDeletionStore } from '@/store/highlightDeletionStore';
import { GiftButton } from '@/components/gift/GiftButton';
import { useTopGifterStore } from '@/store/topGifterStore';
import { fonts2026 } from '@/src/theme/fonts2026';

const BIO_COLLAPSED_LINES = 4;
const BIO_LINE_HEIGHT = 19;

/** 1 000 -> 1K, 10 600 -> 10.6K, 7 304 -> 7.3K. Below 1 000 the plain number. */
function compactCount(value: number): string {
  const short = (number: number) => number.toFixed(1).replace(/\.0$/, '');
  if (value >= 1_000_000) return `${short(value / 1_000_000)}M`;
  if (value >= 1_000) return `${short(value / 1000)}K`;
  return String(value);
}

export function ProfileHeader({
  username,
  accountOverride,
  profile,
  avatarOverride,
  postCount,
  onBack,
  onAccountMenu,
  onBellPress,
  notificationsOn,
  onLive,
  onSettings,
  onAvatarPress,
  onPostsPress,
  onFollowersPress,
  onFollowingPress,
  onEditProfile,
  onShareProfile,
  onFollowPress,
  onFollowingMenu,
  onMessagePress,
  onSuggestedPress,
  onLinksPress,
  onHighlightPress,
  onHighlightLongPress,
  onNewHighlight,
}: {
  username: string;
  accountOverride?: ProfileUser;
  profile?: ProfileQueryData;
  avatarOverride?: string;
  postCount?: number;
  onBack: () => void;
  onAccountMenu: () => void;
  onBellPress: () => void;
  notificationsOn: boolean;
  onLive: () => void;
  onSettings: () => void;
  onAvatarPress: () => void;
  onPostsPress: () => void;
  onFollowersPress: () => void;
  onFollowingPress: () => void;
  onEditProfile: () => void;
  onShareProfile: () => void;
  onFollowPress: () => void;
  onFollowingMenu: () => void;
  onMessagePress: () => void;
  onSuggestedPress: () => void;
  onLinksPress: () => void;
  onHighlightPress: (highlightId: string) => void;
  onHighlightLongPress: (highlight: HighlightSummary, reload: () => void) => void;
  onNewHighlight: () => void;
}) {
  const theme = useTheme();
  const { gutter } = useLayout();
  const { isSmall, isTablet } = useResponsive();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following);
  const loadHighlights = useCallback(() => listHighlights(username), [username]);
  const { data: myHighlights = [], reload } = useHighlightData(username, loadHighlights);
  const hiddenHighlights = useHighlightDeletionStore((state) => state.hiddenIds);
  const closeFriendCount = useSettingsStore((state) => state.closeFriends.length);
  // Hooks run before the early return, so the order is the same every render.
  const [bioExpanded, setBioExpanded] = useState(false);
  const [bioLineCount, setBioLineCount] = useState<number | null>(null);
  const storyCount = useStoryStore((state) => (state.stories[username] ?? []).length);
  // The live crown: a badge for 24 hours after winning a live ranking.
  const topGifter = useTopGifterStore((state) => state.badges[username]);
  const topGifterActive = Boolean(
    topGifter && new Date(topGifter.expiresAt).getTime() > Date.now()
  );
  const unseen = useStoryStore((state) => hasUnseenStories(state, username));

  const account: ProfileUser | undefined = accountOverride ?? users[username];
  const rawBio = typeof profile?.bio === 'string' ? profile.bio : account?.bio ?? '';
  useEffect(() => {
    setBioExpanded(false);
    setBioLineCount(null);
  }, [rawBio]);
  if (!account) return null;

  const isMe = username === me;
  // Header counts come from the cached slim profile payload; undefined means
  // the background header query has not answered yet, so a skeleton fills in.
  const followerCount = typeof profile?.followersCount === 'number' ? profile.followersCount : undefined;
  const followingCount = typeof profile?.followingCount === 'number' ? profile.followingCount : undefined;
  const postsCount = typeof profile?.postsCount === 'number' ? profile.postsCount : postCount;
  const isFollowing = isMe
    ? false
    : typeof profile?.isFollowing === 'boolean'
      ? profile.isFollowing
      : (following[me] ?? []).includes(account.username);
  const displayName = profile?.displayName || account.displayName || account.username;
  const displayNameKnown = Boolean(profile?.displayName || account.displayName);
  const avatar = profile?.avatarUrl || account.avatar;
  const bio = rawBio;
  const bioKnown = typeof profile?.bio === 'string' || Boolean(account.bio);
  const bioTruncated = bioKnown && Boolean(bio) && (bioLineCount ?? 0) > BIO_COLLAPSED_LINES;
  const isPrivate = Boolean(profile?.isPrivate ?? account.isPrivate);
  const visibleLinks = account.links.filter((link) => link.visible);
  const mutual = isMe ? [] : mutualHandles(me, username, following);
  // The line names the shared accounts themselves: "Followed by lina_bakes".
  const closeFriendViewer = !isMe && isCloseFriendOf(username, me);
  // 90 on a phone, 100 on a tablet (the centred column).
  const avatarSize = isTablet ? 100 : isSmall ? 80 : 90;
  const showVerified = Boolean(profile?.isVerified ?? account.isVerified);
  // A ring is drawn only for a story this device has not watched yet.
  const showRing = storyCount > 0 && (isMe || unseen);

  return (
    <View style={{ paddingHorizontal: gutter }}>
      {/* Top bar: account menu, create, settings */}
      <View style={styles.topBar}>
        {!isMe ? (
          <View style={styles.leftCluster}>
            <Pressable
              onPress={onBack}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Back">
              <Ionicons name="arrow-back" size={26} color={theme.text} />
            </Pressable>
            <Text
              style={[styles.pageName, { color: theme.text }]}
              numberOfLines={1}>
              {account.username}
            </Text>
            {showVerified ? <VerifiedBadge username={account.username} isVerified showUsername={false} size={14} /> : null}
          </View>
        ) : null}
        {isMe ? (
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
          {isPrivate ? (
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
        ) : null}

        <View style={styles.topActions}>
          {isMe ? (
            <>
              <Pressable
                onPress={onLive}
                style={styles.iconButton}
                accessibilityRole="button"
                accessibilityLabel="Live">
                <Ionicons name="radio-outline" size={26} color={theme.text} />
              </Pressable>
              <Pressable
                onPress={onSettings}
                style={styles.iconButton}
                accessibilityRole="button"
                accessibilityLabel="Settings">
                <Ionicons name="menu" size={28} color={theme.text} />
              </Pressable>
            </>
          ) : (
            <>
              <Pressable
                onPress={onBellPress}
                style={styles.iconButton}
                accessibilityRole="button"
                accessibilityLabel={notificationsOn ? 'Turn off post notifications' : 'Turn on post notifications'}>
                <Ionicons name={notificationsOn ? 'notifications' : 'notifications-outline'} size={25} color={theme.text} />
                {notificationsOn ? (
                  <View style={[styles.bellCheck, { backgroundColor: theme.text, borderColor: theme.background }]}>
                    <Ionicons name="checkmark" size={9} color={theme.background} />
                  </View>
                ) : null}
              </Pressable>
              <Pressable
                onPress={onAccountMenu}
                style={styles.iconButton}
                accessibilityRole="button"
                accessibilityLabel="More options">
                <Ionicons name="ellipsis-vertical" size={22} color={theme.text} />
              </Pressable>
            </>
          )}
        </View>
      </View>

      {/* Avatar and counters */}
      <View style={styles.identityRow}>
        <Pressable
          onPress={() => {
            if (storyCount > 0) {
              go(`/story/${encodeURIComponent(username)}`);
              return;
            }
            onAvatarPress();
          }}
          accessibilityRole="button"
          accessibilityLabel={storyCount > 0 ? (isMe ? 'View your story' : 'Open story') : 'Profile photo'}>
          {showRing ? (
            <StoryRing
              size={avatarSize + 12}
              thickness={3}
              gap={3}
              backgroundColor={theme.background}>
              <EsogramAvatar
                imageUrl={avatarOverride ?? avatar}
                username={account.username}
                size={avatarSize}
              />
            </StoryRing>
          ) : (
            <EsogramAvatar
              imageUrl={avatarOverride ?? avatar}
              username={account.username}
              size={avatarSize}
            />
          )}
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
            accessibilityLabel={typeof postsCount === 'number' ? `${postsCount} posts` : 'Posts' }>
            {typeof postsCount === 'number' ? (
              <Text style={[styles.statValue, { color: theme.text }]}>{compactCount(postsCount)}</Text>
            ) : (
              <View style={[styles.statSkeleton, { backgroundColor: theme.skeleton }]} />
            )}
            <Text style={[styles.statLabel, { color: theme.text }]}>Posts</Text>
          </Pressable>
          <Pressable
            onPress={onFollowersPress}
            style={styles.stat}
            accessibilityRole="button"
            accessibilityLabel={typeof followerCount === 'number' ? `${followerCount} followers` : 'Followers'}>
            {typeof followerCount === 'number' ? (
              <Text style={[styles.statValue, { color: theme.text }]}>{compactCount(followerCount)}</Text>
            ) : (
              <View style={[styles.statSkeleton, { backgroundColor: theme.skeleton }]} />
            )}
            <Text style={[styles.statLabel, { color: theme.text }]}>Followers</Text>
          </Pressable>
          <Pressable
            onPress={onFollowingPress}
            style={styles.stat}
            accessibilityRole="button"
            accessibilityLabel={typeof followingCount === 'number' ? `${followingCount} following` : 'Following'}>
            {typeof followingCount === 'number' ? (
              <Text style={[styles.statValue, { color: theme.text }]}>{compactCount(followingCount)}</Text>
            ) : (
              <View style={[styles.statSkeleton, { backgroundColor: theme.skeleton }]} />
            )}
            <Text style={[styles.statLabel, { color: theme.text }]}>Following</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.nameRow}>
        {displayNameKnown ? (
          <Text style={[styles.displayName, { color: theme.text }]}>{displayName}</Text>
        ) : (
          <View
            style={[styles.nameSkeleton, { backgroundColor: theme.skeleton }]}
            accessibilityLabel="Loading display name"
          />
        )}
      </View>
      {topGifterActive && topGifter ? (
        <View style={[styles.topGifterBadge, { borderColor: theme.rankGold }]}>
          <Text style={styles.topGifterCrown}>👑</Text>
          <Text style={[styles.topGifterText, { color: theme.rankGold }]} numberOfLines={1}>
            {`Top Gifter of @${topGifter.creator}'s Live`}
          </Text>
        </View>
      ) : null}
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
      {bioKnown ? (
        bio ? (
          <View style={styles.bioWrap}>
            <Text
              style={[styles.bio, { color: theme.text }]}
              numberOfLines={bioExpanded ? undefined : BIO_COLLAPSED_LINES}>
              {bio}
            </Text>
            {/* Measure the full bio with the same width and text style. Web
                has no onTextLayout, so it uses the rendered height instead. */}
            <Text
              accessible={false}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              pointerEvents="none"
              style={[styles.bio, styles.bioMeasure, { color: theme.text }]}
              onTextLayout={(event) => {
                const lines = event.nativeEvent.lines.length;
                if (lines > 0) setBioLineCount(lines);
              }}
              onLayout={(event) => {
                if (Platform.OS !== 'web') return;
                const height = event.nativeEvent.layout.height;
                if (height > 0) setBioLineCount(Math.max(1, Math.round(height / BIO_LINE_HEIGHT)));
              }}>
              {bio}
            </Text>
          </View>
        ) : null
      ) : (
        <View style={styles.bioSkeleton} accessibilityLabel="Loading bio">
          <View style={[styles.bioSkeletonLine, { backgroundColor: theme.skeleton, width: '86%' }]} />
          <View style={[styles.bioSkeletonLine, { backgroundColor: theme.skeleton, width: '58%' }]} />
        </View>
      )}
      {/* Four lines fit above the actions; only a cut-off bio gets the toggle. */}
      {bioTruncated && !bioExpanded ? (
        <Pressable
          onPress={() => setBioExpanded(true)}
          style={styles.bioMoreButton}
          accessibilityRole="button"
          accessibilityLabel="Show the full bio">
          <Text style={[styles.bioMore, { color: theme.textMuted }]}>more</Text>
        </Pressable>
      ) : null}
      {bioTruncated && bioExpanded ? (
        <Pressable
          onPress={() => setBioExpanded(false)}
          style={styles.bioMoreButton}
          accessibilityRole="button"
          accessibilityLabel="Show less of the bio">
          <Text style={[styles.bioMore, { color: theme.textMuted }]}>less</Text>
        </Pressable>
      ) : null}

      {/* Social proof: both accounts follow these people. */}
      {!isMe && mutual.length ? (
        <Pressable
          onPress={() => go(`/profile/${username}/followers`)}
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

      {/* Owner shortcuts to Close Friends and Monetization. */}
      {isMe ? (
        <View style={styles.ownerShortcuts}>
          <Pressable
            onPress={() => go('/settings/close-friends')}
            style={styles.ownerShortcut}
            accessibilityRole="button"
            accessibilityLabel={`${closeFriendCount} close friends. Open the list.`}>
            <Ionicons name="star" size={13} color={theme.closeFriend} />
            <Text style={[styles.mutualText, { color: theme.textMuted }]} numberOfLines={1}>
              {closeFriendCount} {closeFriendCount === 1 ? 'Close Friend' : 'Close Friends'}
            </Text>
            <Ionicons name="chevron-forward" size={13} color={theme.textMuted} />
          </Pressable>
          <Pressable
            onPress={() => go('/monetization')}
            style={[styles.ownerShortcut, styles.ownerShortcutRight]}
            accessibilityRole="button"
            accessibilityLabel="Monetization">
            <Ionicons name="wallet-outline" size={16} color={theme.textMuted} />
            <Text style={[styles.mutualText, { color: theme.textMuted }]} numberOfLines={1}>
              Monetization
            </Text>
            <Ionicons name="chevron-forward" size={13} color={theme.textMuted} />
          </Pressable>
        </View>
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

      {/* Own profile: edit and share. Another account: follow, message, find people. */}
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
              <Pressable
                onPress={isFollowing ? onFollowingMenu : onFollowPress}
                style={[
                  styles.actionButton,
                  isFollowing
                    ? { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth }
                    : { backgroundColor: theme.accent },
                ]}
                accessibilityRole="button"
                accessibilityLabel={isFollowing ? 'Following. Open the follow options' : `Follow ${account.username}`}>
                <Text
                  style={[styles.actionButtonText, { color: isFollowing ? theme.text : theme.onAccent }]}
                  numberOfLines={1}>
                  {isFollowing ? 'Following' : 'Follow'}
                </Text>
                {isFollowing ? <Ionicons name="chevron-down" size={14} color={theme.text} /> : null}
              </Pressable>
            </View>
            <View style={styles.actionGrow}>
              <Pressable
                onPress={onMessagePress}
                style={[styles.actionButton, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth }]}
                accessibilityRole="button"
                accessibilityLabel={`Message ${account.username}`}>
                <Text style={[styles.actionButtonText, { color: theme.text }]} numberOfLines={1}>
                  Message
                </Text>
              </Pressable>
            </View>
            {/* A general gift to the person, not to one post. */}
                          <GiftButton
              receiverId={account.username}
              postId={null}
              postType="profile"
              thumbnail={avatar}
              variant="profile"
            />
            <Pressable
              onPress={onSuggestedPress}
              style={[styles.squareButton, { borderColor: theme.border, backgroundColor: theme.surface }]}
              accessibilityRole="button"
              accessibilityLabel="Find people to follow">
              <Ionicons name="person-add-outline" size={20} color={theme.text} />
            </Pressable>
          </>
        )}
      </View>

      {/* Highlights: a small section title, the same weight as the rows above. */}
      {(myHighlights.length > 0 || isMe) && (
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Highlights</Text>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.highlightsRow}>
        {myHighlights.filter((highlight) => !hiddenHighlights.includes(highlight.id)).map((highlight) => (
          <Pressable
            key={highlight.id}
            onPress={() => onHighlightPress(highlight.id)}
            onLongPress={isMe ? () => onHighlightLongPress(highlight, reload) : undefined}
            delayLongPress={400}
            style={styles.highlightItem}
            accessibilityRole="button"
            accessibilityLabel={`${highlight.title} highlight`}>
            <View style={[styles.highlightCircle, { borderColor: theme.border }]}>
              {highlight.cover_url ? <StoryThumbnail uri={highlight.cover_url} style={styles.highlightImage} /> :
                <Ionicons name="albums-outline" size={24} color={theme.textMuted} />}
            </View>
            <Text style={[styles.highlightLabel, { color: theme.text }]} numberOfLines={1}>
              {highlight.title}
            </Text>
          </Pressable>
        ))}
        {isMe ? (
          <Pressable onPress={onNewHighlight} style={styles.highlightItem} accessibilityRole="button" accessibilityLabel="New highlight">
            <View style={[styles.highlightCircle, styles.newHighlight, { borderColor: theme.border, borderStyle: 'dashed' }]}>
              <Ionicons name="add" size={22} color={theme.textMuted} />
            </View>
            <Text style={[styles.highlightLabel, { color: theme.textMuted }]} numberOfLines={1}>Add new</Text>
          </Pressable>
        ) : null}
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
  usernameButton: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, minWidth: 0 },
  username: { fontFamily: fonts2026.sansBold, fontSize: 20, flexShrink: 1, minWidth: 0 },
  leftCluster: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 4, marginLeft: -8, minWidth: 0 },
  pageName: { fontFamily: fonts2026.sansBold, fontSize: 22, flexShrink: 1, minWidth: 0 },
  bellCheck: {
    position: 'absolute',
    right: 7,
    bottom: 7,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  statValue: { fontFamily: fonts2026.sansBold, fontSize: 17 },
  statLabel: { fontFamily: fonts2026.sansMedium, fontSize: 13, marginTop: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 12 },
  displayName: { fontFamily: fonts2026.sansBold, fontSize: 14, flexShrink: 1 },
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
  topGifterBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
    paddingHorizontal: 8,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
  },
  topGifterCrown: { fontSize: 11 },
  topGifterText: { fontSize: 11, fontWeight: '700', flexShrink: 1 },
  mutualLink: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 5, paddingVertical: 2 },
  ownerShortcuts: { flexDirection: 'row', gap: 8, marginTop: 5 },
  ownerShortcut: { flex: 1, minWidth: 0, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 5 },
  ownerShortcutRight: { justifyContent: 'flex-end' },
  mutualText: { flexShrink: 1, fontSize: 12, lineHeight: 16, fontWeight: '500' },
  verifiedLabel: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  pronouns: { fontSize: 12, marginTop: 1 },
  bioWrap: { position: 'relative' },
  bio: { fontSize: 14, lineHeight: BIO_LINE_HEIGHT, marginTop: 3 },
  bioMeasure: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0, zIndex: -1 },
  statSkeleton: { width: 34, height: 13, borderRadius: 6, marginVertical: 3 },
  nameSkeleton: { width: 112, height: 13, borderRadius: 6, marginVertical: 2 },
  bioSkeleton: { gap: 6, marginTop: 6 },
  bioSkeletonLine: { height: 10, borderRadius: 5 },
  bioMoreButton: { alignSelf: 'flex-start', paddingVertical: 2, minHeight: 20 },
  bioMore: { fontSize: 13, fontWeight: '600' },
  bioLink: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4, paddingVertical: 2 },
  bioLinkText: { fontSize: 13, fontWeight: '600' },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  actionGrow: { flex: 1 },
  actionButton: {
    height: 44,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 10,
  },
  actionButtonText: { fontFamily: fonts2026.sansBold, fontSize: 15 },
  squareButton: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginTop: 16 },
  highlightsRow: { gap: 14, paddingTop: 10, paddingBottom: 4, paddingRight: 8 },
  highlightItem: { alignItems: 'center', width: 68 },
  highlightCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 3,
    overflow: 'hidden',
  },
  highlightImage: { width: '100%', height: '100%', borderRadius: 26 },
  newHighlight: { alignItems: 'center', justifyContent: 'center', borderStyle: 'dashed' },
  highlightLabel: { fontSize: 12, fontWeight: '500', marginTop: 6, textAlign: 'center' },
});
