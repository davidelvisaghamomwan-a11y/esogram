import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { ProfileScreen } from '@/components/profile/ProfileScreen';
import { ProfileBoundary } from '@/components/profile/ProfileBoundary';
import { UserNotFound } from '@/components/profile/UserNotFound';
import { aiCharacters } from '@/lib/aiCharactersApi';
import { fetchProfile } from '@/lib/api';
import { refreshOtherAvatar } from '@/lib/profileAvatar';
import {
  peekCachedCharacterProfile,
  peekCachedProfile,
  peekCachedSummary,
  readCachedCharacterProfile,
  readCachedProfile,
  readCachedSummary,
  writeCachedSummary,
} from '@/lib/profileCache';
import { profileUserFromApi, profileUserFromCharacter, sameProfileHandle } from '@/lib/profileFast';
import { useTheme } from '@/lib/theme';
import type { ProfileUser } from '@/lib/profileData';
import { useProfileStore } from '@/store/profileStore';
import { goBack } from '@/utils/navigation';

/**
 * /profile/:username — another account, your own handle, or an AI character.
 *
 * Fast path: the row is read from the profile cache (or the AI character
 * directory) and written to the store at once, so the avatar, name and bio
 * draw on the first frame with no spinner. A fresh profile is then fetched in
 * the background and replaces the cached row when it arrives.
 */

function currentUser(username: string): ProfileUser | undefined {
  const users = useProfileStore.getState().users;
  return users[username] ?? users[username.toLowerCase()];
}

function seedUser(user: ProfileUser): void {
  const current = useProfileStore.getState();
  if (current.users[user.username]) return;
  useProfileStore.setState({ users: { ...current.users, [user.username]: user } });
}

function cachedProfileRow(username: string, me: string): ProfileUser | null {
  return (
    peekCachedSummary(me, username) ??
    peekCachedProfile(me, username)?.profile ??
    peekCachedCharacterProfile(username)
  );
}

function initialProfileState(username: string, me: string): 'loading' | 'missing' | 'ready' {
  if (!username) return 'missing';
  if (sameProfileHandle(username, me)) return 'ready';
  if (currentUser(username)) return 'ready';
  const cached = cachedProfileRow(username, me);
  if (cached) {
    seedUser(cached);
    return 'ready';
  }
  return 'loading';
}

export default function ProfileByUsernameScreen() {
  const params = useLocalSearchParams<{ username?: string; user?: string }>();
  const requested = params.username ?? params.user;
  const username = (typeof requested === 'string' && requested.trim()) || '';
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const known = Boolean(username) && Boolean(users[username] || users[username.toLowerCase()] || username === me);
  const [state, setState] = useState<'loading' | 'missing' | 'ready'>(() =>
    initialProfileState(username, useProfileStore.getState().me)
  );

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
    let alive = true;
    const viewer = useProfileStore.getState().me;
    // 1. Instant paint from memory (or seed synchronously from the AI directory).
    const cached = cachedProfileRow(username, viewer);
    if (cached) {
      seedUser(cached);
      setState('ready');
    } else if (currentUser(username)) {
      setState('ready');
    } else {
      setState('loading');
    }

    // 2. If memory was cold, read the small disk copies. These resolve before
    //    the network call and paint the header without a spinner.
    if (!cached && !currentUser(username)) {
      void readCachedSummary(viewer, username)
        .then((user) => {
          if (!alive || !user) return;
          seedUser(user);
          setState('ready');
        })
        .catch(() => {});
      void readCachedProfile(viewer, username)
        .then((page) => {
          if (!alive || !page?.profile) return;
          seedUser(page.profile);
          setState('ready');
        })
        .catch(() => {});
      void readCachedCharacterProfile(username)
        .then((user) => {
          if (!alive || !user) return;
          seedUser(user);
          setState('ready');
        })
        .catch(() => {});
    }

    // 3. Background refresh: never blocks the cached screen.
    const refresh = async () => {
      try {
        const profile = await fetchProfile(username);
        if (!alive) return;
        // The mock profile and a wrong handle must not stand in for this one.
        if (!profile?.username || !sameProfileHandle(profile.username, username)) {
          if (!cached && !currentUser(username)) setState('missing');
          return;
        }
        const user = profileUserFromApi(profile);
        seedUser(user);
        const current = useProfileStore.getState();
        if (current.users[user.username]) {
          useProfileStore.setState({ users: { ...current.users, [user.username]: { ...current.users[user.username], ...user } } });
        }
        void writeCachedSummary(viewer, user.username, user);
        setState('ready');
      } catch {
        // The normal user row may not exist yet for a new AI character: read
        // the public character directory instead.
        try {
          const { character } = await aiCharacters.profile(username);
          if (!alive) return;
          const user = profileUserFromCharacter(character);
          seedUser(user);
          void writeCachedSummary(viewer, user.username, user);
          setState('ready');
        } catch {
          if (alive && !cached && !currentUser(username)) setState('missing');
        }
      }
    };
    void refresh();

    return () => {
      alive = false;
    };
  }, [username]);

  if (state === 'missing') {
    return <UserNotFound onBack={() => goBack('/home')} />;
  }
  if (state === 'loading') {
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
