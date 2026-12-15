import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { RecentSearchRow } from '@/components/RecentSearchRow';
import { useTheme } from '@/lib/theme';
import type { RecentSearch } from '@/types/RecentSearch';
import { fonts2026 } from '@/src/theme/fonts2026';

type Entry = { key: string; title: string } | { key: string; item: RecentSearch };
export function RecentSearchesList({ rows, following, onOpen, onRemove, onClear }: { rows: RecentSearch[]; following: string[]; onOpen: (row: RecentSearch) => void; onRemove: (row: RecentSearch) => void; onClear: () => void }) {
  const theme = useTheme();
  const people = rows.filter((row) => row.type === 'person');
  const tags = rows.filter((row) => row.type === 'hashtag');
  const places = rows.filter((row) => row.type === 'place');
  const entries: Entry[] = [
    ...(people.length ? [{ key:'people', title:'PEOPLE' }, ...people.map((item) => ({ key:`person:${item.id}`, item }))] : []),
    ...(tags.length ? [{ key:'hashtags', title:'HASHTAGS' }, ...tags.map((item) => ({ key:`hashtag:${item.id}`, item }))] : []),
    ...(places.length ? [{ key:'places', title:'PLACES' }, ...places.map((item) => ({ key:`place:${item.id}`, item }))] : []),
  ];
  return <FlatList data={entries} keyExtractor={(entry) => entry.key} keyboardShouldPersistTaps="handled" ListHeaderComponent={<View style={styles.header}><Text style={[styles.heading, { color: theme.text }]}>Recent</Text>{rows.length ? <TouchableOpacity onPress={onClear} accessibilityRole="button"><Text style={[styles.clear, { color: theme.accent }]}>Clear All</Text></TouchableOpacity> : null}</View>} ListEmptyComponent={<Text style={[styles.empty, { color: theme.textMuted }]}>No recent searches yet</Text>} renderItem={({ item }) => 'item' in item ? <RecentSearchRow item={item.item} following={following.includes(item.item.username ?? '')} onOpen={() => onOpen(item.item)} onRemove={() => onRemove(item.item)} /> : <Text style={[styles.section, { color: theme.textMuted }]}>{item.title}</Text>} />;
}
const styles = StyleSheet.create({ header: { flexDirection:'row', justifyContent:'space-between', alignItems:'center', padding:16 }, heading: { fontFamily:fonts2026.sansBold, fontSize:22 }, clear: { fontFamily:fonts2026.sansBold, fontSize:16 }, empty: { fontFamily:fonts2026.body, color:'#777', paddingHorizontal:16 }, section: { fontFamily:fonts2026.body, fontSize:14, paddingHorizontal:16, paddingTop:12, paddingBottom:4 } });
