/**
 * Comment restriction appeal — /settings/comment-appeal
 *
 * Shows an active temporary commenting restriction and lets the account submit
 * one appeal for it. The Worker enforces the restriction and reviews appeals in
 * the Moderator Center.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import {
  fetchCommentRestriction,
  submitCommentRestrictionAppeal,
  type CommentRestrictionStatus,
} from '@/lib/commentApi';
import { Notice, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';

function formatDate(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function CommentAppealScreen() {
  const theme = useTheme();
  const { notice, show } = useNotice();
  const [status, setStatus] = useState<CommentRestrictionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setStatus(await fetchCommentRestriction());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load commenting restrictions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async () => {
    const clean = reason.trim();
    if (clean.length < 10) {
      show('Write at least 10 characters explaining your appeal.');
      return;
    }
    if (sending) return;
    setSending(true);
    try {
      await submitCommentRestrictionAppeal(clean);
      setReason('');
      show('Appeal submitted. A moderator will review it.');
      await load();
    } catch (cause) {
      show(cause instanceof Error ? cause.message : 'Could not submit appeal. Try again.');
    } finally {
      setSending(false);
    }
  };

  const restriction = status?.restriction ?? null;
  const appeal = status?.appeal ?? null;

  return (
    <SafeAreaView style={[s.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[s.header, { borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/settings/comments')}
          style={s.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Text style={{ color: theme.text, fontSize: 22 }}>‹</Text>
        </Pressable>
        <Text style={[s.title, { color: theme.text }]}>Comment restrictions</Text>
        <View style={s.iconButton} />
      </View>

      <ScrollView contentContainerStyle={s.content}>
        {loading ? (
          <ActivityIndicator color={theme.accent} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={{ color: theme.danger }}>{error}</Text>
        ) : !restriction ? (
          <View style={[s.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Text style={[s.cardTitle, { color: theme.text }]}>No active restriction</Text>
            <Text style={[s.body, { color: theme.textMuted }]}>
              Your account can comment normally.
            </Text>
          </View>
        ) : (
          <>
            <View style={[s.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[s.eyebrow, { color: theme.accent }]}>TEMPORARILY RESTRICTED</Text>
              <Text style={[s.cardTitle, { color: theme.text }]}>Commenting is limited</Text>
              <Text style={[s.body, { color: theme.textMuted }]}>{restriction.reason}</Text>
              {restriction.expires_at ? (
                <Text style={[s.meta, { color: theme.textMuted }]}>
                  Ends {formatDate(restriction.expires_at)}
                </Text>
              ) : null}
            </View>

            {appeal ? (
              <View style={[s.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={[s.eyebrow, { color: theme.accent }]}>YOUR APPEAL</Text>
                <Text style={[s.cardTitle, { color: theme.text }]}>Status: {appeal.status}</Text>
                <Text style={[s.body, { color: theme.textMuted }]}>{appeal.reason}</Text>
                {appeal.review_note ? (
                  <Text style={[s.meta, { color: theme.textMuted }]}>
                    Moderator note: {appeal.review_note}
                  </Text>
                ) : null}
                {appeal.reviewed_at ? (
                  <Text style={[s.meta, { color: theme.textMuted }]}>
                    Reviewed {formatDate(appeal.reviewed_at)}
                  </Text>
                ) : null}
              </View>
            ) : (
              <View style={[s.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={[s.cardTitle, { color: theme.text }]}>Appeal this restriction</Text>
                <Text style={[s.body, { color: theme.textMuted }]}>
                  Tell moderators why this restriction should be reviewed. One appeal is allowed
                  for each restriction.
                </Text>
                <TextInput
                  value={reason}
                  onChangeText={setReason}
                  placeholder="Explain your appeal…"
                  placeholderTextColor={theme.textMuted}
                  multiline
                  maxLength={1000}
                  accessibilityLabel="Appeal reason"
                  style={[s.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]}
                />
                <Pressable
                  onPress={() => void submit()}
                  disabled={sending || reason.trim().length < 10}
                  accessibilityRole="button"
                  accessibilityLabel="Submit appeal"
                  style={[
                    s.button,
                    { backgroundColor: theme.accent, opacity: sending || reason.trim().length < 10 ? 0.45 : 1 },
                  ]}>
                  <Text style={s.buttonText}>{sending ? 'Submitting…' : 'Submit appeal'}</Text>
                </Pressable>
              </View>
            )}
          </>
        )}
      </ScrollView>
      <Notice message={notice} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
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
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 16, gap: 8 },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  cardTitle: { fontSize: 17, fontWeight: '800' },
  body: { fontSize: 14, lineHeight: 20 },
  meta: { fontSize: 12 },
  input: {
    minHeight: 110,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    padding: 10,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  button: { minHeight: 46, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
