/**
 * Report a reel — /reel/:reelId/report
 *
 * Deep link: esogram://reel/456/report
 *
 * One reason at a time, then Submit. The report is anonymous and the reel stays
 * visible: a report is not a block and not "not interested".
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useReel, useReelsStore } from '@/store/reelsStore';
import { submitPlatformReport, type PlatformReportInput } from '@/lib/api';
import { goBack } from '@/utils/navigation';
import { REEL_COLORS, ReelPage, ReelPageHeader } from '@/components/reels/ReelPage';

const REASONS: { label: string; reason: PlatformReportInput['reason'] }[] = [
  { label: 'I just do not like it', reason: 'other' },
  { label: 'Bullying or harassment', reason: 'harassment' },
  { label: 'Spam or misleading', reason: 'spam' },
  { label: 'False information', reason: 'false_info' },
  { label: 'Hate speech', reason: 'hate' },
  { label: 'Scam or fraud', reason: 'scam' },
  { label: 'Nudity or sexual content', reason: 'nudity' },
  { label: 'Violence or dangerous acts', reason: 'violence' },
  { label: 'I am in this reel and do not want to be', reason: 'other' },
  { label: 'Something else', reason: 'other' },
];

export default function ReportReelScreen() {
  const { reelId: raw } = useLocalSearchParams<{ reelId?: string }>();
  const reelId = typeof raw === 'string' ? raw : '';
  const reel = useReel(reelId);
  const showToast = useReelsStore((state) => state.showToast);
  const [reason, setReason] = useState<{ label: string; reason: PlatformReportInput['reason'] } | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!reason || !reelId || sending) return;
    setSending(true);
    setError('');
    try {
      await submitPlatformReport({
        content_type: 'reel',
        content_id: reelId,
        reason: reason.reason,
      });
      showToast('Report sent. Thanks for telling us.');
      goBack(`/reel/${reelId}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not send report. Try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <ReelPage>
      <ReelPageHeader title="Report" fallback={`/reel/${reelId}`} />

      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.title}>Why are you reporting this reel?</Text>
        <Text style={styles.sub}>
          Your report is anonymous. {reel ? `@${reel.username}` : 'The author'} will not know who
          reported it.
        </Text>

        {REASONS.map((item) => {
          const selected = reason?.label === item.label;
          return (
            <Pressable
              key={item.label}
              onPress={() => setReason(item)}
              style={styles.row}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={item.label}>
              <Text style={styles.rowLabel}>{item.label}</Text>
              <Ionicons
                name={selected ? 'radio-button-on' : 'radio-button-off'}
                size={20}
                color={selected ? REEL_COLORS.accent : REEL_COLORS.muted}
              />
            </Pressable>
          );
        })}

        {error ? <Text style={{ color: REEL_COLORS.accent, marginTop: 12 }}>{error}</Text> : null}
        <Pressable
          onPress={() => void submit()}
          disabled={!reason || sending}
          style={[styles.submit, { backgroundColor: reason ? REEL_COLORS.accent : REEL_COLORS.elevated, opacity: sending ? 0.65 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel="Submit report">
          <Text style={[styles.submitText, { color: reason ? '#FFFFFF' : REEL_COLORS.muted }]}>
            {sending ? 'Sending…' : 'Submit report'}
          </Text>
        </Pressable>
      </ScrollView>
    </ReelPage>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, paddingBottom: 40, maxWidth: 620, width: '100%', alignSelf: 'center' },
  title: { color: REEL_COLORS.text, fontSize: 17, fontWeight: '700' },
  sub: { color: REEL_COLORS.muted, fontSize: 13, lineHeight: 18, marginTop: 6, marginBottom: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: REEL_COLORS.border,
  },
  rowLabel: { color: REEL_COLORS.text, fontSize: 15, flex: 1, paddingRight: 12 },
  submit: {
    marginTop: 24,
    minHeight: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: { fontSize: 15, fontWeight: '700' },
});
