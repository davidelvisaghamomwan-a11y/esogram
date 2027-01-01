import { useAndroidBackFallback } from '@/hooks/useAndroidBackFallback';
/**
 * One saved AI draft: what went in, what came out, and Copy.
 * The draft id comes from the deep link `/studio/drafts/:draftId`.
 */
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { goBack } from '@/utils/navigation';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useAiStudioStore } from '@/store/aiStudioStore';
import { showDeleteError } from '@/utils/deleteError';
import { useNotificationStore } from '@/store/notificationStore';

export default function StudioDraftScreen() {
  useAndroidBackFallback('/studio');
  const { draftId } = useLocalSearchParams<{ draftId: string }>();
  const theme = useTheme();
  const router = useRouter();
  const { gutter, contentMax, safeBottom } = useLayout();
  const drafts = useAiStudioStore((store) => store.drafts);
  const loadDrafts = useAiStudioStore((store) => store.loadDrafts);
  const removeDraft = useAiStudioStore((store) => store.removeDraft);
  const draft = drafts.find((item) => item.id === String(draftId));

  useEffect(() => {
    if (!draft) loadDrafts();
  }, [draft, loadDrafts]);

  const copy = async (text: string) => {
    await Clipboard.setStringAsync(text);
    useNotificationStore.getState().flash('Copied');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={{ padding: gutter, paddingBottom: safeBottom + 40, maxWidth: contentMax, width: '100%', alignSelf: 'center' }}>
        <View style={styles.header}>
          <Pressable onPress={() => goBack('/studio')} accessibilityRole="button" accessibilityLabel="Go back" style={styles.back}>
            <Ionicons name="chevron-back" size={26} color={theme.text} />
          </Pressable>
          <Text style={[styles.title, { color: theme.text }]}>Draft</Text>
        </View>

        {!draft ? (
          <Text style={[styles.text, { color: theme.textMuted }]}>This draft is not here. It may be deleted.</Text>
        ) : (
          <>
            <View style={[styles.block, { backgroundColor: theme.aiSurface }]}>
              <Text style={[styles.label, { color: theme.ai }]}>{draft.type.replace('_', ' ')}</Text>
              <Text style={[styles.text, { color: theme.text }]}>
                {draft.inputText || 'No text input'}
              </Text>
              {draft.inputMediaUrl ? (
                <Text style={[styles.small, { color: theme.textMuted }]} numberOfLines={1}>
                  Media: {draft.inputMediaUrl}
                </Text>
              ) : null}
            </View>

            {draft.outputs.map((output, index) => (
              <View key={`${index}-${output.slice(0, 10)}`} style={[styles.block, { borderColor: theme.border, backgroundColor: theme.surface }]}>
                <Text style={[styles.label, { color: theme.textMuted }]}>Option {index + 1}</Text>
                <Text style={[styles.text, { color: theme.text }]}>{output}</Text>
                <Pressable
                  onPress={() => copy(output)}
                  accessibilityRole="button"
                  style={[styles.copy, { borderColor: theme.border }]}>
                  <Ionicons name="copy-outline" size={16} color={theme.text} />
                  <Text style={[styles.small, { color: theme.text }]}>Copy</Text>
                </Pressable>
              </View>
            ))}

            <Pressable
              onPress={() => {
                void removeDraft(draft.id).then((ok) => { if (!ok) showDeleteError('draft'); });
                goBack('/studio');
              }}
              accessibilityRole="button"
              style={[styles.delete, { borderColor: theme.border }]}>
              <Ionicons name="trash-outline" size={16} color={theme.danger} />
              <Text style={{ color: theme.danger, fontSize: 14, fontWeight: '600' }}>Delete draft</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, marginBottom: 8 },
  back: { width: 40, height: 48, alignItems: 'flex-start', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '700' },
  block: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
    borderRadius: 14,
    padding: 16,
    gap: 8,
    marginTop: 12,
  },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  text: { fontSize: 15, lineHeight: 22 },
  small: { fontSize: 12 },
  copy: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 40,
  },
  delete: {
    marginTop: 20,
    height: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
