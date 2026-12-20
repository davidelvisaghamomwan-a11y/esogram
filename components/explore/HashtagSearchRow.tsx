import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { SmartPressable as TouchableOpacity } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import type { HashtagSearchResult } from '@/types/HashtagSearchResult';
import { fonts2026 } from '@/src/theme/fonts2026';

function formatCount(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(count);
}

export function HashtagSearchRow({ result, onPress }: {
  result: HashtagSearchResult;
  onPress: (name: string) => void;
}) {
  const theme = useTheme();
  const name = result.name.replace(/^#/, '');
  const subtitle = [`${formatCount(result.postsCount)} ${result.postsCount === 1 ? 'post' : 'posts'}`, ...result.categories].join(' · ');
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`#${name}, ${subtitle}`}
      onPress={() => onPress(name)}
      style={styles.row}>
      <View style={[styles.icon, { backgroundColor: theme.input }]}>
        <Text style={[styles.hash, { color: theme.textMuted }, styles.bold]}>#</Text>
      </View>
      <View style={styles.details}>
        <Text numberOfLines={1} style={[styles.name, { color: theme.text }, styles.bold]}>#{name}</Text>
        <Text numberOfLines={2} style={[styles.subtitle, { color: theme.textMuted }, styles.regular]}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={22} color={theme.textMuted} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  bold: { fontFamily: fonts2026.sansBold },
  regular: { fontFamily: fonts2026.body },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 72, gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  icon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  hash: { fontSize: 27 },
  details: { flex: 1, minWidth: 0 },
  name: { fontSize: 18 },
  subtitle: { fontSize: 14 },
});
