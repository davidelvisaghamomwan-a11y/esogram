import { useEffect, useState } from 'react';
import { FlatList, Image, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { apiRequest, fetchSearchSuggestions, searchAll, type SearchUser } from '@/lib/api';
import { toImageSource } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { fonts2026 } from '@/src/theme/fonts2026';

const EMPTY_FOLLOWING: string[] = [];

export function MentionSuggestions({ mentionQuery, visible, onSelectUser }: {
  mentionQuery: string; visible: boolean; onSelectUser: (username: string) => void;
}) {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const following = useProfileStore((state) => state.following[state.me] ?? EMPTY_FOLLOWING);
  const [rows, setRows] = useState<SearchUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [requested, setRequested] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (!visible) { setRows([]); return () => { active = false; }; }
    setLoading(true);
    const timer = setTimeout(() => {
      const query = mentionQuery.trim();
      void (query ? searchAll(query) : fetchSearchSuggestions()).then((data) => {
        if (active) { setRows(data.users.filter((user) => user.username.toLowerCase() !== me.toLowerCase())); setError(''); }
      }).catch(() => { if (active) { setRows([]); setError('Search is unavailable.'); } })
        .finally(() => { if (active) setLoading(false); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [mentionQuery, visible, me]);
  if (!visible) return null;
  const follow = async (person: SearchUser) => {
    if (busy || following.includes(person.username) || requested.includes(person.username)) return;
    setBusy(person.username);
    try {
      const result = await apiRequest<{ following: boolean; requested?: boolean }>(`/api/users/${encodeURIComponent(person.id)}/follow`, { method: 'POST', body: JSON.stringify({ following: true }) }, 20000, false, true);
      if (result.requested) setRequested((list) => [...list, person.username]);
      if (result.following) useProfileStore.setState((state) => ({ following: { ...state.following, [state.me]: [...new Set([...(state.following[state.me] ?? []), person.username])] } }));
    } catch { setError('Could not follow. Try again.'); }
    finally { setBusy(null); }
  };
  return (
    <View style={[styles.card, { backgroundColor: theme.elevated, borderColor: theme.border }]}>
      <Text style={[styles.heading, { color: theme.textMuted }]}>SUGGESTIONS</Text>
      {error ? <Text style={{ color: theme.danger }}>{error}</Text> : null}
      {!loading && !error && !rows.length ? <View style={styles.empty}><Text style={{ color: theme.textMuted }}>No results for @{mentionQuery}</Text><TouchableOpacity accessibilityRole="button" onPress={() => void Share.share({ message: 'Join me on Esogram' }).catch(() => {})}><Text style={{ color: theme.accent }}>Invite</Text></TouchableOpacity></View> : null}
      <FlatList data={rows} keyExtractor={(user) => user.id || user.username} keyboardShouldPersistTaps="always" style={styles.list} nestedScrollEnabled
        renderItem={({ item }) => {
          const photo = toImageSource(item.avatar);
          const label = following.includes(item.username) ? 'Following' : requested.includes(item.username) ? 'Requested' : 'Follow';
          return <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Mention ${item.username}`} onPress={() => onSelectUser(item.username)} style={styles.row}>
            {photo ? <Image source={photo} style={styles.avatar} /> : <View style={[styles.avatar, styles.initial, { backgroundColor: theme.surface }]}><Text style={{ color: theme.text }}>{item.username.slice(0, 1).toUpperCase()}</Text></View>}
            <View style={styles.info}><Text numberOfLines={1} style={[styles.username, { color: theme.text }]}>@{item.username}</Text><Text numberOfLines={1} style={[styles.name, { color: theme.textMuted }]}>{item.displayName}</Text></View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${label} ${item.username}`} disabled={Boolean(busy) || label !== 'Follow'} onPress={(event) => { event.stopPropagation(); void follow(item); }} style={[styles.follow, { borderColor: theme.accent }]}><Text style={[styles.followText, { color: theme.accent }]}>{label}</Text></TouchableOpacity>
          </TouchableOpacity>;
        }} />
    </View>
  );
}
const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 12, elevation: 4 }, heading: { fontFamily: fonts2026.body, fontSize: 13, marginBottom: 6 }, list: { maxHeight: 260 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 }, avatar: { width: 44, height: 44, borderRadius: 22 }, initial: { alignItems: 'center', justifyContent: 'center' }, info: { flex: 1 }, username: { fontFamily: fonts2026.sansBold, fontSize: 18 }, name: { fontFamily: fonts2026.body, fontSize: 14 }, follow: { borderRadius: 6, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6 }, followText: { fontFamily: fonts2026.sansBold, fontSize: 16 }, empty: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 42 },
});
