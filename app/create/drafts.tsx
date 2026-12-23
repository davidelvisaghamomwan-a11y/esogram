/**
 * Drafts — /create/drafts (esogram://create/drafts)
 *
 * Drafts are the only create data written to disk (AsyncStorage key in
 * store/createStore.ts). Tap resumes the edit step with everything restored;
 * long press opens Continue / Share draft link / Delete.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, FlatList, Image, Share, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useCreateStore, type CreateDraft } from '@/store/createStore';
import { CreateHeader } from '@/components/create/ui';
import { Empty, ListRow, Sheet } from '@/components/profile/ui';
import { generateCreateLink } from '@/utils/deepLink';
import { go, goBack } from '@/utils/navigation';

import { resumeSharedEditorDraft } from '@/src/navigation/createFlow';
import { auth } from '@/lib/firebase';
import { readEditorCheckpoint, loadSharedEditorDraft } from '@/src/screens/TikTokStyleEditor/editorDraft';
import { useProfileStore } from '@/store/profileStore';

export default function DraftsScreen() {
  const theme = useTheme();
  const { width, gutter } = useLayout();
  const drafts = useCreateStore((state) => state.drafts);
  const loadDraft = useCreateStore((state) => state.loadDraft);
  const deleteDraft = useCreateStore((state) => state.deleteDraft);
  const [active, setActive] = useState<CreateDraft | null>(null);

  const cell = Math.floor((width - gutter * 2 - 4) / 3);

  const resume = (draft: CreateDraft) => {
    setActive(null);
    if (loadDraft(draft.id)) go('/create/edit');
  };

  const confirmDelete = (draft: CreateDraft) => {
    Alert.alert('Delete draft?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deleteDraft(draft.id);
          setActive(null);
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <CreateHeader title="Drafts" onBack={() => goBack('/profile')} />

      <ListRow title="Resume editor draft" icon="create-outline" onPress={() => {
        const uid = auth?.currentUser?.uid;
        void (async () => (uid ? await readEditorCheckpoint(uid) : null)
          ?? await loadSharedEditorDraft(useProfileStore.getState().me))().then((draft) => {
          if (auth?.currentUser?.uid !== uid) return;
          if (draft) resumeSharedEditorDraft(draft);
          else Alert.alert('No editor draft', 'Save a draft when leaving the editor.');
        });
      }} />
      {drafts.length === 0 ? (
        <View style={styles.emptyWrap}>
          <Empty text="No drafts yet" />
          <Pressable onPress={() => go('/create/select')} accessibilityRole="button">
            <Text style={[styles.link, { color: theme.accent }]}>Start a post</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={drafts}
          keyExtractor={(item) => item.id}
          numColumns={3}
          contentContainerStyle={{ padding: gutter }}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => resume(item)}
              onLongPress={() => setActive(item)}
              delayLongPress={350}
              style={{ width: cell, height: cell, padding: 2 }}
              accessibilityRole="button"
              accessibilityLabel={`Draft from ${new Date(item.createdAt).toLocaleDateString()}`}>
              {item.media[0] ? (
                <Image source={{ uri: item.media[0].uri }} style={styles.image} />
              ) : (
                <View style={[styles.image, styles.placeholder, { backgroundColor: theme.surface }]}>
                  <Ionicons name="image-outline" size={22} color={theme.textMuted} />
                </View>
              )}
              {item.media.length > 1 ? (
                <View style={styles.count}>
                  <Ionicons name="copy" size={11} color="#FFFFFF" />
                  <Text style={styles.countText}>{item.media.length}</Text>
                </View>
              ) : null}
            </Pressable>
          )}
        />
      )}

      <Sheet
        visible={active !== null}
        onClose={() => setActive(null)}
        title={active ? new Date(active.createdAt).toLocaleString() : undefined}>
        {active ? (
          <>
            <ListRow title="Continue editing" icon="create-outline" onPress={() => resume(active)} />
            <ListRow
              title="Share draft link"
              subtitle={generateCreateLink('drafts')}
              icon="link-outline"
              onPress={() => {
                const link = generateCreateLink('drafts');
                setActive(null);
                void Share.share({ message: `My draft on Esogram\n${link}` }).catch(() => {});
              }}
            />
            <ListRow title="Delete draft" icon="trash-outline" destructive onPress={() => confirmDelete(active)} />
          </>
        ) : null}
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  link: { fontSize: 14, fontWeight: '700' },
  image: { width: '100%', height: '100%', borderRadius: 4 },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  count: {
    position: 'absolute',
    top: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 9,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  countText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
});
