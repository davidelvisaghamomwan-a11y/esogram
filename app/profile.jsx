import { useCallback, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { ApiError, fetchProfile, fetchUserPosts, setFollowing, signOut } from '@/lib/api';
import { toImageSource } from '@/lib/feed';
import { PostGrid } from '@/components/PostGrid';

function Stat({ value, label }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export default function ProfileScreen() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const { t } = useLanguage();
  const username = typeof params.user === 'string' ? params.user : undefined;

  const [profile, setProfile] = useState(null);
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followers, setFollowers] = useState(0);

  // Reload on focus so an edit made on the Edit profile screen shows here.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      Promise.all([fetchProfile(username), fetchUserPosts(username)])
        .then(([nextProfile, nextPosts]) => {
          if (!active) return;
          setProfile(nextProfile);
          setPosts(nextPosts);
          setIsFollowing(nextProfile.isFollowing);
          setFollowers(nextProfile.followers);
          setLoading(false);
        })
        .catch(() => {
          if (active) setLoading(false);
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
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Image
            source={require('@/assets/images/arrow-left.png')}
            style={styles.headerIcon}
          />
        </Pressable>
        <Text style={styles.headerTitle}>{profile ? profile.username : ''}</Text>
        <Image source={require('@/assets/images/dots.png')} style={styles.headerIcon} />
      </View>

      {profile ? (
        <View style={styles.body}>
          <View style={styles.identityRow}>
            <Image source={toImageSource(profile.avatar)} style={styles.avatar} />
            <View style={styles.statsRow}>
              <Stat value={profile.posts} label={t.profile.posts} />
              <Stat value={followers} label={t.profile.followers} />
              <Stat value={profile.following} label={t.profile.following} />
            </View>
          </View>

          <Text style={styles.displayName}>{profile.displayName}</Text>
          {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
          {profile.website ? <Text style={styles.website}>{profile.website}</Text> : null}

          <View style={styles.actions}>
            <Pressable
              onPress={profile.isMe ? () => router.push('/edit-profile') : handleFollow}
              accessibilityRole="button"
              style={[
                styles.button,
                isFollowing && !profile.isMe ? styles.secondaryButton : styles.primaryButton,
              ]}>
              <Text
                style={
                  isFollowing && !profile.isMe ? styles.secondaryLabel : styles.primaryLabel
                }>
                {profile.isMe
                  ? t.profile.edit
                  : isFollowing
                    ? t.profile.followingLabel
                    : t.profile.follow}
              </Text>
            </Pressable>
            <Pressable style={[styles.button, styles.secondaryButton]}>
              <Text style={styles.secondaryLabel}>{t.profile.message}</Text>
            </Pressable>
          </View>

          {profile.isMe ? (
            <Pressable
              onPress={handleSignOut}
              accessibilityRole="button"
              style={[styles.button, styles.secondaryButton, styles.signOutButton]}>
              <Text style={styles.secondaryLabel}>{t.profile.signOut}</Text>
            </Pressable>
          ) : null}

          <View style={styles.tabs}>
            <Text style={styles.tabActive}>{t.profile.posts}</Text>
            <Text style={styles.tab}>{t.profile.saved}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#ffffff' }} edges={['top', 'bottom']}>
<View style={styles.screen}>
      <PostGrid
        tiles={posts}
        header={header}
        onPressTile={(tile) =>
          router.push(`/comments?postId=${encodeURIComponent(tile.id)}`)
        }
        empty={
          loading ? <ActivityIndicator style={styles.loading} color="#1877F2" /> : null
        }
      />
    </View>
</SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    paddingBottom: 10,
    paddingHorizontal: 14,
  },
  headerIcon: {
    width: 22,
    height: 22,
    resizeMode: 'contain',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  body: {
    paddingHorizontal: 16,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 86,
    height: 86,
    borderRadius: 43,
    backgroundColor: '#f2f2f2',
  },
  statsRow: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  stat: {
    alignItems: 'center',
  },
  statValue: {
    fontSize: 17,
    fontWeight: '700',
  },
  statLabel: {
    fontSize: 12,
    color: '#666666',
  },
  displayName: {
    marginTop: 10,
    fontWeight: '700',
    fontSize: 14,
  },
  bio: {
    marginTop: 2,
    fontSize: 13,
    color: '#262626',
  },
  website: {
    marginTop: 2,
    fontSize: 13,
    color: '#1877F2',
  },
  actions: {
    flexDirection: 'row',
    marginTop: 12,
    gap: 8,
  },
  button: {
    flex: 1,
    borderRadius: 6,
    paddingVertical: 7,
    alignItems: 'center',
  },
  primaryButton: {
    backgroundColor: '#1877F2',
  },
  primaryLabel: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13,
  },
  secondaryButton: {
    backgroundColor: '#efefef',
  },
  secondaryLabel: {
    color: '#262626',
    fontWeight: '700',
    fontSize: 13,
  },
  signOutButton: {
    marginTop: 8,
  },
  tabs: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#dbdbdb',
    paddingTop: 10,
  },
  tabActive: {
    fontWeight: '700',
    fontSize: 13,
    borderBottomWidth: 1,
    borderBottomColor: '#262626',
    paddingBottom: 4,
  },
  tab: {
    fontSize: 13,
    color: '#8e8e8e',
    paddingBottom: 4,
  },
  loading: {
    marginTop: 40,
  },
});
