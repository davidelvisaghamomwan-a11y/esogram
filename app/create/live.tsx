/**
 * Create live — /create/live (instaclone://create/live)
 *
 * Title + audience -> Go Live -> viewers and comments stream in -> End Live
 * offers Share as Reel, Save to Archive or Delete.
 */
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useCreateStore, type CreateAudience } from '@/store/createStore';
import { useProfileStore } from '@/store/profileStore';
import { CreateHeader } from '@/components/create/ui';
import { ListRow, PrimaryButton, Sheet } from '@/components/profile/ui';
import { goBack, goReplace } from '@/utils/navigation';
import { guardRestrictedAction } from '@/lib/restrictedActions';

const AUDIENCES: CreateAudience[] = ['Everyone', 'Followers only', 'Close friends'];

const COMMENT_POOL: { username: string; text: string }[] = [
  { username: 'alex_travels', text: 'This is so good!' },
  { username: 'maya.codes', text: 'Lagos looks unreal 🔥' },
  { username: 'junopark', text: 'Greetings from Seoul' },
  { username: 'theo.builds', text: 'What camera do you use?' },
  { username: 'ninaa', text: 'adding this to my list' },
];

export default function CreateLiveScreen() {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const setKind = useCreateStore((state) => state.setKind);
  const media = useCreateStore((state) => state.media);
  const [permission, requestPermission] = useCameraPermissions();
  const [title, setTitle] = useState('');
  const [audience, setAudience] = useState<CreateAudience>('Everyone');
  const [audienceSheet, setAudienceSheet] = useState(false);
  const [live, setLive] = useState(false);
  const [viewers, setViewers] = useState(0);
  const [comments, setComments] = useState<{ username: string; text: string }[]>([]);
  const [draft, setDraft] = useState('');
  const [endSheet, setEndSheet] = useState(false);
  const [ended, setEnded] = useState(false);
  const tick = useRef(0);

  // Everything here is local: a live session only needs a running clock.
  useEffect(() => {
    if (!live) return;
    setViewers(3);
    const timer = setInterval(() => {
      tick.current += 1;
      setViewers((count) => count + (tick.current % 3 === 0 ? 2 : 1));
      if (tick.current % 4 === 0) {
        const next = COMMENT_POOL[(tick.current / 4 - 1) % COMMENT_POOL.length];
        setComments((list) => [...list.slice(-30), next]);
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [live]);

  const startLive = () => {
    if (!guardRestrictedAction('live')) return;
    if (!title.trim()) {
      setTitle('Live with me');
    }
    setKind('reel');
    setLive(true);
  };

  const endLive = () => {
    setLive(false);
    setEndSheet(true);
  };

  const shareAsReel = () => {
    setEndSheet(false);
    setEnded(true);
    // The stream becomes a reel; the reel screen takes over when there is no
    // saved recording, and the caption screen publishes the post.
    goReplace('/create/reel');
  };

  const saveToArchive = () => {
    setEndSheet(false);
    setEnded(true);
    setKind('post');
    goReplace(`/profile/${me}/archive`);
  };

  const remove = () => {
    setEndSheet(false);
    setEnded(true);
    goReplace(`/profile/${me}`);
  };

  if (!permission) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <CreateHeader title="Live" onBack={() => goBack('/profile')} />
        <View style={styles.center}>
          <Text style={{ color: theme.textMuted }}>Starting camera…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!permission.granted && !live) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <CreateHeader title="Live" onBack={() => goBack('/profile')} />
        <View style={styles.center}>
          <Ionicons name="videocam-outline" size={48} color={theme.textMuted} />
          <Text style={[styles.permText, { color: theme.textMuted }]}>Camera access is needed to go live.</Text>
          <PrimaryButton label="Allow camera" onPress={() => void requestPermission()} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.black} edges={['top']}>
      <View style={styles.headerRow}>
        <Pressable
          onPress={() => (live ? endLive() : goBack('/profile'))}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel={live ? 'End live' : 'Close'}>
          <Ionicons name={live ? 'close' : 'chevron-back'} size={26} color="#FFFFFF" />
        </Pressable>
        <View style={styles.liveBadge}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText}>{live ? `LIVE · ${viewers}` : 'READY'}</Text>
        </View>
        <View style={styles.iconButton} />
      </View>

      <View style={styles.stage}>
        {permission.granted ? (
          <CameraView style={StyleSheet.absoluteFill} facing="front" />
        ) : (
          <View style={styles.cameraFallback}>
            <Ionicons name="camera-outline" size={40} color="#FFFFFF" />
          </View>
        )}
        {ended ? (
          <View style={styles.endedBadge}>
            <Text style={styles.endedText}>Live ended</Text>
          </View>
        ) : null}

        {live ? (
          <ScrollView style={styles.comments} contentContainerStyle={{ gap: 6 }} pointerEvents="none">
            {comments.map((comment, index) => (
              <View key={`${comment.username}-${index}`} style={styles.commentRow}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{comment.username.slice(0, 1).toUpperCase()}</Text>
                </View>
                <Text style={styles.commentText} numberOfLines={2}>
                  <Text style={styles.commentUser}>{comment.username} </Text>
                  {comment.text}
                </Text>
              </View>
            ))}
          </ScrollView>
        ) : null}
      </View>

      {live ? (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.commentInputRow}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Add a comment…"
              placeholderTextColor="rgba(255,255,255,0.6)"
              style={styles.commentInput}
              onSubmitEditing={() => {
                const body = draft.trim();
                if (!body) return;
                setComments((list) => [...list, { username: me, text: body }]);
                setDraft('');
              }}
              returnKeyType="send"
            />
          </View>
          <View style={{ padding: 12 }}>
            <PrimaryButton label="End live" variant="danger" onPress={endLive} />
          </View>
        </KeyboardAvoidingView>
      ) : (
        <View style={styles.setup}>
          <Text style={styles.setupLabel}>Live title</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Add a title for your live"
            placeholderTextColor="rgba(255,255,255,0.55)"
            style={styles.titleInput}
            maxLength={80}
          />
          <Pressable
            onPress={() => setAudienceSheet(true)}
            style={styles.audienceRow}
            accessibilityRole="button"
            accessibilityLabel="Choose audience">
            <Ionicons name="people-outline" size={18} color="#FFFFFF" />
            <Text style={styles.audienceText}>{audience}</Text>
            <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
          </Pressable>
          <PrimaryButton label="Go live" onPress={startLive} />
          {media[0] ? (
            <View style={styles.mediaHint}>
              <Image source={{ uri: media[0].uri }} style={styles.mediaThumb} />
              <Text style={styles.mediaText}>Selected media will be used if you share as a reel.</Text>
            </View>
          ) : null}
        </View>
      )}

      <Sheet visible={audienceSheet} onClose={() => setAudienceSheet(false)} title="Who can watch">
        {AUDIENCES.map((item) => (
          <ListRow
            key={item}
            title={item}
            onPress={() => {
              setAudience(item);
              setAudienceSheet(false);
            }}
            right={audience === item ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : undefined}
          />
        ))}
      </Sheet>

      <Sheet visible={endSheet} onClose={() => setEndSheet(false)} title="Live ended">
        <ListRow title="Share as reel" icon="videocam-outline" onPress={shareAsReel} />
        <ListRow title="Save to archive" icon="archive-outline" onPress={saveToArchive} />
        <ListRow title="Delete" icon="trash-outline" destructive onPress={remove} />
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  black: { flex: 1, backgroundColor: '#000000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  permText: { fontSize: 14, textAlign: 'center' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ED4956',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFFFFF' },
  liveText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  stage: { flex: 1, margin: 12, borderRadius: 12, overflow: 'hidden', backgroundColor: '#111111' },
  cameraFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  comments: { position: 'absolute', left: 10, bottom: 10, maxHeight: '55%' },
  commentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  avatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  commentText: { color: '#FFFFFF', fontSize: 12, flexShrink: 1 },
  commentUser: { fontWeight: '700' },
  endedBadge: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  endedText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  setup: { padding: 16, gap: 10 },
  setupLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  titleInput: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontSize: 15,
  },
  audienceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  audienceText: { color: '#FFFFFF', flex: 1, fontSize: 14 },
  mediaHint: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  mediaThumb: { width: 36, height: 36, borderRadius: 4 },
  mediaText: { color: 'rgba(255,255,255,0.7)', fontSize: 11, flex: 1 },
  commentInputRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  commentInput: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
    color: '#FFFFFF',
    fontSize: 13,
  },
});
