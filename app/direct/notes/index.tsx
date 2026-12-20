/**
 * Notes — /direct/notes (esogram://direct/notes)
 *
 * The same note row as the top of the DM inbox, but full screen and easier to
 * scan. A note is a 24-hour text bubble with an optional song. A tap opens the
 * sender's chat; the reply is prefilled with "Replied to your note".
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useNotesStore } from '@/store/notesStore';
import { useProfileStore } from '@/store/profileStore';
import { canSeeCloseFriendsContent } from '@/store/closeFriendsStore';
import { useSettingsStore } from '@/store/settingsStore';
import { PersonAvatar } from '@/components/dm/ui';
import { ScreenHeader } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

export default function NotesScreen() {
  const theme = useTheme();
  const { gutter } = useLayout();
  const hydrate = useNotesStore((state) => state.hydrate);
  const allNotes = useNotesStore((state) => state.notes);
  const muted = useNotesStore((state) => state.muted);
  const closeFriends = useSettingsStore((state) => state.closeFriends);
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const notes = useMemo(() => {
    const now = Date.now();
    return allNotes
      .filter((note) => new Date(note.expiresAt).getTime() > now && !muted.includes(note.username))
      .filter(
        (note) =>
          note.audience !== 'close' || canSeeCloseFriendsContent(note.username, me)
      )
      .sort((a, b) => {
        if (a.username === me) return -1;
        if (b.username === me) return 1;
        const aClose = closeFriends.includes(a.username);
        const bClose = closeFriends.includes(b.username);
        if (aClose !== bClose) return aClose ? -1 : 1;
        return a.createdAt < b.createdAt ? 1 : -1;
      });
  }, [allNotes, closeFriends, me, muted]);
  const mine = useNotesStore((state) => state.mine());
  const deleteNote = useNotesStore((state) => state.deleteNote);
  const hidden = useNotesStore((state) => state.hidden);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader
        title="Notes"
        subtitle="24 hours"
        right={
          <Pressable
            onPress={() => go('/direct/notes/create')}
            style={styles.addButton}
            accessibilityRole="button"
            accessibilityLabel={mine ? 'Edit your note' : 'Create a note'}>
            <Ionicons name="add" size={25} color={theme.text} />
          </Pressable>
        }
      />

      {hidden ? (
        <View style={[styles.hiddenCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Ionicons name="eye-off-outline" size={22} color={theme.textMuted} />
          <Text style={[styles.hiddenText, { color: theme.textMuted }]}>
            Notes are hidden. Turn them on in Settings → Messages.
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: gutter, paddingBottom: 40 }}>
          <View style={styles.heroRow}>
            <Pressable
              onPress={() => go(mine ? '/direct/notes/create' : '/direct/notes/create')}
              style={styles.hero}
              accessibilityRole="button"
              accessibilityLabel={mine ? 'Your note' : 'Create a note'}>
              <View style={[styles.myBubble, { backgroundColor: mine ? theme.accent : theme.surface }]}>
                <Text style={[styles.myBubbleText, { color: mine ? '#FFFFFF' : theme.textMuted }]} numberOfLines={2}>
                  {mine ? mine.text : 'Share a thought…'}
                </Text>
              </View>
              <PersonAvatar username={me} size={64} />
              <Text style={[styles.heroName, { color: theme.text }]}>Your note</Text>
            </Pressable>
            {mine ? (
              <Pressable
                onPress={() => deleteNote(mine.id)}
                style={[styles.deleteNote, { borderColor: theme.border }]}
                accessibilityRole="button"
                accessibilityLabel="Delete note">
                <Ionicons name="trash-outline" size={16} color={theme.danger} />
                <Text style={[styles.deleteText, { color: theme.danger }]}>Delete note</Text>
              </Pressable>
            ) : null}
          </View>

          <Text style={[styles.section, { color: theme.textMuted }]}>Friends</Text>
          <View style={styles.grid}>
            {notes
              .filter((note) => note.username !== me)
              .map((note) => {
                const expires = new Date(note.expiresAt).getTime() - Date.now();
                const hours = Math.max(1, Math.round(expires / 3_600_000));
                return (
                  <Pressable
                    key={note.id}
                    onPress={() => go(`/direct/notes/${encodeURIComponent(note.username)}`)}
                    style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Reply to ${note.username}'s note`}>
                    <View style={[styles.bubble, { backgroundColor: theme.background }]}>
                      <Text style={[styles.bubbleText, { color: theme.text }]} numberOfLines={2}>
                        {note.text}
                      </Text>
                      {note.videoUrl && note.videoPoster ? (
                        <Image source={{ uri: note.videoPoster }} style={styles.video} />
                      ) : null}
                      {note.music ? (
                        <View style={styles.music}>
                          <Ionicons name="musical-notes" size={11} color="#0095F6" />
                          <Text style={[styles.musicText, { color: '#0095F6' }]} numberOfLines={1}>
                            {note.music.title}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <PersonAvatar username={note.username} size={52} />
                    <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
                      {note.username}
                    </Text>
                    <Text style={[styles.name, { color: theme.textMuted }]} numberOfLines={1}>
                      {users[note.username]?.displayName ?? 'Instagram'}
                    </Text>
                    <Text style={[styles.expiry, { color: theme.textMuted }]}>{hours}h left</Text>
                  </Pressable>
                );
              })}
          </View>
          {notes.filter((note) => note.username !== me).length === 0 ? (
            <Text style={[styles.empty, { color: theme.textMuted }]}>No notes from friends yet.</Text>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  addButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  hiddenCard: { flexDirection: 'row', gap: 10, margin: 16, padding: 14, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  hiddenText: { flex: 1, fontSize: 13, lineHeight: 18 },
  heroRow: { alignItems: 'center', gap: 10, marginBottom: 10 },
  hero: { alignItems: 'center', gap: 6 },
  myBubble: { maxWidth: 220, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
  myBubbleText: { fontSize: 13, textAlign: 'center' },
  heroName: { fontSize: 13, fontWeight: '700' },
  deleteNote: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  deleteText: { fontSize: 12, fontWeight: '600' },
  section: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', marginTop: 24, marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: { width: '48%', borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 12, alignItems: 'center', gap: 5 },
  bubble: { width: '100%', minHeight: 62, borderRadius: 14, padding: 10, justifyContent: 'center' },
  video: { width: 90, height: 56, borderRadius: 6, marginTop: 4 },
  bubbleText: { fontSize: 13, lineHeight: 17, textAlign: 'center' },
  music: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 5, justifyContent: 'center' },
  musicText: { fontSize: 10, maxWidth: 100 },
  username: { fontSize: 13, fontWeight: '700', marginTop: 2 },
  name: { fontSize: 11 },
  expiry: { fontSize: 10, marginTop: 1 },
  empty: { fontSize: 13, textAlign: 'center', paddingTop: 30 },
});
