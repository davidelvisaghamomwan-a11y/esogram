import { useCallback, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { ApiError, fetchProfile, fetchUserPosts, setFollowing, signOut } from '@/lib/api';
import { Avatar } from '@/components/Avatar';
import { PostGrid } from '@/components/PostGrid';

function Stat({ value, label }) {
  const theme = useTheme();
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color: theme.text }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: theme.textMuted }]}>{label}</Text>
    </View>
  );
}

export default function ProfileScreen() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const { t } = useLanguage();
  const theme = useTheme();
  const { gutter, width } = useLayout();
  const username = typeof params.user === 'string' ? params.user : undefined;

  const [profile, setProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followers, setFollowers] = useState(0);
  const [loadError, setLoadError] = useState('');

  // Reload on focus so an edit made on the Edit profile screen shows here.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      Promise.all([fetchProfile(username), fetchUserPosts(username).catch(() => [])])
        .then(([nextProfile, nextPosts]) => {
          if (!active) return;
          setLoadError('');
          setProfile(nextProfile);
          setPosts(nextPosts);
          setIsFollowing(nextProfile.isFollowing);
          setFollowers(nextProfile.followers);
          setLoading(false);
        })
        .catch((error) => {
          if (active) {
            setLoadError(error?.message || 'Your profile could not be loaded.');
            setLoading(false);
          }
        });
      return () => {
        active = false;
      };
    }, [username])
  );

  const handleFollow = async () => {
    if (!profile || profile.isMe) return;
    const next = !isFollowing;
    setIsFollowing(next);
    setFollowers((count) => Math.max(0, count + (next ? 1 : -1)));
    try {
      await setFollowing(profile.id, next);
    } catch (error) {
      setIsFollowing(!next);
      setFollowers(profile.followers);
      if (error instanceof ApiError && error.code === 'follow_request_required') {
        Alert.alert('Private account', 'This account is private. Follow requests are not available yet.');
      }
    }
  };

  // Firebase ends the session in lib/api.ts signOut; the Worker has nothing to
  // revoke. Then the app returns to the login screen.
  const handleSignOut = async () => {
    try {
      await signOut();
    } finally {
      router.replace('/');
    }
  };

  const header = (
    <View>
      <View style={[styles.header, { paddingHorizontal: gutter }]}>
        <Pressable
          onPress={() => router.back()}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Image
            source={require('@/assets/images/arrow-left.png')}
            style={[styles.headerIcon, { tintColor: theme.text }]}
          />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
          {profile ? `@${profile.username}` : 'Profile'}
        </Text>
        <Pressable style={styles.iconButton} accessibilityRole="button" accessibilityLabel="More">
          <Image
            source={require('@/assets/images/dots.png')}
            style={[styles.headerIcon, { tintColor: theme.text }]}
          />
        </Pressable>
      </View>

      {profile ? (
        <View style={[styles.body, { paddingHorizontal: gutter }]}>
          <View style={styles.identityRow}>
            <View style={[styles.avatarRing, { borderColor: theme.accent }]}>
              <Avatar source={profile.avatar} name={profile.username} size={width < 380 ? 76 : 86} />
            </View>
            <View style={styles.statsRow}>
              <Stat value={profile.posts} label={t.profile.posts} />
              <Stat value={followers} label={t.profile.followers} />
              <Stat value={profile.following} label={t.profile.following} />
            </View>
          </View>

          <Text style={[styles.displayName, { color: theme.text }]}>{profile.displayName || profile.username}</Text>
          <Text style={[styles.handle, { color: theme.textMuted }]}>@{profile.username}</Text>
          {profile.bio ? (
            <Text style={[styles.bio, { color: theme.text }]}>{profile.bio}</Text>
          ) : null}
          {profile.website ? (
            <Text style={[styles.website, { color: theme.accent }]}>{profile.website}</Text>
          ) : null}

          <View style={styles.actions}>
            <Pressable
              onPress={profile.isMe ? () => router.push('/edit-profile') : handleFollow}
              accessibilityRole="button"
              style={[
                styles.button,
                {
                  backgroundColor:
                    isFollowing && !profile.isMe ? theme.surface : theme.accent,
                  borderColor: isFollowing && !profile.isMe ? theme.border : theme.accent,
                },
              ]}>
              <Text
                style={[
                  styles.buttonLabel,
                  { color: isFollowing && !profile.isMe ? theme.text : theme.onAccent },
                ]}
                numberOfLines={1}>
                {profile.isMe
                  ? t.profile.edit
                  : isFollowing
                    ? t.profile.followingLabel
                    : t.profile.follow}
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.button,
                styles.secondaryButton,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}>
              <Text style={[styles.buttonLabel, { color: theme.text }]} numberOfLines={1}>
                {t.profile.message}
              </Text>
            </Pressable>
          </View>

          {profile.isMe ? (
            <Pressable onPress={() => router.push('/creator-studio')} accessibilityRole="button"
              style={[styles.button, { marginTop: 10, backgroundColor: theme.surface, borderColor: theme.accent }]}>
              <Text style={[styles.buttonLabel, { color: theme.accent }]}>📊  Creator Studio</Text>
            </Pressable>
          ) : null}

          {profile.isMe && profile.email?.toLowerCase() === 'davidelvisaghamomwan@gmail.com' ? (
            <Pressable
              onPress={() => router.push('/moderator')}
              accessibilityRole="button"
              style={[styles.button, { marginTop: 10, backgroundColor: theme.surface, borderColor: theme.accent }]}>
              <Text style={[styles.buttonLabel, { color: theme.accent }]}>🛡  Moderator Center</Text>
            </Pressable>
          ) : null}

          {profile.isMe ? (
            <Pressable
              onPress={handleSignOut}
              accessibilityRole="button"
              style={[
                styles.button,
                styles.signOutButton,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}>
              <Text style={[styles.buttonLabel, { color: theme.danger }]}>
                {t.profile.signOut}
              </Text>
            </Pressable>
          ) : null}

          {profile.isMe ? (
            <View
              style={[
                styles.appearance,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}>
              <Text style={[styles.appearanceLabel, { color: theme.textMuted }]}>
                {t.profile.appearance}
              </Text>
              <View style={styles.segments}>
                {['system', 'light', 'dark'].map((mode) => {
                  const selected = theme.mode === mode;
                  return (
                    <Pressable
                      key={mode}
                      onPress={() => theme.setMode(mode)}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      style={[
                        styles.segment,
                        { backgroundColor: selected ? theme.accent : theme.elevated },
                      ]}>
                      <Text
                        style={[
                          styles.segmentLabel,
                          { color: selected ? theme.onAccent : theme.text },
                        ]}
                        numberOfLines={1}>
                        {t.profile[mode]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          <View style={[styles.postsHeading, { borderTopColor: theme.border }]}>
            <Text style={[styles.postsIcon, { color: theme.text }]}>▦</Text>
            <Text style={[styles.postsHeadingText, { color: theme.text }]}>{t.profile.posts.toUpperCase()}</Text>
          </View>
        </View>
      ) : !loading ? (
        <View style={[styles.body, { paddingHorizontal: gutter, paddingTop: 28 }]}>
          <Text style={[styles.displayName, { color: theme.text }]}>Profile unavailable</Text>
          <Text style={[styles.bio, { color: theme.textMuted, marginTop: 8 }]}>
            {loadError || 'Your Esogram profile could not be loaded. Your signed-in account has not been removed.'}
          </Text>
          <Pressable
            onPress={() => router.replace('/')}
            accessibilityRole="button"
            style={[styles.button, { marginTop: 18, backgroundColor: theme.accent, borderColor: theme.accent }]}>
            <Text style={[styles.buttonLabel, { color: theme.onAccent }]}>Return to sign in and restore profile</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <PostGrid
        tiles={posts}
        header={header}
        onPressTile={(tile) =>
          router.push(`/comments?postId=${encodeURIComponent(tile.id)}`)
        }
        empty={
          loading ? <ActivityIndicator style={styles.loading} color={theme.textMuted} /> : null
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 6,
    gap: 6,
  },
  iconButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIcon: {
    width: 22,
    height: 22,
    resizeMode: 'contain',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
  },
  body: {
    paddingBottom: 4,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 102,
    gap: 14,
  },
  avatarRing: { width: 96, height: 96, borderRadius: 48, borderWidth: 2, alignItems: 'center', justifyContent: 'center', padding: 3 },
  handle: { fontSize: 12, marginTop: 2 },
  statsRow: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  stat: {
    alignItems: 'center',
    flexShrink: 1,
    paddingHorizontal: 4,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '800',
  },
  statLabel: {
    fontSize: 12,
    textAlign: 'center',
  },
  displayName: {
    marginTop: 12,
    fontWeight: '800',
    fontSize: 15,
  },
  bio: {
    marginTop: 2,
    fontSize: 13,
    lineHeight: 19,
  },
  website: {
    marginTop: 2,
    fontSize: 13,
  },
  actions: {
    flexDirection: 'row',
    marginTop: 12,
    gap: 8,
    flexWrap: 'wrap',
  },
  button: {
    flex: 1,
    minWidth: 120,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButton: {},
  signOutButton: {
    marginTop: 8,
    flexBasis: '100%',
  },
  buttonLabel: {
    fontWeight: '700',
    fontSize: 13,
  },
  appearance: {
    marginTop: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    padding: 10,
  },
  appearanceLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
  },
  segments: {
    flexDirection: 'row',
    gap: 8,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  segmentLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  postsHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderTopWidth: StyleSheet.hairlineWidth, marginTop: 16, minHeight: 46, gap: 7 },
  postsIcon: { fontSize: 22 },
  postsHeadingText: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  loading: {
    marginTop: 40,
  },
});
