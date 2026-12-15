import { useEffect, useState } from 'react';
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { apiRequest } from '@/lib/api';
import { useTheme } from '@/lib/theme';
import { fonts2026 } from '@/src/theme/fonts2026';

type Suggestion = { name: string; postsCount: number };
export function HashtagSuggestions({ query, visible, onSelect }: { query: string; visible: boolean; onSelect: (tag: string) => void }) {
  const theme = useTheme();
  const [items, setItems] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    if (!visible) { setItems([]); return () => { active = false; }; }
    setLoading(true);
    const timer = setTimeout(() => {
      void apiRequest<{ hashtags: Suggestion[] }>(`/api/hashtags/suggestions?q=${encodeURIComponent(query)}`).then((result) => {
        if (active) { setItems(result.hashtags ?? []); setError(''); }
      }).catch(() => { if (active) { setItems([]); setError('Hashtag search is unavailable.'); } })
        .finally(() => { if (active) setLoading(false); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [query, visible]);
  if (!visible) return null;
  return (
    <View style={[styles.card, { backgroundColor: theme.elevated, borderColor: theme.border }]}>
      <Text style={[styles.heading, { color: theme.textMuted }]}>SUGGESTIONS</Text>
      {error ? <Text style={{ color: theme.danger }}>{error}</Text> : !loading && !items.length ? <Text style={{ color: theme.textMuted }}>No matching hashtags yet.</Text> : null}
      <FlatList data={items} keyExtractor={(item) => item.name} style={styles.list} keyboardShouldPersistTaps="always" nestedScrollEnabled
        renderItem={({ item }) => <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Add hashtag ${item.name}`} onPress={() => onSelect(item.name)} style={styles.row}>
          <Text style={[styles.icon, { color: theme.textMuted }]}>#</Text><Text style={[styles.tag, { color: theme.accent }]}>#{item.name}</Text><Text style={[styles.count, { color: theme.textMuted }]}> · {item.postsCount.toLocaleString()} posts</Text>
        </TouchableOpacity>} />
    </View>
  );
}
const styles = StyleSheet.create({ card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 12, elevation: 4 }, heading: { fontFamily: fonts2026.body, fontSize: 13, marginBottom: 6 }, list: { maxHeight: 260 }, row: { flexDirection: 'row', alignItems: 'center', minHeight: 42 }, icon: { fontSize: 22, marginRight: 12 }, tag: { fontFamily: fonts2026.sansBold, fontSize: 16 }, count: { fontFamily: fonts2026.body, fontSize: 13 } });
