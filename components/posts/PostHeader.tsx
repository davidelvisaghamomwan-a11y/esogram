import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Alert, Platform, StyleSheet, Text, View, type TextStyle } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { Avatar } from '@/components/Avatar';
import { lightHaptic } from '@/lib/haptics';
import type { FeedPost } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { useLanguage } from '@/lib/i18n';
import { feedHeaderConnector, feedHeaderNames } from '@/lib/feedHeader';
import { useProfileStore } from '@/store/profileStore';
import { useFollowStore } from '@/store/followStore';
import { usePrivateStore } from '@/store/privateStore';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { VerifiedBadge } from '@/components/verified/VerifiedBadge';
import { useNetworkStatus } from '@/lib/hooks/useNetworkStatus';
import { fonts2026 } from '@/src/theme/fonts2026';
import { partialProfileFromAuthor, profileRoute, usePrefetchProfile } from '@/lib/profileQueries';
import { useProfileViewer } from '@/components/profile/ProfileViewerContext';

type Props = {
  post: Pick<FeedPost, 'author' | 'audio' | 'location' | 'audience' | 'isSponsored' | 'source' | 'privacyLabels' | 'collaborators' | 'taggedUsers'> & {
    media?: FeedPost['media'];
  };
  onOpenProfile: () => void;
  onOpenUser?: (username: string) => void;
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
export function PostHeader({ post, onOpenProfile, onOpenUser, onOpenLocation, onOpenOptions, overlay = false, inline = false }: Props) {
  const theme = useTheme();
  const { language } = useLanguage();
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
  const names = feedHeaderNames(post.author.username, post.collaborators, post.taggedUsers);
  const connector = feedHeaderConnector(language.code);
  const openUser = (username: string) => {
    if (username === post.author.username) { onOpenProfile(); return; }
    if (onOpenUser) { onOpenUser(username); return; }
    const user = users[username];
    profileViewer.beforeLeave?.();
    router.push(profileRoute(partialProfileFromAuthor({
      userId: user?.id, username, displayName: user?.displayName, avatar: user?.avatar, isVerified: user?.isVerified,
    })) as never);
  };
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
        <View style={styles.avatarStack}>
          <Pressable onPress={onOpenProfile} onPressIn={() => prefetchProfile(authorProfile)} hitSlop={8}
            accessibilityRole="button" accessibilityLabel={`Open ${post.author.username} profile`}
            style={names.length > 1 ? [styles.stackedAvatar, styles.firstAvatar, { borderColor: theme.background }] : undefined}>
            <Avatar source={avatar} name={post.author.username} size={names.length > 1 ? 24 : 34} />
          </Pressable>
          {names.length > 1 ? <Pressable onPress={() => openUser(names[1])} hitSlop={6}
            accessibilityRole="button" accessibilityLabel={`Open ${names[1]} profile`}
            style={[styles.stackedAvatar, styles.secondAvatar, { borderColor: theme.background }]}>
            <Avatar source={users[names[1]]?.avatar} name={names[1]} size={24} />
          </Pressable> : null}
        </View>
        <View style={styles.authorText}>
          <View style={styles.nameRow}>
            <Text style={[styles.username, overlay ? styles.usernameOverlay : null, { color: primaryColor },
              Platform.OS === 'web' ? ({ overflowWrap: 'anywhere' } as TextStyle) : null]}
              numberOfLines={1} ellipsizeMode="tail">
              {names.map((name, index) => <Text key={name.toLowerCase()}>
                {index ? <Text style={styles.connector}>{` ${connector} `}</Text> : null}
                <Text accessibilityRole="link" onPress={() => openUser(name)} style={styles.usernameName}>{name}</Text>
              </Text>)}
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
          </View>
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
                  { color: mutedColor },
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
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        style={styles.moreButton}>
        <Ionicons name="ellipsis-vertical" size={20} color={primaryColor} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 50,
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
    minHeight: 34,
    minWidth: 0,
    paddingRight: 8,
  },
  avatarStack: { width: 34, height: 34, position: 'relative' },
  stackedAvatar: { position: 'absolute', width: 27, height: 27, borderRadius: 14, borderWidth: 1.5, overflow: 'hidden' },
  firstAvatar: { top: 0, left: 0 },
  secondAvatar: { bottom: 0, right: 0 },
  authorText: {
    flex: 1,
    minWidth: 0,
    marginLeft: 10,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexWrap: 'nowrap',
    minWidth: 0,
  },
  username: { flexShrink: 1, minWidth: 0, fontSize: 13.5, lineHeight: 18, letterSpacing: -0.2, fontFamily: fonts2026.feedRegular, fontWeight: '400' },
  usernameName: { fontFamily: fonts2026.feedSemiBold, fontWeight: '600' },
  connector: { fontFamily: fonts2026.feedRegular, fontWeight: '400' },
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
  followButton: { borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.16)', paddingHorizontal: 14, paddingVertical: 6, marginLeft: 4 },
  followButtonQuiet: { backgroundColor: 'transparent', borderWidth: StyleSheet.hairlineWidth, borderColor: '#8E8E93' },
  followButtonOffline: { backgroundColor: '#9CA3AF', borderColor: '#9CA3AF' },
  followText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '600' },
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
    fontSize: 12,
    lineHeight: 15,
    marginTop: 1,
    maxWidth: '100%',
  },
  // 48 x 48 keeps the three dots easy to hit.
  moreButton: {
    width: 32,
    minHeight: 34,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
