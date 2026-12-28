import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { usePlaylistStore } from '@/store/playlistStore';

export function PlaylistsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const playlists = usePlaylistStore((state) => state.playlists);
  const loading = usePlaylistStore((state) => state.loading);
  const load = usePlaylistStore((state) => state.load);
  const create = usePlaylistStore((state) => state.create);
  const remove = usePlaylistStore((state) => state.remove);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    setError('');
    return load().catch(() => setError('Playlists could not load. Pull to try again.'));
  };

  useEffect(() => {
    void load().catch(() => setError('Playlists could not load. Pull to try again.'));
  }, [load]);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a playlist name.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await create(trimmed);
      setName('');
      setCreating(false);
    } catch {
      setError('Could not create the playlist.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = (id: string, title: string) => {
    Alert.alert(`Delete "${title}"?`, 'The playlist is removed. The posts stay on your profile.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void remove(id).catch(() => setError('Could not delete the playlist.'));
        },
      },
    ]);
  };

  return (
    <View style={[styles.screen, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable
          style={styles.icon}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile' as never))}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Playlists</Text>
        <Pressable
          style={styles.icon}
          onPress={() => {
            setCreating((value) => !value);
            setError('');
          }}
          accessibilityRole="button"
          accessibilityLabel="New playlist">
          <Ionicons name="add" size={28} color={theme.text} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 28 }]}
        refreshControl={<RefreshControl refreshing={loading && playlists.length > 0} onRefresh={() => void refresh()} />}
        showsVerticalScrollIndicator={false}>
        {creating ? (
          <View style={[styles.createCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[styles.createTitle, { color: theme.text }]}>New playlist</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Playlist name"
              placeholderTextColor={theme.textMuted}
              maxLength={80}
              autoFocus
              style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]}
            />
            <View style={styles.createActions}>
              <Pressable
                onPress={() => setCreating(false)}
                style={[styles.button, { backgroundColor: theme.background }]}
                accessibilityRole="button">
                <Text style={[styles.buttonText, { color: theme.text }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void submit()}
                disabled={busy}
                style={[styles.button, { backgroundColor: theme.accent }]}
                accessibilityRole="button">
                <Text style={[styles.buttonText, { color: theme.onAccent }]}>{busy ? 'Creating…' : 'Create'}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}

        {loading && !playlists.length ? <ActivityIndicator color={theme.accent} style={styles.loader} /> : null}
        {!loading && !playlists.length ? (
          <View style={styles.emptyWrap}>
            <Ionicons name="bookmarks-outline" size={44} color={theme.textMuted} />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No playlists yet</Text>
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              Save videos from the Share sheet. Your playlists sync across devices.
            </Text>
            <Pressable
              onPress={() => setCreating(true)}
              style={[styles.button, { backgroundColor: theme.accent, marginTop: 8 }]}
              accessibilityRole="button">
              <Text style={[styles.buttonText, { color: theme.onAccent }]}>Create a playlist</Text>
            </Pressable>
          </View>
        ) : null}

        {playlists.map((playlist) => (
          <Pressable
            key={playlist.id}
            onPress={() => router.push(`/playlists/${encodeURIComponent(playlist.id)}` as never)}
            onLongPress={() => confirmDelete(playlist.id, playlist.name)}
            style={[styles.card, { backgroundColor: theme.background, borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel={`${playlist.name}, ${playlist.item_count} videos`}>
            <View style={[styles.cover, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              {playlist.cover_url ? (
                <Image source={{ uri: playlist.cover_url }} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : (
                <Ionicons name="musical-notes-outline" size={28} color={theme.textMuted} />
              )}
            </View>
            <View style={styles.cardText}>
              <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={1}>
                {playlist.name}
              </Text>
              <Text style={[styles.cardMeta, { color: theme.textMuted }]}>
                {playlist.item_count} {playlist.item_count === 1 ? 'video' : 'videos'} · {playlist.is_private ? 'Only you' : 'Public'}
              </Text>
            </View>
            <Pressable
              onPress={() => confirmDelete(playlist.id, playlist.name)}
              hitSlop={10}
              style={styles.deleteButton}
              accessibilityRole="button"
              accessibilityLabel={`Delete ${playlist.name}`}>
              <Ionicons name="trash-outline" size={20} color={theme.textMuted} />
            </Pressable>
            <Ionicons name="chevron-forward" size={20} color={theme.textMuted} />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 8 },
  icon: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 18, fontWeight: '800' },
  body: { paddingHorizontal: 16, gap: 10, paddingTop: 8 },
  createCard: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 10 },
  createTitle: { fontSize: 15, fontWeight: '800' },
  input: { minHeight: 44, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, fontSize: 15 },
  createActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  button: { minHeight: 40, borderRadius: 10, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 14, fontWeight: '700' },
  error: { fontSize: 13, paddingHorizontal: 4 },
  loader: { paddingVertical: 36 },
  emptyWrap: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 28, gap: 8 },
  emptyTitle: { fontSize: 17, fontWeight: '800' },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 10,
  },
  cover: { width: 76, height: 76, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  cardText: { flex: 1, minWidth: 0, gap: 4 },
  cardTitle: { fontSize: 16, fontWeight: '800' },
  cardMeta: { fontSize: 13 },
  deleteButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
});
