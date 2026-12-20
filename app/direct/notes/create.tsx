/**
 * Create note — /direct/notes/create (esogram://direct/notes/create)
 *
 * A small sheet-like screen: avatar, bubble preview, 60-character input, emoji,
 * Text / Music / Video type, audience and Share. A second note replaces the
 * first after an Alert, and the 24-hour timer starts again.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useTheme } from '@/lib/theme';
import { useNotesStore, type NoteAudience, type NoteType } from '@/store/notesStore';
import { useProfileStore } from '@/store/profileStore';
import { Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

const EMOJI = ['💬', '✨', '🌙', '🔥', '🌊', '☕', '🎧', '❤️', '😂', '📍'];

export default function CreateNoteScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{
    text?: string;
    emoji?: string;
    musicId?: string;
    musicTitle?: string;
    musicArtist?: string;
    audience?: string;
    noteType?: string;
  }>();
  const me = useProfileStore((state) => state.me);
  const avatar = useProfileStore((state) => state.users[state.me]?.avatar);
  const hydrate = useNotesStore((state) => state.hydrate);
  const mine = useNotesStore((state) => state.mine());
  const addNote = useNotesStore((state) => state.addNote);
  const deleteNote = useNotesStore((state) => state.deleteNote);
  const allowReplies = useNotesStore((state) => state.allowReplies);

  const [text, setText] = useState(typeof params.text === 'string' ? params.text : mine?.text ?? '');
  const [emoji, setEmoji] = useState(typeof params.emoji === 'string' && params.emoji ? params.emoji : '💬');
  const [type, setType] = useState<NoteType>(
    params.noteType === 'music' || params.noteType === 'video' || params.noteType === 'text'
      ? params.noteType
      : mine?.videoUrl
        ? 'video'
        : mine?.music
          ? 'music'
          : 'text'
  );
  const [musicId, setMusicId] = useState<string | undefined>(
    typeof params.musicId === 'string' ? params.musicId : mine?.music?.audioId
  );
  const [musicTitle, setMusicTitle] = useState<string>(
    typeof params.musicTitle === 'string' ? params.musicTitle : mine?.music?.title ?? ''
  );
  const [musicArtist, setMusicArtist] = useState<string>(
    typeof params.musicArtist === 'string' ? params.musicArtist : mine?.music?.artist ?? ''
  );
  const [videoUrl, setVideoUrl] = useState<string | null>(mine?.videoUrl ?? null);
  const [videoPoster, setVideoPoster] = useState<string | null>(mine?.videoPoster ?? null);
  const [audience, setAudience] = useState<NoteAudience>(
    params.audience === 'close' ? 'close' : mine?.audience ?? 'followers'
  );
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [audienceOpen, setAudienceOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recorded, setRecorded] = useState<string | null>(null);
  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const { notice, show } = useNotice();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (typeof params.musicId === 'string' && params.musicId) {
      setMusicId(params.musicId);
      if (typeof params.musicTitle === 'string') setMusicTitle(params.musicTitle);
      if (typeof params.musicArtist === 'string') setMusicArtist(params.musicArtist);
    }
  }, [params.musicId, params.musicTitle, params.musicArtist]);

  const music = musicId ? { id: musicId, title: musicTitle || 'Music', artist: musicArtist } : undefined;

  // Keep the draft while the music picker is open. It replaces itself with this
  // screen, so the text has to travel in the URL.
  const openMusic = () => {
    const query = new URLSearchParams({
      text,
      emoji,
      audience,
      noteType: 'music',
    }).toString();
    go(`/direct/notes/music?${query}`);
  };

  const save = () => {
    const clean = text.trim();
    if (!clean && !music && !videoUrl) return;
    const write = () => {
      addNote({
        text: clean ? `${emoji} ${clean}` : emoji,
        music:
          type === 'music' && music
            ? { title: music.title, artist: music.artist, audioId: music.id }
            : null,
        videoUrl: type === 'video' ? videoUrl : null,
        videoPoster: type === 'video' ? videoPoster : null,
        audience,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      show('Note shared');
      setTimeout(() => goBack('/direct/inbox'), 650);
    };
    if (mine) {
      Alert.alert('Replace your note?', 'Your current note will be removed. The new one lasts 24 hours.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Replace',
          onPress: () => {
            deleteNote(mine.id);
            write();
          },
        },
      ]);
      return;
    }
    write();
  };

  /**
   * Selfie video: front camera by default, hold the shutter, 5 seconds max.
   * The clip is local until Share; no upload is needed for the demo.
   */
  const openCamera = async () => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Alert.alert('Camera permission', 'Allow camera access in Settings to record a video note.');
        return;
      }
    }
    setRecorded(null);
    setCameraOpen(true);
  };

  const makePoster = async (uri: string) => {
    try {
      const thumb = await VideoThumbnails.getThumbnailAsync(uri, { time: 0, quality: 0.7 });
      setVideoPoster(thumb.uri);
    } catch {
      setVideoPoster(null);
    }
  };

  const startRecording = async () => {
    if (!cameraRef.current || recording) return;
    setRecording(true);
    try {
      const result = await cameraRef.current.recordAsync({ maxDuration: 5 });
      if (result?.uri) {
        setRecorded(result.uri);
        void makePoster(result.uri);
      }
    } catch {
      // The camera may be unavailable on a simulator; keep the sheet open.
    } finally {
      setRecording(false);
    }
  };

  const stopRecording = () => {
    if (!recording) return;
    cameraRef.current?.stopRecording();
  };

  const pickVideo = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      videoMaxDuration: 5,
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0]) {
      setVideoUrl(result.assets[0].uri);
      setType('video');
      void makePoster(result.assets[0].uri);
      setCameraOpen(false);
    }
  };

  const canShare = Boolean(text.trim() || music || videoUrl);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: '#000000CC' }]} edges={['top']}>
      <Pressable style={styles.backdrop} onPress={() => goBack('/direct/inbox')} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: theme.background }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Pressable onPress={() => goBack('/direct/inbox')} style={styles.icon} accessibilityLabel="Cancel">
            <Ionicons name="close" size={24} color={theme.text} />
          </Pressable>
          <Text style={[styles.title, { color: theme.text }]}>{mine ? 'Edit note' : 'New note'}</Text>
          <Pressable
            onPress={save}
            disabled={!canShare}
            style={styles.share}
            accessibilityRole="button"
            accessibilityLabel="Share note">
            <Text style={[styles.shareText, { color: canShare ? '#0095F6' : theme.textMuted }]}>Share</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.previewRow}>
            <View style={[styles.bubble, { backgroundColor: theme.background, borderColor: '#DBDBDB' }]}>
              <Text style={[styles.bubbleText, { color: theme.text }]} numberOfLines={2}>
                {emoji} {text || 'Share a thought...'}
              </Text>
              {type === 'music' && music ? (
                <View style={styles.musicLine}>
                  <Ionicons name="musical-notes" size={11} color="#0095F6" />
                  <Text style={styles.musicText} numberOfLines={1}>{music.title}</Text>
                </View>
              ) : null}
              {type === 'video' && (videoPoster || videoUrl) ? (
                videoPoster ? (
                  <Image source={{ uri: videoPoster }} style={styles.previewVideo} />
                ) : (
                  <View style={[styles.previewVideo, styles.previewVideoDark]}>
                    <Ionicons name="videocam" size={20} color="#FFFFFF" />
                  </View>
                )
              ) : null}
              <View style={[styles.tail, { backgroundColor: theme.background, borderColor: '#DBDBDB' }]} />
            </View>
            <View style={[styles.avatarRing, { borderColor: '#DBDBDB' }]}>
              <Image source={{ uri: avatar }} style={styles.avatar} />
            </View>
            <Text style={[styles.username, { color: theme.textMuted }]}>{me}</Text>
          </View>

          <View style={styles.types}>
            {(['text', 'music', 'video'] as NoteType[]).map((item) => (
              <Pressable
                key={item}
                onPress={() => {
                  setType(item);
                  if (item === 'music' && !musicId) openMusic();
                  if (item === 'video' && !videoUrl) void openCamera();
                }}
                style={[styles.type, { borderColor: type === item ? '#0095F6' : theme.border }]}
                accessibilityRole="tab"
                accessibilityState={{ selected: type === item }}>
                <Ionicons
                  name={item === 'text' ? 'text-outline' : item === 'music' ? 'musical-notes-outline' : 'videocam-outline'}
                  size={16}
                  color={type === item ? '#0095F6' : theme.textMuted}
                />
                <Text style={[styles.typeText, { color: type === item ? '#0095F6' : theme.text }]}>
                  {item === 'text' ? 'Text' : item === 'music' ? 'Music' : 'Video'}
                </Text>
              </Pressable>
            ))}
          </View>

          <TextInput
            value={text}
            onChangeText={(value) => setText(value.slice(0, 60))}
            placeholder="Share a thought..."
            placeholderTextColor={theme.textMuted}
            multiline
            autoFocus
            style={[styles.input, { color: theme.text, borderColor: '#DBDBDB' }]}
            accessibilityLabel="Note text"
          />
          <View style={styles.counterRow}>
            <Pressable
              onPress={() => setEmojiOpen(true)}
              style={[styles.emojiButton, { borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel="Open emoji picker">
              <Text style={styles.emojiButtonText}>{emoji}</Text>
            </Pressable>
            <Text style={[styles.counter, { color: theme.textMuted }]}>{text.length}/60</Text>
          </View>

          {type === 'music' ? (
            <Pressable
              onPress={openMusic}
              style={[styles.row, { borderColor: theme.border }]}
              accessibilityRole="button">
              <Ionicons name="musical-notes-outline" size={20} color="#0095F6" />
              <Text style={[styles.rowText, { color: theme.text }]} numberOfLines={1}>
                {music ? `${music.title} · ${music.artist}` : 'Add music'}
              </Text>
              {music ? (
                <Pressable
                  onPress={() => {
                    setMusicId(undefined);
                    setMusicTitle('');
                    setMusicArtist('');
                  }}
                  hitSlop={8}
                  accessibilityLabel="Remove music">
                  <Ionicons name="close" size={18} color={theme.textMuted} />
                </Pressable>
              ) : (
                <Ionicons name="chevron-forward" size={17} color={theme.textMuted} />
              )}
            </Pressable>
          ) : null}

          {type === 'video' ? (
            <Pressable
              onPress={() => void openCamera()}
              style={[styles.row, { borderColor: theme.border }]}
              accessibilityRole="button">
              <Ionicons name="videocam-outline" size={20} color="#0095F6" />
              <Text style={[styles.rowText, { color: theme.text }]}>
                {videoUrl ? 'Change 5s video' : 'Record a 5s video'}
              </Text>
              {videoUrl ? (
                <Pressable
                  onPress={() => {
                    setVideoUrl(null);
                    setVideoPoster(null);
                  }}
                  hitSlop={8}
                  accessibilityLabel="Remove video">
                  <Ionicons name="close" size={18} color={theme.textMuted} />
                </Pressable>
              ) : (
                <Ionicons name="chevron-forward" size={17} color={theme.textMuted} />
              )}
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => setAudienceOpen(true)}
            style={[styles.row, { borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel="Change audience">
            <Ionicons name="people-outline" size={20} color={theme.text} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowText, { color: theme.text }]}>
                {audience === 'close' ? 'Close Friends Only' : 'Followers You Follow Back'}
              </Text>
              <Text style={[styles.rowSub, { color: theme.textMuted }]}>
                Replies: {allowReplies === 'off' ? 'Off' : allowReplies === 'everyone' ? 'Everyone' : 'Followers'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={theme.textMuted} />
          </Pressable>
        </ScrollView>
      </View>

      <Sheet visible={emojiOpen} onClose={() => setEmojiOpen(false)} title="Emoji">
        <View style={styles.emojiGrid}>
          {EMOJI.map((item) => (
            <Pressable
              key={item}
              onPress={() => {
                setEmoji(item);
                setEmojiOpen(false);
              }}
              style={[styles.emojiCell, { backgroundColor: emoji === item ? '#E7F3FF' : theme.surface }]}
              accessibilityRole="button"
              accessibilityLabel={`Use ${item}`}>
              <Text style={styles.emojiCellText}>{item}</Text>
            </Pressable>
          ))}
        </View>
      </Sheet>

      <Sheet visible={audienceOpen} onClose={() => setAudienceOpen(false)} title="Who can see this note?">
        <Pressable
          onPress={() => {
            setAudience('followers');
            setAudienceOpen(false);
          }}
          style={[styles.audienceRow, { borderBottomColor: theme.border }]}
          accessibilityRole="button">
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowText, { color: theme.text }]}>Followers You Follow Back</Text>
            <Text style={[styles.rowSub, { color: theme.textMuted }]}>People who follow you and you follow back.</Text>
          </View>
          {audience === 'followers' ? <Ionicons name="checkmark" size={20} color="#0095F6" /> : null}
        </Pressable>
        <Pressable
          onPress={() => {
            setAudience('close');
            setAudienceOpen(false);
          }}
          style={[styles.audienceRow, { borderBottomColor: theme.border }]}
          accessibilityRole="button">
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowText, { color: theme.text }]}>Close Friends Only</Text>
            <Text style={[styles.rowSub, { color: theme.textMuted }]}>Only the people on your close friends list.</Text>
          </View>
          {audience === 'close' ? <Ionicons name="checkmark" size={20} color="#0095F6" /> : null}
        </Pressable>
      </Sheet>

      <Modal visible={cameraOpen} animationType="slide" onRequestClose={() => setCameraOpen(false)}>
        <View style={styles.cameraScreen}>
          {recorded ? (
            <RecordedClip uri={recorded} />
          ) : (
            <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="front" mode="video" />
          )}
          <SafeAreaView style={styles.cameraTop} edges={['top']}>
            <Pressable
              onPress={() => {
                stopRecording();
                setCameraOpen(false);
              }}
              style={styles.cameraClose}
              accessibilityRole="button"
              accessibilityLabel="Close camera">
              <Ionicons name="close" size={26} color="#FFFFFF" />
            </Pressable>
            <Text style={styles.cameraTitle}>Video note</Text>
            <View style={{ width: 44 }} />
          </SafeAreaView>

          {recorded ? (
            <View style={styles.cameraActions}>
              <Pressable
                onPress={() => setRecorded(null)}
                style={styles.retake}
                accessibilityRole="button"
                accessibilityLabel="Retake video">
                <Text style={styles.retakeText}>Retake</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setVideoUrl(recorded);
                  setType('video');
                  setCameraOpen(false);
                }}
                style={styles.use}
                accessibilityRole="button"
                accessibilityLabel="Use video">
                <Text style={styles.useText}>Use</Text>
              </Pressable>
            </View>
          ) : (
            <SafeAreaView style={styles.cameraBottom} edges={['bottom']}>
              <Text style={styles.cameraHint}>{recording ? 'Recording… release to stop' : 'Hold to record · 5s max'}</Text>
              <Pressable
                onPressIn={() => void startRecording()}
                onPressOut={stopRecording}
                style={[styles.shutter, recording && styles.shutterActive]}
                accessibilityRole="button"
                accessibilityLabel="Hold to record a 5 second video">
                {recording ? <ActivityIndicator color="#FFFFFF" /> : <View style={styles.shutterInner} />}
              </Pressable>
              <Pressable
                onPress={() => void pickVideo()}
                style={styles.library}
                accessibilityRole="button"
                accessibilityLabel="Choose a video from the library">
                <Text style={styles.libraryText}>Library</Text>
              </Pressable>
            </SafeAreaView>
          )}
        </View>
      </Modal>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

function RecordedClip({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.play();
  });
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject },
  sheet: { borderTopLeftRadius: 18, borderTopRightRadius: 18, maxHeight: '92%' },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  share: { minWidth: 64, height: 48, alignItems: 'flex-end', justifyContent: 'center', paddingRight: 14 },
  shareText: { fontSize: 15, fontWeight: '700' },
  body: { padding: 16, paddingBottom: 40 },
  previewRow: { alignItems: 'center', paddingTop: 4, paddingBottom: 8 },
  bubble: {
    maxWidth: 120,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 9,
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  bubbleText: { fontSize: 12, lineHeight: 15, textAlign: 'center' },
  tail: { position: 'absolute', alignSelf: 'center', bottom: -5, width: 9, height: 9, borderRightWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, transform: [{ rotate: '45deg' }] },
  avatarRing: { width: 69, height: 69, borderRadius: 35, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 65, height: 65, borderRadius: 33, backgroundColor: '#EFEFEF' },
  username: { fontSize: 12, marginTop: 4 },
  musicLine: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4, justifyContent: 'center' },
  musicText: { fontSize: 10, color: '#0095F6', maxWidth: 90 },
  previewVideo: { width: 100, height: 60, borderRadius: 6, marginTop: 5 },
  previewVideoDark: { backgroundColor: '#262626', alignItems: 'center', justifyContent: 'center' },
  types: { flexDirection: 'row', gap: 8, marginTop: 10 },
  type: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderWidth: 1, borderRadius: 10, minHeight: 38 },
  typeText: { fontSize: 12, fontWeight: '600' },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, minHeight: 76, padding: 12, fontSize: 15, marginTop: 14, textAlignVertical: 'top' },
  counterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  emojiButton: { width: 38, height: 38, borderRadius: 19, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  emojiButtonText: { fontSize: 19 },
  counter: { fontSize: 11 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 54, marginTop: 8 },
  rowText: { fontSize: 14, fontWeight: '600' },
  rowSub: { fontSize: 12, marginTop: 2 },
  emojiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  emojiCell: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  emojiCellText: { fontSize: 23 },
  audienceRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  cameraScreen: { flex: 1, backgroundColor: '#000000' },
  cameraTop: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, backgroundColor: 'rgba(0,0,0,0.35)' },
  cameraClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  cameraTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  cameraBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingBottom: 24, backgroundColor: 'rgba(0,0,0,0.35)' },
  cameraHint: { color: '#FFFFFF', fontSize: 13, marginTop: 18 },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  shutterActive: { borderColor: '#ED4956' },
  shutterInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#ED4956' },
  library: { marginTop: 12, paddingHorizontal: 14, paddingVertical: 6 },
  libraryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  cameraActions: { position: 'absolute', left: 0, right: 0, bottom: 34, flexDirection: 'row', justifyContent: 'center', gap: 12 },
  retake: { minHeight: 44, paddingHorizontal: 22, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#FFFFFF' },
  retakeText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  use: { minHeight: 44, paddingHorizontal: 30, borderRadius: 10, backgroundColor: '#0095F6', alignItems: 'center', justifyContent: 'center' },
  useText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
