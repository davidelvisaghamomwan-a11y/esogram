import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { usePlaylistStore } from '@/store/playlistStore';

/**
 * Sheet that adds a post or reel to a playlist, or creates a new one.
 * It writes through POST /api/playlists/:id/items, so the saved item follows
 * the account to every device.
 */
export function SaveToPlaylistSheet({
  visible,
  postId,
  onClose,
}: {
  visible: boolean;
  postId: string;
  onClose: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const playlists = usePlaylistStore((state) => state.playlists);
  const loading = usePlaylistStore((state) => state.loading);
  const load = usePlaylistStore((state) => state.load);
  const create = usePlaylistStore((state) => state.create);
  const addItem = usePlaylistStore((state) => state.addItem);
  const removeItem = usePlaylistStore((state) => state.removeItem);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setCreating(false);
    setName('');
    setError('');
    void load(postId).catch(() => setError('Playlists could not load. Try again.'));
  }, [visible, postId, load]);

  const toggle = async (playlistId: string, hasPost: boolean) => {
    if (busyId) return;
    setBusyId(playlistId);
    setError('');
    try {
      if (hasPost) await removeItem(playlistId, postId);
      else await addItem(playlistId, postId);
    } catch {
      setError(hasPost ? 'Could not remove from playlist.' : 'Could not save to playlist.');
    } finally {
      setBusyId(null);
    }
  };

  const createAndSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a playlist name.');
      return;
    }
    setBusyId('new');
    setError('');
    try {
      const playlist = await create(trimmed);
      await addItem(playlist.id, postId);
      setName('');
      setCreating(false);
    } catch {
      setError('Could not create the playlist.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close playlists" />
        <View
          style={[
            styles.sheet,
            { backgroundColor: theme.background, borderColor: theme.border, paddingBottom: Math.max(insets.bottom, 14) },
          ]}>
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
          <View style={styles.header}>
            <View style={styles.side} />
            <Text style={[styles.title, { color: theme.text }]}>Save to playlist</Text>
            <Pressable onPress={onClose} style={styles.side} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={24} color={theme.text} />
            </Pressable>
          </View>

          {creating ? (
            <View style={styles.createBox}>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Playlist name"
                placeholderTextColor={theme.textMuted}
                maxLength={80}
                autoFocus
                style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
              />
              <View style={styles.createActions}>
                <Pressable onPress={() => setCreating(false)} style={[styles.button, { backgroundColor: theme.surface }]}>
                  <Text style={[styles.buttonText, { color: theme.text }]}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={() => void createAndSave()}
                  disabled={busyId === 'new'}
                  style={[styles.button, { backgroundColor: theme.accent }]}>
                  <Text style={[styles.buttonText, { color: theme.onAccent }]}>Create and save</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable
              onPress={() => {
                setCreating(true);
                setError('');
              }}
              style={[styles.newRow, { borderColor: theme.border }]}
              accessibilityRole="button">
              <View style={[styles.newIcon, { backgroundColor: theme.surface }]}>
                <Ionicons name="add" size={24} color={theme.text} />
              </View>
              <Text style={[styles.newLabel, { color: theme.text }]}>New playlist</Text>
            </Pressable>
          )}

          {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}

          <ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
            {loading && !playlists.length ? <ActivityIndicator style={styles.loader} color={theme.accent} /> : null}
            {!loading && !playlists.length ? (
              <Text style={[styles.empty, { color: theme.textMuted }]}>No playlists yet. Create one to save this post.</Text>
            ) : null}
            {playlists.map((playlist) => (
              <Pressable
                key={playlist.id}
                onPress={() => void toggle(playlist.id, Boolean(playlist.has_post))}
                disabled={Boolean(busyId)}
                style={styles.row}
                accessibilityRole="button"
                accessibilityState={{ checked: Boolean(playlist.has_post) }}
                accessibilityLabel={`${playlist.has_post ? 'Remove from' : 'Save to'} ${playlist.name}`}>
                <View style={[styles.thumb, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <Ionicons name="musical-notes-outline" size={22} color={theme.textMuted} />
                </View>
                <View style={styles.rowText}>
                  <Text style={[styles.rowName, { color: theme.text }]} numberOfLines={1}>
                    {playlist.name}
                  </Text>
                  <Text style={[styles.rowMeta, { color: theme.textMuted }]}>
                    {playlist.item_count} {playlist.item_count === 1 ? 'video' : 'videos'}
                    {playlist.is_private ? ' · Only you' : ' · Public'}
                  </Text>
                </View>
                {busyId === playlist.id ? (
                  <ActivityIndicator color={theme.accent} />
                ) : (
                  <Ionicons
                    name={playlist.has_post ? 'checkmark-circle' : 'add-circle-outline'}
                    size={26}
                    color={playlist.has_post ? theme.accent : theme.text}
                  />
                )}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    maxHeight: '75%',
    minHeight: '42%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
  },
  handle: { alignSelf: 'center', width: 42, height: 4, borderRadius: 2, marginBottom: 6 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 10 },
  side: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '800' },
  newRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  newIcon: { width: 48, height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  newLabel: { fontSize: 15, fontWeight: '700' },
  createBox: { paddingHorizontal: 16, paddingVertical: 8, gap: 10 },
  input: { minHeight: 44, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, fontSize: 15 },
  createActions: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end' },
  button: { minHeight: 38, borderRadius: 9, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 14, fontWeight: '700' },
  error: { paddingHorizontal: 16, paddingVertical: 6, fontSize: 13 },
  list: { flexGrow: 0 },
  listContent: { paddingBottom: 10 },
  loader: { paddingVertical: 24 },
  empty: { fontSize: 14, textAlign: 'center', paddingHorizontal: 24, paddingVertical: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  thumb: {
    width: 48,
    height: 48,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, minWidth: 0 },
  rowName: { fontSize: 15, fontWeight: '700' },
  rowMeta: { fontSize: 12, marginTop: 2 },
});
