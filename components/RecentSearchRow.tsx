import { Image, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as TouchableOpacity } from '@/components/SmartPressable';
import { toImageSource } from '@/lib/feed';
import { useTheme } from '@/lib/theme';
import type { RecentSearch } from '@/types/RecentSearch';
import { Ionicons } from '@expo/vector-icons';
import { fonts2026 } from '@/src/theme/fonts2026';

export function RecentSearchRow({ item, following, onOpen, onRemove }: { item: RecentSearch; following?: boolean; onOpen: () => void; onRemove?: () => void }) {
  const theme = useTheme();
  const source = item.photoUrl ? toImageSource(item.photoUrl) : undefined;
  return <View style={styles.row}><TouchableOpacity style={styles.main} onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Open ${item.name}`}>
    {item.type === 'person' && source ? <Image source={source} style={styles.avatar} /> : <View style={[styles.avatar, { backgroundColor: theme.surface, borderRadius: item.type === 'hashtag' ? 8 : 28 }]}>{item.type === 'place' ? <Ionicons name="location-outline" size={24} color={theme.textMuted} /> : <Text style={[styles.icon, { color: theme.textMuted }]}>{item.type === 'hashtag' ? '#' : (item.username ?? item.name).slice(0, 1).toUpperCase()}</Text>}</View>}
    <View style={styles.body}><Text numberOfLines={1} style={[styles.title, { color: theme.text }]}>{item.type === 'hashtag' ? `#${item.hashtagName ?? item.name}` : item.username ?? item.name}</Text>{item.type === 'person' ? <Text numberOfLines={1} style={[styles.subtitle, { color: theme.textMuted }]}>{item.name}{following ? ' · Following' : ''}</Text> : null}</View>
  </TouchableOpacity>{onRemove ? <TouchableOpacity onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Remove ${item.name} from recent searches`} style={[styles.remove, { backgroundColor: theme.surface }]}><Text style={[styles.close, { color: theme.text }]}>×</Text></TouchableOpacity> : null}</View>;
}
const styles = StyleSheet.create({ row: { flexDirection:'row', alignItems:'center', gap:12, paddingHorizontal:16, paddingVertical:10 }, main: { flex:1, flexDirection:'row', alignItems:'center', gap:14 }, avatar: { width:54, height:54, borderRadius:27, alignItems:'center', justifyContent:'center' }, icon: { fontSize:26, fontFamily:fonts2026.sansBold }, body: { flex:1 }, title: { fontFamily:fonts2026.sansBold, fontSize:18 }, subtitle: { fontFamily:fonts2026.body, fontSize:14 }, remove: { width:36, height:36, borderRadius:18, alignItems:'center', justifyContent:'center' }, close: { fontFamily:fonts2026.sansBold, fontSize:24, lineHeight:30 } });
