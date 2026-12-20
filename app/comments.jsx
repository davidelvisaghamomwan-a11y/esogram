import { COMMENT_LIMIT, limitTextEdit } from '@/lib/textLimits';
import { useCallback, useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { createComment, fetchComments, fetchSessionUser } from '@/lib/api';
import { Avatar } from '@/components/Avatar';
import { daysSince } from '@/lib/feed';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import { type } from '@/lib/typography';

function ageLabel(comment) {
  const days = daysSince(comment.createdAt);
  return days === 0 ? '1h' : `${days}d`;
}

export default function CommentsScreen() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const { t } = useLanguage();
  const theme = useTheme();
  const { contentMax, safeBottom } = useLayout();
  // Android adds the keyboard height itself; iOS uses KeyboardAvoidingView.
  const keyboardPad = useKeyboardPadding();
  // Edge-to-edge: the keyboard does not shrink the window, so the
  // KeyboardAvoidingView below lifts the composer above the keys.
  const postId = typeof params.postId === 'string' ? params.postId : '';

  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [me, setMe] = useState(null);

  useEffect(() => {
    fetchSessionUser()
      .then((user) => setMe(user))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    fetchComments(postId)
      .then((next) => {
        if (active) {
          setComments(next);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [postId]);

  const handleSend = useCallback(async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setDraft('');
    try {
      const created = await createComment(postId, text);
      setComments((current) => [...current, created]);
    } catch {
      setDraft(text);
    } finally {
      setSending(false);
    }
  }, [draft, postId, sending]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Pressable
            onPress={() => router.back()}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Back">
            <Image
              source={require('@/assets/images/arrow-left.png')}
              style={[styles.headerIcon, { tintColor: theme.text }]}
            />
          </Pressable>
          <Text style={[styles.headerTitle, type.h3, { color: theme.text }]} numberOfLines={1}>
            {t.comments.title}
          </Text>
          <View style={styles.iconButton} />
        </View>

        <FlatList
          data={comments}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.list,
            { width: '100%', maxWidth: contentMax, alignSelf: 'center' },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            loading ? (
              <ActivityIndicator style={styles.loading} color={theme.textMuted} />
            ) : (
              <Text style={[styles.empty, { color: theme.textMuted }]}>{t.comments.empty}</Text>
            )
          }
          renderItem={({ item }) => (
            <View style={styles.comment}>
              <Avatar name={item.username} size={34} />
              <View style={styles.commentBody}>
                <Text style={[styles.commentText, { color: theme.text }]}>
                  <Text style={styles.commentUser}>{item.username} </Text>
                  {item.text}
                </Text>
                <Text style={[styles.commentMeta, type.caption, { color: theme.textMuted }]}>
                  {ageLabel(item)}
                </Text>
              </View>
            </View>
          )}
        />

        <View
          style={[
            styles.composer,
            {
              borderTopColor: theme.border,
              backgroundColor: theme.background,
              // The home bar sits under the field; the keyboard lifts the view.
              paddingBottom: Math.max(safeBottom, 10) + keyboardPad,
              maxWidth: contentMax,
              alignSelf: 'center',
              width: '100%',
            },
          ]}>
          <Avatar source={me?.avatar} name={me?.username} size={32} />
          <TextInput
            value={draft}
            onChangeText={(value) => setDraft(limitTextEdit(draft, value, COMMENT_LIMIT))}
            placeholder={t.comments.placeholder}
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.text }]}
            onSubmitEditing={handleSend}
            returnKeyType="send"
          />
          <Pressable
            onPress={handleSend}
            disabled={!draft.trim() || sending}
            style={styles.sendButton}
            accessibilityRole="button">
            <Text
              style={[
                styles.send,
                type.button,
                { color: draft.trim() && !sending ? theme.accent : theme.textMuted },
              ]}>
              {t.comments.post}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIcon: {
    width: 22,
    height: 22,
    resizeMode: 'contain',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
  },
  list: {
    padding: 14,
    paddingBottom: 24,
    flexGrow: 1,
  },
  comment: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  commentBody: {
    flex: 1,
    marginLeft: 10,
  },
  commentText: {
    fontSize: 13,
  },
  commentUser: {
    fontWeight: '700',
  },
  commentMeta: {
    marginTop: 3,
    fontSize: 11,
  },
  loading: {
    marginTop: 40,
  },
  empty: {
    marginTop: 40,
    textAlign: 'center',
    paddingHorizontal: 24,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    fontSize: 14,
    paddingVertical: 8,
  },
  sendButton: {
    minWidth: 48,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  send: {
    fontWeight: '700',
    fontSize: 13,
  },
});
