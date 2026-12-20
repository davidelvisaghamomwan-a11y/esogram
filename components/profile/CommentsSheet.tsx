/**
 * Comment sheet for a post or a reel.
 *
 * Tapping a commenter's name closes the sheet and opens that profile, which is
 * the same route as `esogram://profile/:username`. Sending a comment calls
 * POST /posts/:id/comments through the store.
 */
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import type { PostComment } from '@/lib/profileData';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { useSuspendedStore } from '@/store/suspendedStore';
import { go } from '@/utils/navigation';
import { VerifiedInline } from '@/components/verified/VerifiedBadge';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import { useProfileViewer } from '@/components/profile/ProfileViewerContext';
import { fonts2026 } from '@/src/theme/fonts2026';

/** Shared empty list: a selector must return the same reference for a stable store. */
const NO_COMMENTS: never[] = [];

export function CommentsSheet({
  visible,
  postId,
  onClose,
  fallbackComments,
}: {
  visible: boolean;
  postId: string;
  onClose: () => void;
  /** Comments already fetched with the post, shown until new ones are added. */
  fallbackComments?: PostComment[];
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const profileViewer = useProfileViewer();
  // Edge-to-edge: the window never moves. KeyboardAvoidingView lifts the sheet.
  const bottomPad = Math.max(insets.bottom, 8) + useKeyboardPadding();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const addedComments = useProfileStore((state) => state.comments[postId] ?? NO_COMMENTS);
  const baseComments: PostComment[] = fallbackComments ?? [];
  const comments = addedComments.length
    ? [...baseComments.filter((item) => !addedComments.some((added) => added.id === item.id)), ...addedComments]
    : baseComments;
  const goneAccounts = useAccountDeleteStore((state) => state.gone);
  const publicStatuses = useSuspendedStore((state) => state.publicStatuses);
  const visibleComments = comments.filter(
    (comment) =>
      !goneAccounts[comment.username] &&
      publicStatuses[comment.username]?.status !== 'suspended'
  );
  const addComment = useProfileStore((state) => state.addComment);
  const [text, setText] = useState('');

  const send = () => {
    const body = text.trim();
    if (!body) return;
    addComment(postId, body);
    setText('');
  };

  const openProfile = (username: string) => {
    // Keep comment taps inside the profile viewer; close stays on the same post.
    if (profileViewer.active) return;
    onClose();
    go(`/profile/${username}`);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close comments" />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.background,
              borderColor: theme.border,
              paddingBottom: bottomPad,
            },
          ]}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.text }]}>Comments</Text>
            <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
              <Text style={[styles.closeText, { color: theme.text }]}>✕</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
            {visibleComments.length === 0 ? (
              <Text style={[styles.empty, { color: theme.textMuted }]}>No comments yet. Start the conversation.</Text>
            ) : (
              visibleComments.map((comment) => (
                <View key={comment.id} style={styles.comment}>
                  <EsogramAvatar
                    imageUrl={users[comment.username]?.avatar}
                    username={comment.username}
                    size={32}
                  />
                  <View style={styles.commentBody}>
                    <Text style={[styles.commentText, { color: theme.text }]}>
                      <Text
                        style={styles.username}
                        onPress={() => openProfile(comment.username)}
                        suppressHighlighting>
                        {comment.username}
                      </Text>
                      <VerifiedInline
                        username={comment.username}
                        isVerified={Boolean(users[comment.username]?.isVerified || comment.isVerified)}
                        size={12}
                      />{' '}
                      {comment.text}
                    </Text>
                    <Text style={[styles.meta, { color: theme.textMuted }]}>
                      {new Date(comment.createdAt).toLocaleDateString()}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </ScrollView>

          <View style={[styles.inputRow, { borderTopColor: theme.border }]}>
            <EsogramAvatar imageUrl={users[me]?.avatar} username={me} size={32} />
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Add a comment…"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text }]}
              onSubmitEditing={send}
              returnKeyType="send"
            />
            <Pressable onPress={send} disabled={!text.trim()} accessibilityRole="button">
              <Text style={[styles.send, { color: text.trim() ? theme.accent : theme.textMuted }]}>Post</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0, 0, 0, 0.45)' },
  sheet: {
    maxHeight: '56%',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 12,
  },
  title: { fontFamily: fonts2026.sansBold, fontSize: 15 },
  close: { position: 'absolute', right: 8, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 17 },
  list: { paddingHorizontal: 14, paddingBottom: 8, flexGrow: 1 },
  empty: { fontSize: 14, textAlign: 'center', paddingVertical: 24 },
  comment: { flexDirection: 'row', gap: 10, paddingVertical: 8 },
  avatar: { width: 32, height: 32, borderRadius: 16 },
  commentBody: { flex: 1 },
  commentText: { fontSize: 13, lineHeight: 18 },
  username: { fontWeight: '700' },
  meta: { fontSize: 12, marginTop: 3 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, fontSize: 14, minHeight: 40 },
  send: { fontFamily: fonts2026.sansBold, fontSize: 14 },
});
