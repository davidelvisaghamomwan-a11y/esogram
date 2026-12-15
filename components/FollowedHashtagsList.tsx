import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import type { FollowedHashtag } from '@/types/FollowedHashtag';
import { go } from '@/utils/navigation';
import { fonts2026 } from '@/src/theme/fonts2026';

export function FollowedHashtagsList({ items }: { items: FollowedHashtag[] }) {
  const theme = useTheme();
  return <View style={styles.wrap}>
    <View style={styles.heading}><Text style={[styles.title, { color: theme.text }]}>Followed hashtags</Text><TouchableOpacity accessibilityRole="button" onPress={() => go('/explore/followed-hashtags')}><Text style={{ color: theme.accent }}>See all</Text></TouchableOpacity></View>
    <FlatList horizontal data={items} keyExtractor={(item) => item.name} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.list}
      renderItem={({ item }) => <TouchableOpacity accessibilityRole="button" onPress={() => go(`/explore/tags/${encodeURIComponent(item.name)}`)} style={[styles.pill, { backgroundColor: theme.surface }]}><Text style={[styles.name, { color: theme.text }]}>#{item.name}</Text><Text style={{ color: theme.textMuted }}>{item.isMuted ? 'Muted' : '✓ Following'}</Text></TouchableOpacity>} />
  </View>;
}
const styles = StyleSheet.create({ wrap: { paddingVertical: 14, gap: 10 }, heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 }, title: { fontFamily: fonts2026.sansBold, fontSize: 20 }, list: { gap: 8, paddingHorizontal: 16 }, pill: { borderRadius: 12, padding: 12, minWidth: 110 }, name: { fontFamily: fonts2026.sansBold, fontSize: 16 } });
