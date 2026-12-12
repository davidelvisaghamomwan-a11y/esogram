/**
 * Edit highlight — /profile/:username/highlight/edit/:id
 *
 * Rename it, open it, or delete it. Delete also closes this screen.
 */
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';
import { Empty, Notice, PrimaryButton, ScreenHeader, useNotice } from '@/components/profile/ui';
import { confirm } from '@/utils/confirm';
import { fetchHighlight, renameHighlight } from '@/lib/highlightApi';
import { useHighlightDeletionStore } from '@/store/highlightDeletionStore';
import { showDeleteError } from '@/utils/deleteError';
import { useHighlightData } from '@/hooks/useHighlightData';
import { go, goBack } from '@/utils/navigation';

export default function EditHighlightScreen() {
  const { username: rawUsername, id } = useLocalSearchParams<{ username?: string; id?: string }>();
  const theme = useTheme();
  const { gutter } = useLayout();
  const me = useProfileStore((state) => state.me);
  const { notice, show } = useNotice();
  const username = typeof rawUsername === 'string' && rawUsername ? rawUsername : me;
  const highlightId = typeof id === 'string' ? id : '';
  const load = useCallback(() => fetchHighlight(username, highlightId), [username, highlightId]);
  const { data: highlight, loading, error, reload } = useHighlightData(me && username === me && highlightId ? highlightId : null, load);
  const [draft, setTitle] = useState<string>();
  const [busy, setBusy] = useState(false);
  const title = draft ?? highlight?.title ?? '';

  if (!highlight) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader title="Edit highlight" />
        {loading ? <ActivityIndicator /> : error ? <PrimaryButton label="Retry loading highlight" onPress={reload} /> : <Empty text="This highlight is not available." />}
      </SafeAreaView>
    );
  }

  const save = async () => {
    if (busy || !title.trim()) return;
    setBusy(true);
    try {
      await renameHighlight(highlight.id, title.trim());
      goBack(`/profile/${username}`);
    } catch {
      show('Could not update highlight.');
      setBusy(false);
    }
  };

  const remove = async () => {
    if (busy || !(await confirm({ title: 'Delete highlight?', message: 'Saved stories stay in your archive.',
      confirmLabel: 'Delete', destructive: true }))) return;
    void useHighlightDeletionStore.getState().remove(highlight.id).then((deleted) => {
      if (!deleted) showDeleteError('highlight');
    });
    goBack(`/profile/${username}`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader title="Edit highlight" subtitle={`${highlight.stories.length} stories`} />
      <ScrollView contentContainerStyle={{ padding: gutter, paddingBottom: 40 }}>
        <Text style={[styles.label, { color: theme.textMuted }]}>Highlight name</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          maxLength={60}
          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          placeholderTextColor={theme.textMuted}
        />
        <View style={styles.actions}>
          <PrimaryButton label="Save" onPress={() => void save()} disabled={busy || !title.trim()} />
          <View style={{ height: 8 }} />
          <PrimaryButton
            label="Open highlight"
            variant="secondary"
            onPress={() => go(`/profile/${username}/highlight/${highlight.id}`)}
          />
          <View style={{ height: 8 }} />
          <PrimaryButton label="Delete highlight" variant="danger" onPress={() => void remove()} disabled={busy} />
        </View>
      </ScrollView>
      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  label: { fontSize: 12, fontWeight: '700', marginTop: 20, marginBottom: 6 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, minHeight: 48, paddingHorizontal: 12, fontSize: 15 },
  actions: { marginTop: 24 },
});
