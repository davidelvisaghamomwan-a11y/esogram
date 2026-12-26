/**
 * Report a post — /post/:postId/report
 *
 * Deep link: esogram://post/123/report
 *
 * One reason at a time, then Submit. The report is sent through the store and
 * the screen closes; the post stays visible, because a report is not a block.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { usePost, useFeedStore } from '@/store/feedStore';
import { submitPlatformReport, type PlatformReportInput } from '@/lib/api';
import { goBack } from '@/utils/navigation';

const REASONS: { label: string; reason: PlatformReportInput['reason'] }[] = [
  { label: 'I just do not like it', reason: 'other' },
  { label: 'Bullying or harassment', reason: 'harassment' },
  { label: 'Spam or misleading', reason: 'spam' },
  { label: 'False information', reason: 'false_info' },
  { label: 'Hate speech', reason: 'hate' },
  { label: 'Scam or fraud', reason: 'scam' },
  { label: 'Nudity or sexual content', reason: 'nudity' },
  { label: 'Violence or dangerous acts', reason: 'violence' },
  { label: 'Something else', reason: 'other' },
];

export default function ReportPostScreen() {
  const { postId: raw } = useLocalSearchParams<{ postId?: string }>();
  const postId = typeof raw === 'string' ? raw : '';
  const theme = useTheme();
  const { contentMax } = useLayout();
  const post = usePost(postId);
  const showToast = useFeedStore((state) => state.showToast);

  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    const selected = REASONS.find((item) => item.label === reason);
    if (!selected || !postId || sending) return;
    setSending(true);
    setError('');
    try {
      await submitPlatformReport({
        content_type: 'post',
        content_id: postId,
        reason: selected.reason,
      });
      showToast('Report sent. Thanks for telling us.');
      goBack(`/post/${postId}`);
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
          onPress={() => goBack(`/post/${postId}`)}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Image
            source={require('@/assets/images/arrow-left.png')}
            style={[styles.headerIcon, { tintColor: theme.text }]}
          />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Report</Text>
        <View style={styles.iconButton} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { width: '100%', maxWidth: contentMax, alignSelf: 'center' },
        ]}>
        <Text style={[styles.title, { color: theme.text }]}>Why are you reporting this post?</Text>
        <Text style={[styles.sub, { color: theme.textMuted }]}>
          Your report is anonymous. {post ? `@${post.author.username}` : 'The author'} will not
          know who reported it.
        </Text>

        {REASONS.map((item) => {
          const selected = reason === item.label;
          return (
            <Pressable
              key={item.label}
              onPress={() => setReason(item.label)}
              style={[styles.row, { borderBottomColor: theme.border }]}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={item.label}>
              <Text style={[styles.rowLabel, { color: theme.text }]}>{item.label}</Text>
              <Ionicons
                name={selected ? 'radio-button-on' : 'radio-button-off'}
                size={20}
                color={selected ? theme.accent : theme.textMuted}
              />
            </Pressable>
          );
        })}

        {error ? <Text style={{ color: theme.danger, marginTop: 12 }}>{error}</Text> : null}
        <Pressable
          onPress={() => void submit()}
          disabled={!reason || sending}
          style={[
            styles.submit,
            { backgroundColor: reason ? theme.accent : theme.surface },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Submit report">
          <Text
            style={[
              styles.submitText,
              { color: reason ? theme.onAccent : theme.textMuted },
            ]}>
            {sending ? 'Sending…' : 'Submit report'}
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerIcon: { width: 22, height: 22, resizeMode: 'contain' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  body: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 17, fontWeight: '700' },
  sub: { fontSize: 13, lineHeight: 18, marginTop: 6, marginBottom: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowLabel: { fontSize: 15, flex: 1, paddingRight: 12 },
  submit: {
    marginTop: 24,
    minHeight: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: { fontSize: 15, fontWeight: '700' },
});
