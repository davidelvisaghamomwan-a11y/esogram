import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { ProfileScreen } from '@/components/profile/ProfileScreen';
import { ProfileBoundary } from '@/components/profile/ProfileBoundary';
import { UserNotFound } from '@/components/profile/UserNotFound';
import { fetchProfile } from '@/lib/api';
import { refreshOtherAvatar } from '@/lib/profileAvatar';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { goBack } from '@/utils/navigation';

/**
 * /profile/:username — another account, or your own handle.
 *
 * Deep links:
 *   esogram://profile/alex_travels
 *   https://esogram.app/profile/alex_travels
 *   esogram://profile/alex_travels?tab=reels
 *
 * The row the screen draws is loaded here first. A username tapped in the feed
 * often belongs to an account this device has not stored yet; the screen then
 * had no row to draw and closed the app. Now the row is fetched, and a profile
 * that cannot be loaded shows "User not found" instead.
 */
export default function ProfileByUsernameScreen() {
  const params = useLocalSearchParams<{ username?: string; user?: string }>();
  const requested = params.username ?? params.user;
  const username = (typeof requested === 'string' && requested.trim()) || '';
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const known = Boolean(username) && Boolean(users[username] || users[username.toLowerCase()] || username === me);
  const [state, setState] = useState<'loading' | 'missing' | 'ready'>('loading');

  useEffect(() => {
    if (!known || !username || username === me) return;
    let alive = true;
    void refreshOtherAvatar(username, () => alive).catch(() => {});
    return () => { alive = false; };
  }, [known, username, me]);

  useEffect(() => {
    if (!username) {
      setState('missing');
      return;
    }
    if (known) {
      setState('ready');
      return;
    }
    let alive = true;
    setState('loading');
    fetchProfile(username)
      .then((profile) => {
        if (!alive) return;
        // The mock profile and a wrong handle must not stand in for this one.
        if (!profile?.username || profile.username.toLowerCase() !== username.toLowerCase()) {
          setState('missing');
          return;
        }
        const current = useProfileStore.getState();
        useProfileStore.setState({
          users: {
            ...current.users,
            [profile.username]: {
              id: profile.id,
              username: profile.username,
              displayName: profile.displayName,
              avatar: typeof profile.avatar === 'string' ? profile.avatar : '',
              bio: profile.bio ?? '',
              website: profile.website ?? null,
              pronouns: profile.pronouns ?? '',
              gender: profile.gender ?? '',
              isPrivate: false,
              isVerified: Boolean(profile.isVerified),
              links: [],
            },
          },
        });
        if (alive) setState('ready');
      })
      .catch(() => {
        if (alive) setState('missing');
      });
    return () => {
      alive = false;
    };
  }, [known, username]);

  if (state === 'missing') {
    return <UserNotFound onBack={() => goBack('/home')} />;
  }
  if (!known || state === 'loading') {
    return (
      <View style={[styles.loading, { backgroundColor: theme.background }]}>
        <ActivityIndicator color={theme.textMuted} />
      </View>
    );
  }

  return (
    <ProfileBoundary>
      <ProfileScreen />
    </ProfileBoundary>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
