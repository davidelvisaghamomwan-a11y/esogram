import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Avatar } from '@/components/Avatar';
import { lightHaptic } from '@/lib/haptics';
import { Icon } from '@/components/Icon';
import type { FeedPost } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { POST_AUTHOR_FONT_SIZE } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';
import { useFollowStore } from '@/store/followStore';
import { usePrivateStore } from '@/store/privateStore';
import { hasUnseenStories, useStoryStore } from '@/store/storyStore';
import { StoryRing } from '@/components/story/StoryRing';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { useNetworkStatus } from '@/lib/hooks/useNetworkStatus';
import { fonts2026 } from '@/src/theme/fonts2026';
import { partialProfileFromAuthor, usePrefetchProfile } from '@/lib/profileQueries';
import { useProfileViewer } from '@/components/profile/ProfileViewerContext';

type Props = {
  post: Pick<FeedPost, 'author' | 'audio' | 'location' | 'audience' | 'isSponsored' | 'source' | 'privacyLabels'> & {
    media?: FeedPost['media'];
  };
  onOpenProfile: () => void;
  onOpenLocation: () => void;
  onOpenOptions: () => void;
  /** Draw the header over a video clip, in white over a dark fading gradient. */
  overlay?: boolean;
  /** Inline overlay: keep the row in flow inside another overlay block. */
  inline?: boolean;
};

// Dark at the top edge, transparent at the bottom: the clip shows through.
const OVERLAY_GRADIENT = ['rgba(0,0,0,0.72)', 'rgba(0,0,0,0.34)', 'rgba(0,0,0,0)'] as const;
const OVERLAY_GRADIENT_STOPS = [0, 0.55, 1] as const;

/** Feed header avatar: 32 px circle, with a 1.5 px gradient ring when a story is live. */
const HEADER_AVATAR_SIZE = 32;
const HEADER_RING_THICKNESS = 1.5;
const HEADER_RING_GAP = 2;
const HEADER_RING_SIZE = HEADER_AVATAR_SIZE + 2 * (HEADER_RING_THICKNESS + HEADER_RING_GAP);


/**
 * Avatar, username, blue check, place line, audio line, inline Follow pill and
 * the three dots. The row is 50 px tall and 12 px from each edge, as in the
 * Instagram feed. The whole author block opens the profile.
 */
export function PostHeader({ post, onOpenProfile, onOpenLocation, onOpenOptions, overlay = false, inline = false }: Props) {
  const theme = useTheme();
  const router = useRouter();
  const { offline, checked } = useNetworkStatus();
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const isFollowing = useProfileStore((state) =>
    state.following[me]?.includes(post.author.username) ?? false
  );
  const requested = usePrivateStore((state) => state.requested);
  const followUser = useFollowStore((state) => state.followUser);
  const unfollowUser = useFollowStore((state) => state.unfollowUser);
  const author = users[post.author.username];
  const isOwn = post.author.username === me;
  const isRequested = requested.includes(post.author.username);
  // Flip the label on the tap itself; a failed follow or request rolls it back.
  const [followedHere, setFollowedHere] = useState(false);
  const followingNow = isFollowing || followedHere;
  const hasStory = useStoryStore((state) => hasUnseenStories(state, post.author.username));
  // The signed-in profile store is the canonical, freshly synced avatar; the feed row is fallback only.
  const avatar = author?.avatar || post.author.avatar;

  useEffect(() => {
    if (isRequested && followedHere) setFollowedHere(false);
  }, [isRequested, followedHere]);

  useEffect(() => {
    // A feed author outside the profile store resolves later. Drop the
    // optimistic label if the Worker has not confirmed the follow by then.
    if (!followedHere || isFollowing || isRequested) return;
    const timer = setTimeout(() => setFollowedHere(false), 4000);
    return () => clearTimeout(timer);
  }, [followedHere, isFollowing, isRequested]);

  const follow = () => {
    if (offline || !checked) {
      Alert.alert('You are offline', 'Connect to the internet to follow this account.');
      return;
    }
    if (!guardRestrictedAction('follow')) return;
    if (followingNow) {
      lightHaptic();
      setFollowedHere(false);
      unfollowUser(post.author.username);
      return;
    }
    lightHaptic();
    followUser(post.author.username);
    setFollowedHere(true);
  };
  const authorVerified =
    users[post.author.username]?.isVerified ?? post.author.isVerified ?? false;
  const prefetchProfile = usePrefetchProfile();
  const profileViewer = useProfileViewer();
  const authorProfile = partialProfileFromAuthor({
    userId: post.author.id,
    username: post.author.username,
    displayName: author?.displayName,
    avatar: avatar,
    isVerified: authorVerified,
  });
  const primaryColor = overlay ? theme.overlayText : theme.text;
  const secondaryColor = overlay ? theme.overlayText : theme.text;
  const mutedColor = overlay ? theme.overlayMuted : theme.textMuted;
  const hasVideo = post.media?.some((item) => item.type === 'video') ?? false;
  const audioId = post.audio?.id ?? `audio-original-${post.author.username}`;
  const audioLine = post.audio
    ? post.audio.name === 'Original audio'
      ? `${post.audio.artist || post.author.username} · Original audio`
      : `${post.audio.name} · ${post.audio.artist}`
    : overlay || hasVideo
      ? `${post.author.username} · Original audio`
      : null;
  const openAudio = (event?: { stopPropagation?: () => void }) => {
    event?.stopPropagation?.();
    if (!audioId) return;
    profileViewer.beforeLeave?.();
    router.push(`/reels/audio/${encodeURIComponent(audioId)}` as never);
  };

  return (
    <View
      style={[styles.header, overlay && !inline ? styles.headerOverlay : null]}
      pointerEvents={overlay ? 'box-none' : 'auto'}>
      {overlay && !inline ? (
        <LinearGradient
          pointerEvents="none"
          colors={OVERLAY_GRADIENT}
          locations={OVERLAY_GRADIENT_STOPS}
          style={styles.headerGradient}
        />
      ) : null}
      <View style={styles.author}>
        <Pressable
          onPress={onOpenProfile}
          onPressIn={() => prefetchProfile(authorProfile)}
          hitSlop={overlay ? 6 : 8}
          accessibilityRole="button"
          accessibilityLabel={`Open ${post.author.username} profile`}>
          {hasStory ? (
            <StoryRing
              size={HEADER_RING_SIZE}
              thickness={HEADER_RING_THICKNESS}
              gap={HEADER_RING_GAP}
              backgroundColor={overlay ? theme.overlaySurface : theme.background}>
              <Avatar source={avatar} name={post.author.username} size={HEADER_AVATAR_SIZE} />
            </StoryRing>
          ) : (
            <Avatar source={avatar} name={post.author.username} size={HEADER_AVATAR_SIZE} />
          )}
        </Pressable>
        <View style={styles.authorText}>
          <Pressable
            style={styles.nameRow}
            onPress={onOpenProfile}
            onPressIn={() => prefetchProfile(authorProfile)}
            hitSlop={overlay ? 6 : 8}
            accessibilityRole="button"
            accessibilityLabel={`Open ${post.author.username} profile`}>
            <Text
              style={[
                styles.username,
                overlay ? styles.usernameOverlay : null,
                styles.usernameBrand,
                { color: primaryColor },
              ]}
              numberOfLines={1}
              ellipsizeMode="tail">
              {post.author.username}
            </Text>
            <VerifiedBadge
              username={post.author.username}
              isVerified={authorVerified}
              showUsername={false}
              size={14}
            />
            {post.audience === 'close_friends' ? (
              <View style={[styles.closePill, { backgroundColor: theme.closeFriendBg }]}
                accessibilityLabel="Close Friends post">
                <Ionicons name="star" size={9} color={theme.closeFriend} />
                <Text style={[styles.closePillText, { color: theme.closeFriend }]}>Close Friends</Text>
              </View>
            ) : null}
            {(post.privacyLabels ?? []).map((label) => (
              <View key={label} style={[styles.closePill, { backgroundColor: theme.closeFriendBg }]}
                accessibilityLabel={`${label} label`}>
                <Text style={[styles.closePillText, { color: theme.closeFriend }]}>{label}</Text>
              </View>
            ))}
            {post.isSponsored ? (
              <Text style={[styles.sponsored, { color: mutedColor }]}>Sponsored</Text>
            ) : null}
          </Pressable>
          {post.location ? (
            <Pressable
              onPress={onOpenLocation}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={`Open ${post.location}`}>
              <Text
                style={[
                  styles.secondary,
                  overlay ? styles.textOverlay : null,
                  { color: mutedColor },
                ]}
                numberOfLines={1}
                ellipsizeMode="tail">
                {post.location}
              </Text>
            </Pressable>
          ) : null}
          {audioLine ? (
            <Pressable
              onPress={openAudio}
              hitSlop={10}
              accessibilityRole="link"
              accessibilityLabel={`Open audio ${audioLine}`}>
              <Text
                style={[
                  styles.secondary,
                  overlay ? styles.textOverlay : null,
                  { color: secondaryColor },
                ]}
                numberOfLines={1}
                ellipsizeMode="tail">
                {audioLine}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      {post.source === 'followedHashtag' ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Post from a hashtag you follow" onPress={() => Alert.alert('Following hashtag', 'This post is from a hashtag you follow.')}>
          <Text style={{ color: mutedColor, fontSize: 12 }}>Following</Text>
        </Pressable>
      ) : null}
      {!isOwn && (!isFollowing || followedHere) ? (
        <Pressable
          onPress={follow}
          disabled={!checked || offline || isRequested}
          style={[
            styles.followButton,
            { backgroundColor: theme.followPill },
            (followingNow || isRequested) && [styles.followButtonQuiet, { borderColor: theme.borderStrong }],
            offline && styles.followButtonOffline,
          ]}
          accessibilityRole="button"
          accessibilityLabel={isFollowing ? `Following ${post.author.username}` : isRequested ? `Follow request sent to ${post.author.username}` : `Follow ${post.author.username}`}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text
            style={[
              styles.followText,
              { color: theme.text },
              (followingNow || isRequested) && [styles.followTextQuiet, { color: theme.textMuted }],
            ]}>
            {offline ? 'Offline' : isRequested ? 'Requested' : followingNow ? 'Following' : 'Follow'}
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        onPress={onOpenOptions}
        accessibilityRole="button"
        accessibilityLabel="More options"
        style={styles.moreButton}>
        <Icon name="more" size={20} color={mutedColor} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 50,
    paddingHorizontal: 12,
  },
  headerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    elevation: 10,
    paddingTop: 4,
    paddingBottom: 4,
  },
  headerGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  author: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
  },
  authorText: {
    flex: 1,
    minWidth: 0,
    marginRight: 4,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'nowrap',
  },
  username: {
    fontSize: POST_AUTHOR_FONT_SIZE,
    fontWeight: '600',
    letterSpacing: -0.2,
    marginLeft: 10,
    flexShrink: 1,
  },
  usernameBrand: {
    // DM Sans SemiBold is the loaded 600 face; normal stops a synthetic bold.
    fontFamily: fonts2026.brandSemiBold,
    fontWeight: 'normal',
  },
  usernameOverlay: {
    textShadowColor: 'rgba(0,0,0,0.65)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
  textOverlay: {
    fontSize: 12,
    color: '#FFFFFF',
    textShadowColor: 'rgba(0,0,0,0.65)',
    textShadowRadius: 3,
    textShadowOffset: { width: 0, height: 1 },
  },
  verified: {
    width: 13,
    height: 13,
  },
  followButton: {
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginLeft: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followButtonQuiet: {
    backgroundColor: 'transparent',
    borderWidth: StyleSheet.hairlineWidth,
  },
  followButtonOffline: { opacity: 0.5 },
  followText: { fontSize: 13, fontWeight: '600' },
  followTextQuiet: {},
  closePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    height: 17,
    borderRadius: 9,
  },
  closePillText: { fontSize: 9, fontWeight: '700' },
  sponsored: {
    fontSize: 11,
  },
  secondary: {
    fontSize: 11,
    lineHeight: 14,
    marginTop: 1,
    marginLeft: 10,
    maxWidth: '100%',
  },
  // 48 x 48 keeps the three dots easy to hit; the icon sits near the edge.
  moreButton: {
    width: 48,
    height: 48,
    marginRight: -12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
