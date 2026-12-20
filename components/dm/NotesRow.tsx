/**
 * The Notes row at the top of the DM inbox.
 *
 * The bubble is a white thought bubble with a small tail that points at the
 * avatar. Avatar tap opens the profile; bubble tap opens the note viewer.
 * Long press opens Reply / Mute / Report / Hide.
 *
 * Design: avatar 65, bubble max 120, row gap 12, horizontal padding 16,
 * username 12 grey, bubble text 12 black, music icon #0095F6.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import type { Note } from '@/lib/mockAll';
import { useNotesStore } from '@/store/notesStore';
import { useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useBlockMuteStore } from '@/store/blockMuteStore';
import { canSeeCloseFriendsContent } from '@/store/closeFriendsStore';
import { ListRow, Sheet } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

export function NotesRow() {
  const theme = useTheme();
  const { gutter } = useLayout();
  const hydrate = useNotesStore((state) => state.hydrate);
  const notes = useNotesStore((state) => state.notes);
  const showInInbox = useNotesStore((state) => state.showInInbox);
  const hidden = useNotesStore((state) => state.hidden);
  const deleteNote = useNotesStore((state) => state.deleteNote);
  const mutedUsers = useBlockMuteStore((state) => state.muted);
  const setMuteFlags = useBlockMuteStore((state) => state.setMuteFlags);
  const closeFriends = useSettingsStore((state) => state.closeFriends);
  const users = useProfileStore((state) => state.users);
  const me = useProfileStore((state) => state.me);
  const [menu, setMenu] = useState<Note | null>(null);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const ordered = useMemo(() => {
    const now = Date.now();
    return notes
      .filter(
        (note) =>
          new Date(note.expiresAt).getTime() > now &&
          !mutedUsers.some((row) => row.username === note.username && row.muteNotes)
      )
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
  }, [closeFriends, me, mutedUsers, notes]);

  if (!showInInbox || hidden) return null;

  const mine = ordered.find((note) => note.username === me);
  const friends = ordered.filter((note) => note.username !== me);

  return (
    <View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.row, { paddingHorizontal: gutter }]}>
        {/* Your note is always first. */}
        <Pressable
          onPress={() => go('/direct/notes/create')}
          onLongPress={() => mine && setMenu(mine)}
          style={styles.item}
          accessibilityRole="button"
          accessibilityLabel={mine ? 'Edit your note' : 'Create a note'}>
          <Bubble
            text={mine?.text ?? 'Share a thought...'}
            mutedText={!mine}
            music={mine?.music?.title ?? null}
            video={mine?.videoUrl ?? null}
            videoPoster={mine?.videoPoster ?? null}
            expiresAt={mine?.expiresAt}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              go('/direct/notes/create');
            }}
          />
          <Avatar username={me} size={65} />
          <Text style={[styles.username, { color: theme.textMuted, fontWeight: '700' }]} numberOfLines={1}>
            Your note
          </Text>
          {!mine ? (
            <View style={[styles.plus, { backgroundColor: '#0095F6', borderColor: theme.background }]}>
              <Ionicons name="add" size={13} color="#FFFFFF" />
            </View>
          ) : null}
        </Pressable>

        {friends.map((note) => (
          <FriendNote
            key={note.id}
            note={note}
            avatar={users[note.username]?.avatar ?? note.avatarUrl}
            onAvatar={() => go(`/profile/${note.username}`)}
            onBubble={() => go(`/direct/notes/${encodeURIComponent(note.username)}`)}
            onLongPress={() => setMenu(note)}
          />
        ))}

        {friends.length === 0 ? (
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No notes yet</Text>
            <Pressable onPress={() => go('/direct/notes/create')} accessibilityRole="button">
              <Text style={styles.emptyAction}>Share a thought</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>

      <Sheet
        visible={menu !== null}
        onClose={() => setMenu(null)}
        title={menu ? `@${menu.username}` : undefined}>
        {menu && menu.username === me ? (
          <>
            <ListRow
              title="Edit note"
              icon="create-outline"
              onPress={() => {
                setMenu(null);
                go('/direct/notes/create');
              }}
            />
            <ListRow
              title="Delete note"
              icon="trash-outline"
              destructive
              onPress={() => {
                deleteNote(menu.id);
                setMenu(null);
              }}
            />
          </>
        ) : menu ? (
          <>
            <ListRow
              title="Reply"
              icon="chatbubble-outline"
              onPress={() => {
                const note = menu;
                setMenu(null);
                go(`/direct/${note.username}?noteReply=${encodeURIComponent(note.text)}&noteId=${note.id}`);
              }}
            />
            <ListRow
              title={
                mutedUsers.some((row) => row.username === menu.username && row.muteNotes)
                  ? 'Unmute notes'
                  : 'Mute notes from this user'
              }
              icon="notifications-off-outline"
              onPress={() => {
                const muted = mutedUsers.some(
                  (row) => row.username === menu.username && row.muteNotes
                );
                setMuteFlags(menu.username, { muteNotes: !muted });
                setMenu(null);
              }}
            />
            <ListRow
              title="Report note"
              icon="flag-outline"
              onPress={() => {
                const username = menu.username;
                setMenu(null);
                go(`/report/user/${username}`);
              }}
            />
            <ListRow
              title="Hide notes"
              icon="eye-off-outline"
              onPress={() => {
                useNotesStore.getState().setHidden(true);
                setMenu(null);
              }}
            />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

function FriendNote({
  note,
  avatar,
  onAvatar,
  onBubble,
  onLongPress,
}: {
  note: Note;
  avatar: string;
  onAvatar: () => void;
  onBubble: () => void;
  onLongPress: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.item}>
      <Bubble
        text={note.text}
        music={note.music?.title ?? null}
        video={note.videoUrl}
        videoPoster={note.videoPoster}
        expiresAt={note.expiresAt}
        closeFriend={note.audience === 'close'}
        onPress={onBubble}
        onLongPress={onLongPress}
      />
      <Pressable onPress={onAvatar} accessibilityRole="button" accessibilityLabel={`Open ${note.username} profile`}>
        <Avatar username={note.username} size={65} uri={avatar} />
      </Pressable>
      <Text style={[styles.username, { color: theme.textMuted }]} numberOfLines={1}>
        {note.username}
      </Text>
    </View>
  );
}

function Avatar({ username, size, uri }: { username: string; size: number; uri?: string }) {
  const theme = useTheme();
  const [failed, setFailed] = useState(false);
  const fallback = `https://i.pravatar.cc/120?u=${encodeURIComponent(username)}`;
  return (
    <View style={[styles.ring, { width: size + 4, height: size + 4, borderRadius: (size + 4) / 2, borderColor: '#DBDBDB' }]}>
      {!failed ? (
        <Image
          source={{ uri: uri ?? fallback }}
          style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: theme.surface }}
          onError={() => setFailed(true)}
        />
      ) : (
        <View style={[styles.letter, { width: size, height: size, borderRadius: size / 2, backgroundColor: theme.surface }]}>
          <Text style={[styles.letterText, { color: theme.text }]}>{username.slice(0, 1).toUpperCase()}</Text>
        </View>
      )}
    </View>
  );
}

/** White thought bubble with a tail, a pop-in scale and a small tap wiggle. */
function Bubble({
  text,
  music,
  video,
  videoPoster,
  expiresAt,
  mutedText,
  closeFriend = false,
  onPress,
  onLongPress,
}: {
  text: string;
  music?: string | null;
  video?: string | null;
  videoPoster?: string | null;
  /** The bubble fades over its last five minutes. */
  expiresAt?: string;
  mutedText?: boolean;
  /** Close Friends notes carry a small green star. */
  closeFriend?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const theme = useTheme();
  const scale = useRef(new Animated.Value(0.8)).current;
  const wiggle = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.spring(scale, { toValue: 1, friction: 5, tension: 160, useNativeDriver: true }).start();
  }, [scale]);

  useEffect(() => {
    if (!expiresAt) return;
    const remaining = new Date(expiresAt).getTime() - Date.now();
    if (remaining <= 0) {
      fade.setValue(0);
      return;
    }
    if (remaining > 5 * 60_000) return;
    const animation = Animated.timing(fade, {
      toValue: 0,
      duration: remaining,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [expiresAt, fade]);

  const tap = () => {
    Animated.sequence([
      Animated.timing(wiggle, { toValue: 1, duration: 80, useNativeDriver: true }),
      Animated.timing(wiggle, { toValue: -1, duration: 80, useNativeDriver: true }),
      Animated.timing(wiggle, { toValue: 0, duration: 80, useNativeDriver: true }),
    ]).start();
    onPress();
  };

  return (
    <Animated.View
      style={{
        opacity: fade,
        transform: [
          { scale },
          { rotate: wiggle.interpolate({ inputRange: [-1, 0, 1], outputRange: ['-3deg', '0deg', '3deg'] }) },
        ],
      }}>
      <Pressable
        onPress={tap}
        onLongPress={onLongPress}
        delayLongPress={350}
        style={[styles.bubble, { backgroundColor: theme.background, borderColor: '#DBDBDB' }]}
        accessibilityRole="button"
        accessibilityLabel={text}>
        <Text
          style={[styles.bubbleText, { color: mutedText ? theme.textMuted : theme.text }]}
          numberOfLines={2}>
          {text}
        </Text>
        {video ? (
          <View style={styles.videoWrap}>
            {videoPoster || !/\.(mp4|mov|m4v)(\?|$)/i.test(video) ? (
              <Image source={{ uri: videoPoster ?? video }} style={styles.video} />
            ) : (
              <View style={[styles.video, styles.videoDark]}>
                <Ionicons name="videocam" size={20} color="#FFFFFF" />
              </View>
            )}
            <View style={styles.videoPlay}>
              <Ionicons name="play" size={10} color="#FFFFFF" />
            </View>
          </View>
        ) : null}
        {music ? (
          <View style={styles.musicRow}>
            <Ionicons name="musical-notes" size={11} color="#0095F6" />
            <Text style={styles.musicText} numberOfLines={1}>{music}</Text>
            <Ionicons name="play-circle" size={13} color="#0095F6" />
          </View>
        ) : null}
        {closeFriend ? (
          <View style={styles.noteStar} accessibilityLabel="Close Friends note">
            <Ionicons name="star" size={8} color="#FFFFFF" />
          </View>
        ) : null}
        <View style={[styles.tail, { backgroundColor: theme.background, borderColor: '#DBDBDB' }]} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 12, paddingTop: 8, paddingBottom: 14, alignItems: 'flex-start' },
  item: { width: 76, alignItems: 'center', gap: 5 },
  ring: { borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  letter: { alignItems: 'center', justifyContent: 'center' },
  letterText: { fontSize: 22, fontWeight: '700' },
  username: { fontSize: 12, maxWidth: 76, textAlign: 'center' },
  plus: { position: 'absolute', right: 2, top: 58, width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  noteStar: {
    position: 'absolute',
    right: -4,
    top: -5,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#00D400',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubble: {
    maxWidth: 120,
    minWidth: 72,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  bubbleText: { fontSize: 12, lineHeight: 15, textAlign: 'center' },
  tail: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: -5,
    width: 9,
    height: 9,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    transform: [{ rotate: '45deg' }],
  },
  musicRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4, justifyContent: 'center' },
  musicText: { fontSize: 9, color: '#0095F6', maxWidth: 78 },
  videoWrap: { marginTop: 4, borderRadius: 6, overflow: 'hidden' },
  video: { width: 92, height: 56, borderRadius: 6 },
  videoDark: { backgroundColor: '#262626', alignItems: 'center', justifyContent: 'center' },
  videoPlay: { position: 'absolute', alignSelf: 'center', top: 19, width: 18, height: 18, borderRadius: 9, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  empty: { justifyContent: 'center', gap: 4, paddingHorizontal: 8, minHeight: 90 },
  emptyTitle: { fontSize: 12, fontWeight: '700' },
  emptyAction: { fontSize: 12, color: '#0095F6', fontWeight: '600' },
});
