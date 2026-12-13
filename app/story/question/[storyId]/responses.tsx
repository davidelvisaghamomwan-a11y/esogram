/**
 * Story responses — /story/question/:storyId/responses
 *
 * The poster's list for one question sticker: the story preview, "Responses
 * (n)", then every answer newest first. A tap opens the reply sheet; Send
 * stores the reply and shares the answer back as a new story.
 *
 * Answers come from `GET /api/stories/:storyId/question/answers`, which only
 * the poster may call.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { QuestionSticker } from '@/components/QuestionSticker';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { answerTimeAgo } from '@/lib/questionDraft';
import { useTheme } from '@/lib/theme';
import { useNotificationStore } from '@/store/notificationStore';
import { useStoryStore } from '@/store/storyStore';
import {
  getQuestionAnswers,
  replyToAnswer,
  type QuestionAnswer,
} from '@/utils/cloudflareApi';

function flash(text: string) {
  useNotificationStore.getState().flash(text);
}

export default function StoryResponsesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  const window = useWindowDimensions();
  const params = useLocalSearchParams<{ storyId?: string }>();
  const storyId = typeof params.storyId === 'string' ? params.storyId : '';

  const stories = useStoryStore((state) => state.stories);
  const story = useMemo(() => {
    for (const list of Object.values(stories)) {
      const row = list.find((item) => item.id === storyId || item.remoteId === storyId);
      if (row) return row;
    }
    return null;
  }, [stories, storyId]);

  const questionSticker = story?.stickers.find((sticker) => sticker.type === 'question');
  const questionText = questionSticker?.type === 'question' ? questionSticker.question : 'Ask me anything';
  const stickerColor = questionSticker?.type === 'question' ? questionSticker.color : 'gradient';

  const [answers, setAnswers] = useState<QuestionAnswer[]>([]);
  const [loading, setLoading] = useState(true);
  const [replyingTo, setReplyingTo] = useState<QuestionAnswer | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!storyId) {
      setLoading(false);
      return () => {
        alive = false;
      };
    }
    // A slow Worker must not keep the list blank for ever.
    let settled = false;
    const finish = (rows: QuestionAnswer[] | null) => {
      if (!alive || settled) return;
      settled = true;
      setAnswers(rows ?? []);
      setLoading(false);
    };
    getQuestionAnswers(storyId).then(finish).catch(() => finish([]));
    const timer = setTimeout(() => finish([]), 6000);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [storyId]);

  const previewHeight = Math.max(220, Math.min(360, window.height * 0.36));
  const previewWidth = previewHeight * (9 / 16);
  const stickerScale = Math.max(0.5, Math.min(1, (previewWidth - 8) / 290));

  const close = () => (router.canGoBack() ? router.back() : router.replace('/home'));

  const sendReply = async () => {
    const text = replyText.trim();
    if (!text || !replyingTo || sending) return;
    setSending(true);
    const answer = replyingTo;
    const ok = await replyToAnswer(storyId, answer.answerId, text, {
      questionText,
      stickerColor,
    });
    setSending(false);
    setReplyingTo(null);
    setReplyText('');
    setAnswers((list) =>
      list.map((row) =>
        row.answerId === answer.answerId
          ? { ...row, replyText: text, repliedAt: new Date().toISOString() }
          : row
      )
    );
    flash(ok ? 'Reply added to your story' : 'Saved on this device');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top', 'left', 'right']}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={close}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }, bold]} numberOfLines={1}>
          Story Responses
        </Text>
        <View style={styles.headerButton} />
      </View>

      <FlatList
        data={answers}
        keyExtractor={(item) => item.answerId || item.username}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={
          <View>
            {/* The story photo with the sticker the answers belong to. */}
            <View
              style={[
                styles.preview,
                { width: previewWidth, height: previewHeight, backgroundColor: colors.mediaBackground },
              ]}
            >
              {story?.image ? (
                <Image source={{ uri: story.image }} style={styles.previewImage} resizeMode="cover" accessibilityLabel="Story photo" />
              ) : (
                <View style={styles.previewEmpty}>
                  <Ionicons name="image-outline" size={32} color={colors.overlayMuted} />
                </View>
              )}
              <View style={[styles.previewSticker, { transform: [{ scale: stickerScale }] }]}>
                <QuestionSticker question={questionText} color={stickerColor} preview />
              </View>
            </View>

            <View style={styles.listHeader}>
              <Text style={[styles.listTitle, { color: colors.text }, bold]}>
                {`Responses (${answers.length})`}
              </Text>
              <Text style={[styles.sort, { color: colors.textMuted }]}>Most recent</Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          loading ? null : (
            <View style={styles.empty}>
              <Ionicons name="chatbubbles-outline" size={36} color={colors.textMuted} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No answers yet</Text>
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                Answers to this question appear here.
              </Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => {
              setReplyText('');
              setReplyingTo(item);
            }}
            style={styles.row}
            accessibilityRole="button"
            accessibilityLabel={`Reply to ${item.username}`}
          >
            <View style={styles.rowTop}>
              {item.avatarUrl ? (
                <Image source={{ uri: item.avatarUrl }} style={styles.avatar} accessibilityLabel={`${item.username} photo`} />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: colors.surface }]}>
                  <Text style={[styles.avatarLetter, { color: colors.text }]}>
                    {item.username.slice(0, 1).toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={styles.rowBody}>
                <View style={styles.nameRow}>
                  <Text style={[styles.username, { color: colors.text }, bold]} numberOfLines={1}>
                    {`@${item.username}`}
                  </Text>
                  <Text style={[styles.time, { color: colors.textMuted }]}>
                    {` · ${answerTimeAgo(item.createdAt)}`}
                  </Text>
                </View>
                <Text style={[styles.answerText, { color: colors.text }]}>{item.answerText}</Text>
              </View>
            </View>

            {item.replyText ? (
              <View style={[styles.replyCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.replyMeta, bold]}>
                  {`You replied · ${answerTimeAgo(item.repliedAt)}`}
                </Text>
                <Text style={[styles.replyText, { color: colors.text }]}>{item.replyText}</Text>
              </View>
            ) : null}
          </Pressable>
        )}
      />

      {/* Reply sheet: the answer goes back as a story of its own. */}
      <Modal
        visible={Boolean(replyingTo)}
        transparent
        animationType="slide"
        onRequestClose={() => setReplyingTo(null)}
      >
        <Pressable style={styles.backdrop} onPress={() => setReplyingTo(null)} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={[styles.sheet, { backgroundColor: colors.elevated, paddingBottom: insets.bottom + 16 }]}>
            <View style={[styles.handle, { backgroundColor: colors.border }]} />
            <Text style={[styles.sheetTitle, { color: colors.text }, bold]}>
              {`Reply to @${replyingTo?.username ?? ''}`}
            </Text>
            <View style={styles.inputRow}>
              <TextInput
                value={replyText}
                onChangeText={setReplyText}
                placeholder={`Reply to @${replyingTo?.username ?? ''}…`}
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.input }]}
                autoFocus
                returnKeyType="send"
                onSubmitEditing={() => void sendReply()}
                accessibilityLabel="Reply text"
              />
              <TouchableOpacity
                onPress={() => void sendReply()}
                disabled={!replyText.trim() || sending}
                style={[styles.sendButton, { backgroundColor: replyText.trim() ? colors.accent : colors.border }]}
                accessibilityRole="button"
                accessibilityLabel="Send reply"
              >
                <Ionicons name="paper-plane" size={18} color={colors.onAccent} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.note, { color: colors.textMuted }]}>
              Your reply goes to your story with this answer on the sticker.
            </Text>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, fontSize: 24, fontWeight: '700', textAlign: 'center' },
  preview: {
    borderRadius: 16,
    overflow: 'hidden',
    alignSelf: 'center',
    marginVertical: 16,
    justifyContent: 'flex-end',
  },
  previewImage: { ...StyleSheet.absoluteFillObject, width: undefined, height: undefined },
  previewEmpty: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  previewSticker: { alignSelf: 'center', marginBottom: 18 },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  listTitle: { fontSize: 20, fontWeight: '700' },
  sort: { fontSize: 15 },
  row: { paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  rowTop: { flexDirection: 'row', gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { fontSize: 18, fontWeight: '700' },
  rowBody: { flex: 1, gap: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  username: { fontSize: 18, fontWeight: '700' },
  time: { fontSize: 15 },
  answerText: { fontSize: 16, lineHeight: 22 },
  replyCard: {
    marginLeft: 56,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 4,
  },
  replyMeta: { color: '#1877F2', fontSize: 16, fontWeight: '700' },
  replyText: { fontSize: 15, lineHeight: 20 },
  empty: { alignItems: 'center', paddingTop: 48, gap: 8 },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  emptyText: { fontSize: 14, textAlign: 'center', paddingHorizontal: 32 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 12,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2 },
  sheetTitle: { fontSize: 18, fontWeight: '700' },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    minHeight: 48,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    fontSize: 15,
  },
  sendButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  note: { fontSize: 13 },
});
