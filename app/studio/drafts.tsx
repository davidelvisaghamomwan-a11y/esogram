import { useAndroidBackFallback } from '@/hooks/useAndroidBackFallback';
/**
 * AI Studio drafts. Every result the creator kept, newest first.
 * A tap opens the draft; a long press asks before a delete.
 */
import { useEffect } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { goBack } from '@/utils/navigation';
import { useTheme, type ThemeColors } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useAiStudioStore } from '@/store/aiStudioStore';
import { showDeleteError } from '@/utils/deleteError';

const LABEL: Record<string, string> = {
  CAPTION: 'Caption',
  HASHTAGS: 'Hashtags',
  REEL_EDIT: 'Reel edit',
  SUBTITLES: 'Subtitles',
  THUMBNAIL: 'Thumbnail',
  BEST_TIME: 'Best time',
  AI_HOST: 'AI host',
};

function rowDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
}

function DraftRow({ draftId, type, snippet, date, theme }: { draftId: string; type: string; snippet: string; date: string; theme: ThemeColors }) {
  const router = useRouter();
  const removeDraft = useAiStudioStore((store) => store.removeDraft);
  return (
    <Pressable
      onPress={() => router.push(`/studio/drafts/${draftId}`)}
      onLongPress={() =>
        Alert.alert('Delete draft?', 'This cannot be undone.', [
          { text: 'Keep' },
          { text: 'Delete', style: 'destructive', onPress: () => { void removeDraft(draftId).then((ok) => { if (!ok) showDeleteError('draft'); }); } },
        ])
      }
      accessibilityRole="button"
      style={[styles.row, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={[styles.badge, { backgroundColor: theme.aiSurface }]}>
        <Ionicons name="sparkles" size={16} color={theme.ai} />
      </View>
      <View style={styles.rowText}>
        <Text style={[styles.rowType, { color: theme.text }]}>{LABEL[type] ?? type}</Text>
        <Text style={[styles.rowSnippet, { color: theme.textMuted }]} numberOfLines={2}>
          {snippet}
        </Text>
      </View>
      <Text style={[styles.rowDate, { color: theme.textMuted }]}>{date}</Text>
    </Pressable>
  );
}

export default function StudioDraftsScreen() {
  useAndroidBackFallback('/studio');
  const theme = useTheme();
  const router = useRouter();
  const { gutter, contentMax, safeBottom } = useLayout();
  const drafts = useAiStudioStore((store) => store.drafts);
  const loadDrafts = useAiStudioStore((store) => store.loadDrafts);
  const loading = useAiStudioStore((store) => store.draftsLoading);

  useEffect(() => {
    loadDrafts();
  }, [loadDrafts]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={{ padding: gutter, paddingBottom: safeBottom + 40, maxWidth: contentMax, width: '100%', alignSelf: 'center' }}>
        <View style={styles.header}>
          <Pressable onPress={() => goBack('/studio')} accessibilityRole="button" accessibilityLabel="Go back" style={styles.back}>
            <Ionicons name="chevron-back" size={26} color={theme.text} />
          </Pressable>
          <Text style={[styles.title, { color: theme.text }]}>Drafts</Text>
        </View>
        {loading && drafts.length === 0 ? (
          <Text style={[styles.empty, { color: theme.textMuted }]}>Loading drafts…</Text>
        ) : null}
        {!loading && drafts.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.aiSurface }]}>
            <Ionicons name="sparkles-outline" size={22} color={theme.ai} />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No drafts yet</Text>
            <Text style={[styles.empty, { color: theme.textMuted }]}>
              Generate something and tap Save draft. It stays here until you delete it.
            </Text>
          </View>
        ) : null}
        {drafts.map((draft) => (
          <DraftRow
            key={draft.id}
            draftId={draft.id}
            type={draft.type}
            snippet={draft.selectedOutput ?? draft.outputs[0] ?? draft.inputText}
            date={rowDate(draft.createdAt)}
            theme={theme}
          />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, marginBottom: 8 },
  back: { width: 40, height: 48, alignItems: 'flex-start', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    padding: 16,
    marginTop: 12,
  },
  badge: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 2 },
  rowType: { fontSize: 15, fontWeight: '700' },
  rowSnippet: { fontSize: 13, lineHeight: 18 },
  rowDate: { fontSize: 11 },
  emptyCard: { borderRadius: 16, padding: 20, gap: 6, alignItems: 'center', marginTop: 12 },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  empty: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
});
