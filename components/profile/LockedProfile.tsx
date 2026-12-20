/**
 * Locked profile — what a visitor sees when an account is private.
 *
 * Why it looks like this:
 *   - The avatar carries a small lock badge, so the reason the grid is missing
 *     is visible before any text is read.
 *   - Bio and link stay: they are public on Instagram even when the account is
 *     private.
 *   - Posts count is hidden ("—"). Followers and following counts stay, but a
 *     tap explains that you must follow first.
 *   - Follow is the only blue action. After the request it becomes a grey
 *     "Requested" button; a tap there opens Cancel Request.
 *   - There are no tabs, no highlights and no grid, because there is nothing
 *     to show yet. The big lock takes their place.
 *
 * Data: the follow graph and the account flag come from `profileStore`; the
 * outgoing request list comes from `privateStore`. This component never reads
 * posts, so a locked profile cannot leak one.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Image,
  Linking,
  Share,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useLayout } from '@/lib/layout';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ProfileUser } from '@/lib/profileData';
import { LOCKED_BODY, LOCKED_TITLE } from '@/lib/mockPrivate';
import { useTheme } from '@/lib/theme';
import { followersOf, useProfileStore } from '@/store/profileStore';
import { usePrivateStore } from '@/store/privateStore';
import { ListRow, Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';
import { shareProfileUrl } from '@/utils/privateDeepLink';

export function LockedProfile({ account }: { account: ProfileUser }) {
  const theme = useTheme();
  const { gutter, small } = useLayout();
  // The live width updates on rotation and when a foldable opens.
  const { width } = useWindowDimensions();
  const centered = width >= 600;
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following);
  const requested = usePrivateStore((state) => state.requested);
  const sendFollowRequest = usePrivateStore((state) => state.sendFollowRequest);
  const cancelRequest = usePrivateStore((state) => state.cancelRequest);
  const [cancelOpen, setCancelOpen] = useState(false);
  // The Follow -> Requested change fades, so the tap has a visible answer.
  const buttonFade = useRef(new Animated.Value(1)).current;
  const { notice, show } = useNotice();

  const avatarSize = width < 360 ? 78 : 88;
  const followerCount = followersOf({ users, following }, account.username).length;
  const followingCount = (following[account.username] ?? []).length;
  const isRequested = requested.includes(account.username);
  const isMe = account.username === me;
  const link = account.links.find((item) => item.visible) ?? null;

  useEffect(() => {
    buttonFade.setValue(0.35);
    Animated.timing(buttonFade, { toValue: 1, duration: 260, useNativeDriver: true }).start();
  }, [buttonFade, isRequested]);

  const onFollow = () => {
    if (isRequested) {
      setCancelOpen(true);
      return;
    }
    void sendFollowRequest(account.username).then(() => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      show('Follow request sent');
    });
  };

  const onFollowers = () => {
    Alert.alert('Follow to see followers', `Follow @${account.username} to see the people they follow and who follows them.`, [
      { text: 'Not now', style: 'cancel' },
      { text: 'Follow', onPress: onFollow },
    ]);
  };

  const onShare = () => {
    Share.share({
      message: `Follow @${account.username} on Esogram\n${shareProfileUrl(account.username)}`,
    }).catch(() => show('Could not share the profile'));
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      {/* One column, at most 600 wide, centred on a tablet. */}
      <View style={[styles.page, centered && styles.pageWide]}>
      {/* Top bar: back, handle with a lock, share and the account menu. */}
      <View style={[styles.topBar, { paddingHorizontal: gutter }]}>
        <Pressable onPress={() => goBack('/home')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={24} color={theme.text} />
        </Pressable>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: theme.text, fontSize: small ? 17 : 18 }]} numberOfLines={1}>
            {account.username}
          </Text>
          <Ionicons name="lock-closed" size={13} color={theme.textMuted} accessibilityLabel="Private account" />
        </View>
        <Pressable onPress={onShare} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Share profile">
          <Ionicons name="paper-plane-outline" size={22} color={theme.text} />
        </Pressable>
        <Pressable
          onPress={() => go(`/profile/${account.username}/links`)}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Profile options">
          <Ionicons name="ellipsis-horizontal" size={22} color={theme.text} />
        </Pressable>
      </View>

      <View style={[styles.body, { paddingHorizontal: gutter }]}>
        {/* Avatar with the lock badge. No story ring: a stranger cannot open it. */}
        <View style={styles.identityRow}>
          <View style={styles.avatarWrap}>
            <Image
              source={{ uri: account.avatar }}
              style={{ width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2, backgroundColor: theme.skeleton }}
            />
            <View style={[styles.lockBadge, { borderColor: theme.background, backgroundColor: theme.textMuted }]}>
              <Ionicons name="lock-closed" size={12} color={theme.background} />
            </View>
          </View>

          <View style={styles.stats}>
            <Pressable style={styles.stat} onPress={() => show('Hidden while the account is private')} accessibilityLabel="Posts hidden">
              <Text style={[styles.statValue, { color: theme.text }]}>—</Text>
              <Text style={[styles.statLabel, { color: theme.textMuted, fontSize: small ? 11 : 12 }]}>posts</Text>
            </Pressable>
            <Pressable style={styles.stat} onPress={onFollowers} accessibilityRole="button" accessibilityLabel="Followers">
              <Text style={[styles.statValue, { color: theme.text }]}>{followerCount}</Text>
              <Text style={[styles.statLabel, { color: theme.textMuted, fontSize: small ? 11 : 12 }]}>followers</Text>
            </Pressable>
            <Pressable style={styles.stat} onPress={onFollowers} accessibilityRole="button" accessibilityLabel="Following">
              <Text style={[styles.statValue, { color: theme.text }]}>{followingCount}</Text>
              <Text style={[styles.statLabel, { color: theme.textMuted, fontSize: small ? 11 : 12 }]}>following</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.bioBlock}>
          <Text style={[styles.name, { color: theme.text, fontSize: small ? 13 : 14 }]}>{account.displayName}</Text>
          {account.bio ? (
            <Text style={[styles.bio, { color: theme.text, fontSize: small ? 13 : 14 }]}>{account.bio}</Text>
          ) : null}
          {link ? (
            <Pressable
              onPress={() => Linking.openURL(link.url).catch(() => show('Could not open the link'))}
              accessibilityRole="link"
              accessibilityLabel={link.title}>
              <Text style={[styles.link, { color: theme.accent }]}>{link.title}</Text>
            </Pressable>
          ) : null}
        </View>

        {/* The single action: Follow, then Requested. */}
        <Animated.View style={{ opacity: buttonFade }}>
          <Pressable
            onPress={onFollow}
            style={[
              styles.followButton,
              isRequested
                ? { backgroundColor: theme.surface, borderColor: theme.border }
                : { backgroundColor: theme.accent, borderColor: theme.accent },
            ]}
            accessibilityRole="button"
            accessibilityLabel={isRequested ? 'Requested, manage request' : `Follow ${account.username}`}>
            <Text style={[styles.followText, { color: isRequested ? theme.text : '#FFFFFF' }]}>
              {isRequested ? 'Requested' : 'Follow'}
            </Text>
          </Pressable>
        </Animated.View>

        {/* The lock block replaces tabs, highlights and the grid. */}
        <View style={styles.lockBlock}>
          <View style={[styles.lockCircle, { borderColor: theme.border }]}>
            <Ionicons name="lock-closed-outline" size={38} color={theme.textMuted} />
          </View>
          <Text style={[styles.lockTitle, { color: theme.text, fontSize: small ? 15 : 16 }]}>{LOCKED_TITLE}</Text>
          <Text style={[styles.lockText, { color: theme.textMuted, fontSize: small ? 13 : 14 }]}>{LOCKED_BODY}</Text>
          <Pressable
            onPress={onFollow}
            style={[
              styles.followButton,
              styles.followWide,
              isRequested
                ? { backgroundColor: theme.surface, borderColor: theme.border }
                : { backgroundColor: theme.accent, borderColor: theme.accent },
            ]}
            accessibilityRole="button">
            <Text style={[styles.followText, { color: isRequested ? theme.text : '#FFFFFF' }]}>
              {isRequested ? 'Requested' : 'Follow'}
            </Text>
          </Pressable>
        </View>

        {isMe ? (
          <Text style={[styles.owner, { color: theme.textMuted }]}>This is your account.</Text>
        ) : null}
      </View>

      {/* Requested: cancel the request or look around the profile header. */}
      <Sheet visible={cancelOpen} onClose={() => setCancelOpen(false)} title={isRequested ? 'Requested' : undefined}>
        <ListRow
          title="Cancel request"
          subtitle="They will not be told, and the button goes back to Follow"
          icon="close-circle-outline"
          destructive
          onPress={() => {
            void cancelRequest(account.username);
            setCancelOpen(false);
            show('Follow request cancelled');
          }}
        />
        <ListRow
          title="View profile"
          subtitle="Name, bio and link are public"
          icon="person-outline"
          onPress={() => setCancelOpen(false)}
        />
        <ListRow title="Close" onPress={() => setCancelOpen(false)} />
      </Sheet>

      <Notice message={notice} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  page: { flex: 1, width: '100%', alignSelf: 'center' },
  pageWide: { maxWidth: 600 },
  topBar: { flexDirection: 'row', alignItems: 'center', minHeight: 52, gap: 2 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0 },
  title: { fontSize: 18, fontWeight: '700', maxWidth: '85%' },
  body: { flex: 1 },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 22, paddingTop: 10, paddingBottom: 14 },
  avatarWrap: { position: 'relative' },
  lockBadge: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stats: { flex: 1, flexDirection: 'row', justifyContent: 'space-around' },
  stat: { alignItems: 'center', minWidth: 62, paddingVertical: 4 },
  statValue: { fontSize: 17, fontWeight: '700' },
  statLabel: { fontSize: 12, marginTop: 1 },
  bioBlock: { gap: 3, paddingBottom: 14 },
  name: { fontSize: 14, fontWeight: '700' },
  bio: { fontSize: 14, lineHeight: 19 },
  link: { fontSize: 14, fontWeight: '600' },
  followButton: {
    minHeight: 32,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  followWide: { alignSelf: 'center', minWidth: 140, marginTop: 6 },
  followText: { fontSize: 14, fontWeight: '700' },
  lockBlock: { alignItems: 'center', paddingTop: 46, gap: 8 },
  lockCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockTitle: { fontSize: 16, fontWeight: '700', marginTop: 4, textAlign: 'center' },
  lockText: { fontSize: 14, textAlign: 'center', lineHeight: 19 },
  owner: { fontSize: 12, textAlign: 'center', paddingTop: 18 },
});
