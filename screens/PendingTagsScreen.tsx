import type { ReactElement } from 'react';
import { fonts2026 } from '@/src/theme/fonts2026';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { PendingTagCard } from '@/components/PendingTagCard';
import { TagApprovalButtons } from '@/components/TagApprovalButtons';
import { useTheme } from '@/lib/theme';
import type { TagApprovalItem, TagDecision } from '@/types/TagApproval';

export function PendingTagsScreen({
  items, header, fontsReady, loading, busy, error, onOpen, onRefresh, onDecideAll,
}: {
  items: TagApprovalItem[];
  header: ReactElement;
  fontsReady: boolean;
  loading: boolean;
  busy: boolean;
  error: string | null;
  onOpen: (postId: string) => void;
  onRefresh: () => void;
  onDecideAll: (decision: TagDecision) => void;
}) {
  const theme = useTheme();
  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.tagId}
      contentContainerStyle={styles.list}
      refreshing={loading}
      onRefresh={onRefresh}
      ListHeaderComponent={
        <View style={styles.header}>
          {header}
          {error ? <Text accessibilityLiveRegion="polite" style={{ color: theme.danger }}>{error}</Text> : null}
          <Text accessibilityRole="header" style={[styles.title, fontsReady && styles.font, { color: theme.text }]}>
            Pending Tags ({items.length})
          </Text>
          {items.length > 0 ? <TagApprovalButtons all disabled={busy} fontsReady={fontsReady} onDecision={onDecideAll} /> : null}
        </View>
      }
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      ListEmptyComponent={!loading && !error ? <Text style={{ color: theme.textMuted }}>No pending tags.</Text> : null}
      renderItem={({ item }) => <PendingTagCard item={item} fontsReady={fontsReady} onPress={() => onOpen(item.postId)} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingBottom: 28 },
  header: { gap: 14, marginBottom: 16 },
  title: { fontSize: 22, fontWeight: '700' },
  font: { fontFamily: fonts2026.sansBold, fontWeight: 'normal' },
  separator: { height: 12 },
});
