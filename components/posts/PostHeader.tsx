import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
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


/**
 * Avatar, username, blue check, place line, audio line and the three dots.
 * The avatar is 32 px and the row is 12 px from the screen edge, as in the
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
  const author = users[post.author.username];
  const isOwn = post.author.username === me;
  const isRequested = requested.includes(post.author.username);
  // The signed-in profile store is the canonical, freshly synced avatar; the feed row is fallback only.
  const avatar = author?.avatar || post.author.avatar;
  const follow = () => {
    if (offline || !checked) {
      Alert.alert('You are offline', 'Connect to the internet to follow this account.');
      return;
    }
    if (!guardRestrictedAction('follow')) return;
    lightHaptic();
    followUser(post.author.username);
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
          {/* 40 px, as the brief asks. A video overlay uses a 36 px avatar. */}
          <Avatar source={avatar} name={post.author.username} size={overlay ? 36 : 40} />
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
              numberOfLines={1}>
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
      {post.source === 'suggested' ? (
        <Text style={{ color: mutedColor, fontSize: 12 }}>Suggested for you</Text>
      ) : null}
      {post.source === 'followedHashtag' ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Post from a hashtag you follow" onPress={() => Alert.alert('Following hashtag', 'This post is from a hashtag you follow.')}>
          <Text style={{ color: mutedColor, fontSize: 12 }}>Following</Text>
        </Pressable>
      ) : null}
      {!isOwn && !isFollowing ? (
        <Pressable
          onPress={follow}
          disabled={!checked || offline}
          style={[styles.followButton, offline && styles.followButtonOffline, (isFollowing || isRequested) && styles.followButtonQuiet]}
          accessibilityRole="button"
          accessibilityLabel={isFollowing ? `Following ${post.author.username}` : isRequested ? `Follow request sent to ${post.author.username}` : `Follow ${post.author.username}`}
          hitSlop={12}>
          <Text style={[styles.followText, (isFollowing || isRequested) && styles.followTextQuiet]}>
            {offline ? 'Offline' : isRequested ? 'Requested' : 'Follow'}
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        onPress={onOpenOptions}
        accessibilityRole="button"
        accessibilityLabel="More options"
        style={styles.moreButton}>
        <Icon name="more" size={20} color={primaryColor} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 12,
    paddingRight: 2,
    paddingVertical: 2,
  },
  headerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    elevation: 10,
    paddingTop: 10,
    paddingBottom: 16,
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
    marginLeft: 10,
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
    fontWeight: '700',
    flexShrink: 1,
  },
  usernameBrand: {
    fontFamily: fonts2026.sansBold,
    fontWeight: 'normal',
  },
  usernameOverlay: {
    fontSize: 15,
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
  followButton: { borderRadius: 6, backgroundColor: '#1877F2', paddingHorizontal: 9, paddingVertical: 4, marginLeft: 2 },
  followButtonQuiet: { backgroundColor: 'transparent', borderWidth: StyleSheet.hairlineWidth, borderColor: '#8E8E93' },
  followButtonOffline: { backgroundColor: '#9CA3AF', borderColor: '#9CA3AF' },
  followText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  followTextQuiet: { color: '#8E8E93' },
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
    maxWidth: '100%',
  },
  // 48 x 48 keeps the three dots easy to hit.
  moreButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
