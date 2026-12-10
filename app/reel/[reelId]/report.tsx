/**
 * Report a reel — /reel/:reelId/report
 *
 * Deep link: instaclone://reel/456/report
 *
 * One reason at a time, then Submit. The report is anonymous and the reel stays
 * visible: a report is not a block and not "not interested".
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useReel, useReelsStore } from '@/store/reelsStore';
import { sendReelReport } from '@/lib/reels';
import { goBack } from '@/utils/navigation';
import { REEL_COLORS, ReelPage, ReelPageHeader } from '@/components/reels/ReelPage';

const REASONS = [
  'I just do not like it',
  'Bullying or harassment',
  'Spam or misleading',
  'False information',
  'Hate speech',
  'Scam or fraud',
  'Nudity or sexual content',
  'Violence or dangerous acts',
  'I am in this reel and do not want to be',
  'Something else',
];

export default function ReportReelScreen() {
  const { reelId: raw } = useLocalSearchParams<{ reelId?: string }>();
  const reelId = typeof raw === 'string' ? raw : '';
  const reel = useReel(reelId);
  const showToast = useReelsStore((state) => state.showToast);
  const [reason, setReason] = useState('');

  const submit = () => {
    if (!reason) return;
    sendReelReport(reelId, reason).catch(() => {});
    showToast('Report sent. Thanks for telling us.');
    goBack(`/reel/${reelId}`);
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
          const selected = reason === item;
          return (
            <Pressable
              key={item}
              onPress={() => setReason(item)}
              style={styles.row}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={item}>
              <Text style={styles.rowLabel}>{item}</Text>
              <Ionicons
                name={selected ? 'radio-button-on' : 'radio-button-off'}
                size={20}
                color={selected ? REEL_COLORS.accent : REEL_COLORS.muted}
              />
            </Pressable>
          );
        })}

        <Pressable
          onPress={submit}
          disabled={!reason}
          style={[styles.submit, { backgroundColor: reason ? REEL_COLORS.accent : REEL_COLORS.elevated }]}
          accessibilityRole="button"
          accessibilityLabel="Submit report">
          <Text style={[styles.submitText, { color: reason ? '#FFFFFF' : REEL_COLORS.muted }]}>
            Submit report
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
