/**
 * Edit highlight — /profile/:username/highlight/edit/:id
 *
 * Rename it, open it, or delete it. Delete also closes this screen.
 */
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';
import { Empty, Notice, PrimaryButton, ScreenHeader, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

export default function EditHighlightScreen() {
  const { username: rawUsername, id } = useLocalSearchParams<{ username?: string; id?: string }>();
  const theme = useTheme();
  const { gutter } = useLayout();
  const me = useProfileStore((state) => state.me);
  const highlights = useProfileStore((state) => state.highlights);
  const renameHighlight = useProfileStore((state) => state.renameHighlight);
  const deleteHighlight = useProfileStore((state) => state.deleteHighlight);
  const { notice, show } = useNotice();

  const username = typeof rawUsername === 'string' && rawUsername ? rawUsername : me;
  const highlightId = typeof id === 'string' ? id : '';
  const highlight = highlights.find((item) => item.id === highlightId && item.ownerUsername === username);
  const [title, setTitle] = useState(highlight?.title ?? '');

  if (!highlight) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader title="Edit highlight" />
        <Empty text="This highlight is not available." />
      </SafeAreaView>
    );
  }

  const save = () => {
    renameHighlight(highlight.id, title);
    show('Highlight updated');
    goBack(`/profile/${username}`);
  };

  const remove = () => {
    Alert.alert('Delete highlight?', 'The stories inside it stay in your archive.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deleteHighlight(highlight.id);
          goBack(`/profile/${username}`);
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader title="Edit highlight" subtitle={`${highlight.stories.length} stories`} />
      <ScrollView contentContainerStyle={{ padding: gutter, paddingBottom: 40 }}>
        <Text style={[styles.label, { color: theme.textMuted }]}>Highlight name</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          maxLength={24}
          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          placeholderTextColor={theme.textMuted}
        />
        <View style={styles.actions}>
          <PrimaryButton label="Save" onPress={save} />
          <View style={{ height: 8 }} />
          <PrimaryButton
            label="Open highlight"
            variant="secondary"
            onPress={() => go(`/profile/${username}/highlight/${highlight.id}`)}
          />
          <View style={{ height: 8 }} />
          <PrimaryButton label="Delete highlight" variant="danger" onPress={remove} />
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
