/**
 * Report a comment — /comments/:commentId/report
 *
 * Deep link: esogram://comments/456/report
 *
 * Five reasons, one choice, then Submit. Submitting writes
 * POST /comments/:id/report, hides the comment for you and shows a thank-you
 * toast. Nothing here tells the other person who reported them.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import {
  COMMENT_REPORT_REASONS,
  type CommentReportReason,
} from '@/lib/mockComments';
import { commentById, useCommentStore } from '@/store/commentStore';
import { useProfileStore } from '@/store/profileStore';
import { Notice, useNotice } from '@/components/profile/ui';
import { submitPlatformReport, type PlatformReportInput } from '@/lib/api';
import { goBack } from '@/utils/navigation';

const API_REASON: Record<CommentReportReason, PlatformReportInput['reason']> = {
  spam: 'spam',
  harassment: 'harassment',
  bullying: 'bullying',
  threats: 'threats',
  hate: 'hate',
  other: 'other',
};

export default function ReportCommentScreen() {
  const { commentId: raw } = useLocalSearchParams<{ commentId?: string }>();
  const commentId = typeof raw === 'string' ? raw : '';
  const theme = useTheme();

  const comments = useCommentStore((state) => state.comments);
  const reportComment = useCommentStore((state) => state.reportComment);
  const users = useProfileStore((state) => state.users);
  const { notice, show } = useNotice();

  const [reason, setReason] = useState<CommentReportReason | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const comment = commentById(comments, commentId);

  const submit = async () => {
    if (!reason || !comment || sending) return;
    setSending(true);
    setError('');
    try {
      await submitPlatformReport({
        content_type: 'comment',
        content_id: comment.id,
        reason: API_REASON[reason],
      });
      reportComment(comment.id, reason);
      show('Thanks for reporting. We will review it.');
      setTimeout(() => goBack('/home'), 700);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not send report. Try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/home')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={24} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Report comment</Text>
        <View style={styles.iconButton} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {comment ? (
          <View style={[styles.preview, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Image source={{ uri: users[comment.username]?.avatar }} style={styles.avatar} />
            <View style={styles.previewBody}>
              <Text style={[styles.username, { color: theme.text }]}>{comment.username}</Text>
              <Text style={[styles.text, { color: theme.textMuted }]} numberOfLines={3}>
                {comment.text}
              </Text>
            </View>
          </View>
        ) : (
          <Text style={[styles.text, { color: theme.textMuted }]}>This comment was deleted.</Text>
        )}

        <Text style={[styles.section, { color: theme.textMuted }]}>Why are you reporting this?</Text>

        {COMMENT_REPORT_REASONS.map((option) => {
          const active = reason === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => setReason(option.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              accessibilityLabel={option.label}
              style={[styles.reason, { borderBottomColor: theme.border }]}>
              <View style={styles.reasonBody}>
                <Text style={[styles.reasonTitle, { color: theme.text }]}>{option.label}</Text>
                <Text style={[styles.reasonBodyText, { color: theme.textMuted }]}>
                  {option.body}
                </Text>
              </View>
              <Ionicons
                name={active ? 'radio-button-on' : 'radio-button-off'}
                size={20}
                color={active ? theme.accent : theme.border}
              />
            </Pressable>
          );
        })}

        {error ? <Text style={{ color: theme.danger, marginTop: 12 }}>{error}</Text> : null}
        <Pressable
          onPress={() => void submit()}
          disabled={!reason || !comment || sending}
          accessibilityRole="button"
          accessibilityLabel="Submit report"
          style={({ pressed }) => [
            styles.submit,
            {
              backgroundColor: theme.accent,
              opacity: !reason || !comment || sending ? 0.45 : pressed ? 0.85 : 1,
            },
          ]}>
          <Text style={styles.submitText}>{sending ? 'Sending…' : 'Submit'}</Text>
        </Pressable>

        <View style={styles.noteRow}>
          <Ionicons name="shield-outline" size={15} color={theme.textMuted} />
          <Text style={[styles.note, { color: theme.textMuted }]}>
            The comment is hidden from you after the report. The author is not told.
          </Text>
        </View>
      </ScrollView>
      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 15, fontWeight: '700' },
  content: { padding: 16, paddingBottom: 40 },
  preview: {
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 18,
  },
  avatar: { width: 30, height: 30, borderRadius: 15 },
  previewBody: { flex: 1 },
  username: { fontSize: 12, fontWeight: '700' },
  text: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  section: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 52,
  },
  reasonBody: { flex: 1 },
  reasonTitle: { fontSize: 15 },
  reasonBodyText: { fontSize: 12, marginTop: 2 },
  submit: {
    marginTop: 22,
    minHeight: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  noteRow: { flexDirection: 'row', gap: 6, paddingTop: 14 },
  note: { flex: 1, fontSize: 11, lineHeight: 16 },
});
