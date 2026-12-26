/**
 * Note viewer — /direct/notes/:username
 *   esogram://direct/notes/alex_travels
 *   https://esogram.app/direct/notes/alex_travels
 *
 * A bottom-sheet style page: large avatar, the note bubble, age and time left,
 * music player, Reply / Like / Share / Mute. An expired note keeps its row but
 * shows "This note has expired" with a way back.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Animated, Image, Share, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useBackgroundAudio } from '@/lib/useBackgroundAudio';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useNotesStore } from '@/store/notesStore';
import { getTrackStreamUrl } from '@/lib/audioPlayback';
import { useProfileStore } from '@/store/profileStore';
import { canSeeCloseFriendsContent } from '@/store/closeFriendsStore';
import { Empty, ScreenHeader } from '@/components/profile/ui';
import { generateNoteLink } from '@/utils/deepLink';
import { go, goBack } from '@/utils/navigation';

function ago(iso: string) {
  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ago`;
}

function left(iso: string) {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'Expired';
  const hours = Math.max(1, Math.round(ms / 3_600_000));
  return `Expires in ${hours}h`;
}

export default function NoteViewerScreen() {
  const params = useLocalSearchParams<{ username?: string }>();
  const username = typeof params.username === 'string' ? params.username : '';
  const theme = useTheme();
  const hydrate = useNotesStore((state) => state.hydrate);
  const note = useNotesStore((state) => state.byUsername(username));
  const toggleLike = useNotesStore((state) => state.toggleLike);
  const replyToNote = useNotesStore((state) => state.replyToNote);
  const toggleMuted = useNotesStore((state) => state.toggleMuted);
  const muted = useNotesStore((state) => state.muted);
  const user = useProfileStore((state) => state.users[username]);
  const me = useProfileStore((state) => state.me);
  const bubble = useRef(new Animated.Value(0.9)).current;
  const trackUrl = getTrackStreamUrl(note?.music ? { id: note.music.audioId } : null);
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const playing = status.playing;
  useBackgroundAudio(player, playing, {
    title: note?.music?.title ?? 'Note music',
    artist: note?.music?.artist,
  });
  const progress = status.duration > 0 ? Math.min(1, status.currentTime / status.duration) : 0;

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    Animated.spring(bubble, { toValue: 1, friction: 5, tension: 150, useNativeDriver: true }).start();
  }, [bubble]);

  // A music note previews itself when the viewer opens.
  useEffect(() => {
    if (!trackUrl) return;
    player.replace(trackUrl);
    player.play();
    return () => player.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackUrl]);

  if (
    !note ||
    (note.audience === 'close' && !canSeeCloseFriendsContent(note.username, me))
  ) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <ScreenHeader title="Note" />
        <Empty text="This note is not available." />
      </SafeAreaView>
    );
  }

  const expired = new Date(note.expiresAt).getTime() <= Date.now();
  const avatar = user?.avatar ?? note.avatarUrl;
  const isMuted = muted.includes(note.username);

  const reply = () => {
    replyToNote(note.id);
    go(
      `/direct/${encodeURIComponent(note.username)}?noteReply=${encodeURIComponent(note.text)}&noteId=${encodeURIComponent(note.id)}`
    );
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: 'rgba(0,0,0,0.45)' }]} edges={['top']}>
      <View style={[styles.sheet, { backgroundColor: theme.background }]}>
        <View style={styles.handle} />
        <ScreenHeader
          title="Note"
          subtitle={`@${note.username}`}
          right={
            <Pressable
              onPress={() => goBack('/direct/inbox')}
              style={styles.close}
              accessibilityRole="button"
              accessibilityLabel="Close note">
              <Ionicons name="close" size={24} color={theme.text} />
            </Pressable>
          }
        />

      {expired ? (
        <View style={styles.expired}>
          <Ionicons name="time-outline" size={46} color={theme.textMuted} />
          <Text style={[styles.expiredTitle, { color: theme.text }]}>This note has expired</Text>
          <Text style={[styles.expiredText, { color: theme.textMuted }]}>
            Notes last 24 hours. Ask {note.username} to share a new one.
          </Text>
          <Pressable onPress={() => goBack('/direct/inbox')} style={styles.button} accessibilityRole="button">
            <Text style={[styles.buttonText, { color: theme.background }]}>Go back</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.content}>
          <View style={[styles.ring, { borderColor: '#DBDBDB' }]}>
            <Image source={{ uri: avatar }} style={styles.avatar} />
          </View>
          <Pressable onPress={() => go(`/profile/${note.username}`)} accessibilityRole="button">
            <Text style={[styles.username, { color: theme.text }]}>{note.username}</Text>
            <Text style={[styles.name, { color: theme.textMuted }]}>{user?.displayName ?? 'Instagram'}</Text>
          </Pressable>

          <Animated.View
            style={[
              styles.bubble,
              { backgroundColor: theme.background, borderColor: '#DBDBDB', transform: [{ scale: bubble }] },
            ]}>
            <Text style={[styles.bubbleText, { color: theme.text }]}>{note.text}</Text>
            {note.music ? (
              <View style={styles.music}>
                <Pressable
                  onPress={() => {
                    if (playing) player.pause();
                    else if (trackUrl) player.play();
                    Haptics.selectionAsync().catch(() => {});
                  }}
                  style={[styles.play, { backgroundColor: '#0095F6' }]}
                  accessibilityRole="button"
                  accessibilityLabel={playing ? 'Pause music' : 'Play music'}>
                  <Ionicons name={playing ? 'pause' : 'play'} size={13} color="#FFFFFF" />
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.musicTitle, { color: theme.text }]} numberOfLines={1}>
                    {note.music.title}
                  </Text>
                  <Text style={[styles.musicArtist, { color: theme.textMuted }]} numberOfLines={1}>
                    {note.music.artist} · 0:15
                  </Text>
                  <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
                    <View style={[styles.progressFill, { width: `${Math.min(100, progress * 100)}%` }]} />
                  </View>
                </View>
              </View>
            ) : null}
            {note.videoUrl ? <NoteVideo uri={note.videoUrl} poster={note.videoPoster} /> : null}
            <View style={[styles.tail, { backgroundColor: theme.background, borderColor: '#DBDBDB' }]} />
          </Animated.View>

          <Text style={[styles.meta, { color: theme.textMuted }]}>
            {ago(note.createdAt)} · {left(note.expiresAt)}
          </Text>

          <View style={styles.actions}>
            <Pressable onPress={reply} style={styles.reply} accessibilityRole="button" accessibilityLabel="Reply to note">
              <Ionicons name="chatbubble-outline" size={17} color="#FFFFFF" />
              <Text style={styles.replyText}>{note.hasReplied ? 'Reply again' : 'Reply'}</Text>
            </Pressable>
            <Pressable
              onPress={() => toggleLike(note.id)}
              style={[styles.round, { borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={note.liked ? 'Unlike note' : 'Like note'}>
              <Ionicons name={note.liked ? 'heart' : 'heart-outline'} size={21} color={note.liked ? '#ED4956' : theme.text} />
            </Pressable>
            <Pressable
              onPress={async () => {
                const link = generateNoteLink(note.username);
                await Clipboard.setStringAsync(link);
                Haptics.selectionAsync().catch(() => {});
                await Share.share({ message: `${note.username} shared a note on Instagram: ${link}` }).catch(() => {});
              }}
              style={[styles.round, { borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel="Share note link">
              <Ionicons name="paper-plane-outline" size={20} color={theme.text} />
            </Pressable>
            <Pressable
              onPress={() => toggleMuted(note.username)}
              style={[styles.round, { borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={isMuted ? 'Unmute notes' : 'Mute notes'}>
              <Ionicons name={isMuted ? 'notifications-outline' : 'notifications-off-outline'} size={20} color={theme.text} />
            </Pressable>
          </View>

          <Pressable onPress={() => go(`/profile/${note.username}`)} style={styles.profileLink} accessibilityRole="button">
            <Text style={[styles.profileLinkText, { color: theme.accent }]}>View profile</Text>
          </Pressable>
        </View>
      )}
      </View>
    </SafeAreaView>
  );
}

/** A real clip plays; a poster image stays an image. */
function NoteVideo({ uri, poster }: { uri: string; poster?: string | null }) {
  const isClip = /\.(mp4|mov|m4v)(\?|$)/i.test(uri);
  if (!isClip) return <Image source={{ uri }} style={styles.video} />;
  if (poster) {
    return (
      <View style={{ marginTop: 10 }}>
        <ClipPlayer key={uri} uri={uri} />
      </View>
    );
  }
  return <ClipPlayer key={uri} uri={uri} />;
}

function ClipPlayer({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
  });
  return <VideoView player={player} style={styles.video} contentFit="cover" nativeControls />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'flex-end' },
  sheet: { flex: 1, maxHeight: '94%', borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden' },
  handle: { width: 38, height: 4, borderRadius: 2, backgroundColor: '#DBDBDB', alignSelf: 'center', marginTop: 8 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 18 },
  ring: { width: 89, height: 89, borderRadius: 45, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 85, height: 85, borderRadius: 43, backgroundColor: '#EFEFEF' },
  username: { fontSize: 16, fontWeight: '700', textAlign: 'center', marginTop: 10 },
  name: { fontSize: 12, textAlign: 'center', marginTop: 1 },
  bubble: {
    width: '100%',
    maxWidth: 300,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginTop: 18,
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  bubbleText: { fontSize: 16, lineHeight: 22, textAlign: 'center' },
  tail: { position: 'absolute', alignSelf: 'center', bottom: -6, width: 11, height: 11, borderRightWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, transform: [{ rotate: '45deg' }] },
  music: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 12, padding: 8, borderRadius: 10, backgroundColor: '#F2F7FC' },
  play: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  musicTitle: { fontSize: 12, fontWeight: '700' },
  musicArtist: { fontSize: 10, marginTop: 1 },
  progressTrack: { height: 2.5, borderRadius: 2, marginTop: 5, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#0095F6' },
  video: { width: '100%', height: 180, borderRadius: 10, marginTop: 10, backgroundColor: '#EFEFEF' },
  meta: { fontSize: 12, marginTop: 14 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 20 },
  reply: { flex: 1, minHeight: 44, borderRadius: 10, backgroundColor: '#0095F6', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  replyText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  profileLink: { paddingTop: 22 },
  profileLinkText: { fontSize: 14, fontWeight: '600' },
  expired: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 32 },
  expiredTitle: { fontSize: 18, fontWeight: '700' },
  expiredText: { fontSize: 13, textAlign: 'center', lineHeight: 18 },
  button: { marginTop: 10, minHeight: 44, borderRadius: 10, backgroundColor: '#000000', paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 14, fontWeight: '700' },
});
