import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import { reasonLabel } from '@/data/mockSuggested';
import { WEB_ASIDE_WIDTH } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { useSuggestedStore } from '@/store/suggestedStore';
import { go } from '@/utils/navigation';

/** Uses the same real, account-scoped suggestions and follow action as Home. */
export function WebHomeAside() {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const profile = useProfileStore((state) => state.users[state.me]);
  const following = useProfileStore((state) => state.following[state.me]);
  const suggested = useSuggestedStore((state) => state.suggested);
  const loadedFor = useSuggestedStore((state) => state.loadedFor);
  const loadedForId = useSuggestedStore((state) => state.loadedForId);
  const preferences = useSuggestedStore((state) => state.preferences);
  const [busy, setBusy] = useState<string[]>([]);
  const [error, setError] = useState('');
  const followed = new Set((following ?? []).map((name) => name.toLowerCase()));
  const rows = preferences.showInFeed && me && profile?.id && loadedFor === me && loadedForId === profile.id
    ? suggested.filter((user) => user.username.toLowerCase() !== me.toLowerCase() && !followed.has(user.username.toLowerCase()) && !user.isFollowing && !user.isRequested && (preferences.useContacts || user.reason !== 'contacts') && (preferences.useLocation || !user.nearby)).slice(0, 5)
    : [];

  const follow = async (username: string) => {
    if (busy.includes(username)) return;
    setBusy((current) => [...current, username]);
    setError('');
    try {
      const result = await useSuggestedStore.getState().followFromFeed(username);
      if (result === 'failed') setError('Could not follow. Please try again.');
    } catch {
      setError('Could not follow. Please try again.');
    } finally {
      setBusy((current) => current.filter((name) => name !== username));
    }
  };

  return (
    <View style={styles.aside}>
      {profile?.id ? (
        <Pressable onPress={() => go('/profile')} accessibilityRole="button" accessibilityLabel="Open your profile" style={styles.account}>
          <EsogramAvatar imageUrl={profile.avatar} username={me} size={48} />
          <View style={styles.personText}>
            <Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>{me}</Text>
            <Text numberOfLines={1} style={[styles.secondary, { color: theme.textMuted }]}>{profile.displayName}</Text>
          </View>
        </Pressable>
      ) : null}
      {rows.length ? (
        <>
          <View style={styles.heading}>
            <Text style={[styles.headingText, { color: theme.textMuted }]}>Suggested for you</Text>
            <Pressable onPress={() => go('/explore/people')} accessibilityRole="button" accessibilityLabel="See all suggested people" style={styles.action}>
              <Text style={[styles.actionText, { color: theme.text }]}>See all</Text>
            </Pressable>
          </View>
          {error ? <Text accessibilityRole="alert" style={[styles.secondary, { color: theme.danger }]}>{error}</Text> : null}
          {rows.map((user) => (
            <View key={user.id} style={styles.row}>
              <Pressable onPress={() => go(`/profile/${encodeURIComponent(user.username)}`)} accessibilityRole="button" accessibilityLabel={`Open ${user.username}'s profile`} style={styles.person}>
                <EsogramAvatar imageUrl={user.avatarUrl} username={user.username} size={38} />
                <View style={styles.personText}>
                  <Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>{user.username}</Text>
                  <Text numberOfLines={1} style={[styles.secondary, { color: theme.textMuted }]}>{reasonLabel(user)}</Text>
                </View>
              </Pressable>
              <Pressable onPress={() => void follow(user.username)} disabled={busy.includes(user.username)} accessibilityRole="button" accessibilityLabel={`Follow ${user.username}`} style={styles.action}>
                <Text style={[styles.actionText, { color: theme.accent }]}>{busy.includes(user.username) ? 'Following…' : 'Follow'}</Text>
              </Pressable>
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  aside: { width: WEB_ASIDE_WIDTH, paddingTop: 28, paddingHorizontal: 12 },
  account: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, marginBottom: 16 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  headingText: { fontSize: 14, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0, minHeight: 48 },
  personText: { flex: 1, minWidth: 0 },
  name: { fontSize: 14, fontWeight: '700' },
  secondary: { fontSize: 12, marginTop: 3 },
  action: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 4 },
  actionText: { fontSize: 12, fontWeight: '700' },
});
