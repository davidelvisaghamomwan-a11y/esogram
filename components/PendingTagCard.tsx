import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { toImageSource } from '@/lib/feed';
import { tagAge, type TagApprovalItem } from '@/types/TagApproval';
import { fonts2026 } from '@/src/theme/fonts2026';

export function PendingTagCard({ item, fontsReady, onPress }: {
  item: TagApprovalItem;
  fontsReady: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const age = tagAge(item.createdAt);
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`Review tag from @${item.username}`}
      onPress={onPress}
      style={[styles.card, { borderColor: theme.border, backgroundColor: theme.elevated }]}>
      <View style={[styles.avatar, { backgroundColor: theme.surface }]}>
        {item.avatarUrl ? <Image source={toImageSource(item.avatarUrl)} style={styles.photo} /> : (
          <Text style={{ color: theme.text }}>{item.username.slice(0, 1).toUpperCase()}</Text>
        )}
        <View style={[styles.lock, { backgroundColor: theme.elevated }]} accessible={false}>
          <Text style={styles.lockIcon}>🔒</Text>
        </View>
      </View>
      <View style={styles.copy}>
        <Text style={[styles.title, fontsReady && styles.boldFont, { color: theme.text }]}>
          @{item.username}{age ? ` · ${age}` : ''}
        </Text>
        {item.caption ? <Text numberOfLines={2} style={[styles.caption, fontsReady && styles.regularFont, { color: theme.text }]}>{item.caption}</Text> : null}
        <Text numberOfLines={2} style={[styles.meta, fontsReady && styles.regularFont, { color: theme.textMuted }]}>
          Hidden until approved{item.location ? ` · ${item.location}` : ''}
        </Text>
      </View>
      <Text accessible={false} style={[styles.chevron, { color: theme.textMuted }]}>›</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, padding: 12, minHeight: 88 },
  avatar: { width: 52, height: 52, borderRadius: 26, justifyContent: 'center', alignItems: 'center' },
  photo: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%', borderRadius: 26 },
  lock: { position: 'absolute', right: -2, bottom: -2, borderRadius: 8, padding: 2 },
  lockIcon: { fontSize: 11 },
  copy: { flex: 1, gap: 3 },
  title: { fontSize: 18, fontWeight: '700' },
  caption: { fontSize: 15 },
  meta: { fontSize: 14 },
  chevron: { fontSize: 30 },
  boldFont: { fontFamily: fonts2026.sansBold, fontWeight: 'normal' },
  regularFont: { fontFamily: fonts2026.body },
});
