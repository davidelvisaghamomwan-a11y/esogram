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
        <View style={styles.account}>
          <Pressable onPress={() => go('/profile')} accessibilityRole="button" accessibilityLabel="Open your profile" style={styles.person}>
            <EsogramAvatar imageUrl={profile.avatar} username={me} size={44} />
            <View style={styles.personText}>
              <Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>{me}</Text>
              <Text numberOfLines={1} style={[styles.secondary, { color: theme.textMuted }]}>{profile.displayName}</Text>
            </View>
          </Pressable>
          <Pressable onPress={() => go('/settings')} accessibilityRole="button" accessibilityLabel="Switch or manage account" style={styles.action}>
            <Text style={[styles.actionText, { color: theme.accent }]}>Switch</Text>
          </Pressable>
        </View>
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
                <EsogramAvatar imageUrl={user.avatarUrl} username={user.username} size={44} />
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
      <View style={styles.footer}>
        <Text style={[styles.footerText, { color: theme.textMuted }]}>
          About · Help · Privacy · Terms
        </Text>
        <Text style={[styles.footerCopy, { color: theme.textMuted }]}>
          © 2026 ESOGRAM
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  aside: { width: WEB_ASIDE_WIDTH, paddingTop: 32, paddingHorizontal: 16 },
  account: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, marginBottom: 20 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  headingText: { fontSize: 14, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 56, marginVertical: 2 },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0, minHeight: 48 },
  personText: { flex: 1, minWidth: 0 },
  name: { fontSize: 14, fontWeight: '600' },
  secondary: { fontSize: 12, marginTop: 2 },
  action: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 4 },
  actionText: { fontSize: 12, fontWeight: '600' },
  footer: { marginTop: 28, gap: 12 },
  footerText: { fontSize: 12, lineHeight: 16, opacity: 0.7 },
  footerCopy: { fontSize: 11, letterSpacing: 0.3, opacity: 0.6 },
});
