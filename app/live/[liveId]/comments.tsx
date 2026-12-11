/**
 * Live comments — /live/:liveId/comments
 *
 * Deep link: instaclone://live/123/comments
 *
 * The full chat, newest at the bottom, with the same input as the stream. A tap
 * on a handle opens that profile. Reached from "View all comments" on the live.
 *
 * The list is the store's `comments`, so the stream, this screen and a second
 * device all read the same chat.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams } from 'expo-router';
import { LIVE, formatViewers } from '@/lib/mockLive';
import { TranslatedText } from '@/components/live/TranslatedText';
import { GiphyPickerSheet } from '@/components/giphy/GiphyPickerSheet';
import { gifPreview, isGifUrl } from '@/lib/giphy';
import { useLiveStore } from '@/store/liveStore';
import { go, goBack } from '@/utils/navigation';

export default function LiveCommentsScreen() {
  const { liveId } = useLocalSearchParams<{ liveId?: string }>();
  const session = useLiveStore((state) => state.session);
  const comments = useLiveStore((state) => state.comments);
  const viewers = useLiveStore((state) => state.viewers);
  const addComment = useLiveStore((state) => state.addComment);
  const joinLive = useLiveStore((state) => state.joinLive);
  const syncComments = useLiveStore((state) => state.syncComments);
  const [draft, setDraft] = useState('');
  const [gifOpen, setGifOpen] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    // A cold start on this link has no session yet: open the stream first.
    if (!session && typeof liveId === 'string') joinLive(liveId);
  }, [joinLive, liveId, session]);

  /* The chat is shared: pull new comments from the Worker while this screen is open. */
  useEffect(() => {
    if (!session?.id) return;
    void syncComments(session.id);
    const timer = setInterval(() => {
      void syncComments(session.id);
    }, 4000);
    return () => clearInterval(timer);
  }, [session?.id, syncComments]);

  useEffect(() => {
    scrollRef.current?.scrollToEnd({ animated: true });
  }, [comments.length]);

  const send = () => {
    if (!addComment(draft)) return;
    setDraft('');
  };

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable
            onPress={() => goBack(`/live/${liveId ?? ''}`)}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Back to the live">
            <Ionicons name="chevron-down" size={24} color={LIVE.text} />
          </Pressable>
          <View style={styles.headerCenter}>
            <Text style={styles.title}>Comments</Text>
            <Text style={styles.subtitle}>
              {comments.length} comments · {formatViewers(viewers)} watching
            </Text>
          </View>
          <View style={styles.iconButton} />
        </View>

        <ScrollView
          ref={scrollRef}
          style={styles.list}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled">
          {comments.length === 0 ? (
            <Text style={styles.empty}>No comments yet. Say hello first.</Text>
          ) : (
            comments.map((comment, index) => (
              <Pressable
                key={comment.id}
                onPress={() => go(`/profile/${comment.username}`)}
                style={styles.row}
                accessibilityRole="button"
                accessibilityLabel={`Open ${comment.username}`}>
                <Image source={{ uri: comment.avatar }} style={styles.avatar} />
                <View style={styles.rowBody}>
                  <Text style={styles.user}>
                    {comment.username}
                    {comment.fromHost ? <Text style={styles.hostTag}> HOST</Text> : null}
                  </Text>
                  {isGifUrl(comment.text) ? (
                    <Image source={{ uri: comment.text }} style={styles.commentGif} />
                  ) : (
                    <TranslatedText
                      liveId={String(liveId ?? session?.id ?? '')}
                      commentId={comment.id}
                      text={comment.text}
                      style={styles.text}
                      translate={index >= comments.length - 12}
                    />
                  )}
                </View>
              </Pressable>
            ))
          )}
        </ScrollView>

        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.inputBar}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Add a comment…"
              placeholderTextColor="rgba(255,255,255,0.6)"
              maxLength={200}
              returnKeyType="send"
              onSubmitEditing={send}
              accessibilityLabel="Comment"
              style={styles.input}
            />
            <Pressable
              onPress={() => setGifOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Send a GIF"
              style={styles.iconButton}>
              <Ionicons name="images-outline" size={22} color={LIVE.text} />
            </Pressable>
            <Pressable
              onPress={send}
              disabled={!draft.trim()}
              accessibilityRole="button"
              accessibilityLabel="Send comment"
              style={[styles.sendButton, { opacity: draft.trim() ? 1 : 0.4 }]}>
              <Text style={styles.sendText}>Post</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>

      <GiphyPickerSheet
        visible={gifOpen}
        mode="live"
        onClose={() => setGifOpen(false)}
        onPick={(gif) => {
          setGifOpen(false);
          addComment(gifPreview(gif));
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: LIVE.background },
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LIVE.border,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerCenter: { flex: 1, alignItems: 'center' },
  title: { color: LIVE.text, fontSize: 16, fontWeight: '700' },
  subtitle: { color: LIVE.muted, fontSize: 11, marginTop: 1 },
  list: { flex: 1 },
  listContent: { padding: 16, gap: 14, paddingBottom: 24 },
  empty: { color: LIVE.muted, fontSize: 14, textAlign: 'center', paddingTop: 40 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  avatar: { width: 32, height: 32, borderRadius: 16 },
  rowBody: { flex: 1 },
  user: { color: LIVE.text, fontSize: 13, fontWeight: '700' },
  hostTag: { color: LIVE.blue, fontSize: 10, fontWeight: '800' },
  text: { color: LIVE.text, fontSize: 14, lineHeight: 19, marginTop: 2 },
  commentGif: { width: 80, height: 80, borderRadius: 10, marginTop: 3, backgroundColor: '#111111' },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: LIVE.border,
  },
  input: {
    flex: 1,
    minHeight: 42,
    borderRadius: 21,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LIVE.border,
    paddingHorizontal: 14,
    color: LIVE.text,
    fontSize: 14,
  },
  sendButton: { minHeight: 42, paddingHorizontal: 14, justifyContent: 'center' },
  sendText: { color: LIVE.blue, fontSize: 14, fontWeight: '700' },
});
