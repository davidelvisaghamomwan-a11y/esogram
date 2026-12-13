import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Sheet } from '@/components/profile/ui';
import {
  SectionHeader,
  SettingsButton,
  SettingsEmpty,
  SettingsGroup,
  SettingsNote,
  SettingsScreen,
} from '@/components/settings/ui';
import { contentAppealLabel, fetchContentAppeals, submitContentAppeal, type ContentAppealItem } from '@/lib/contentAppealsApi';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { useProfileStore } from '@/store/profileStore';
import { go } from '@/utils/navigation';

export default function AppealScreen() {
  const account = useProfileStore((state) => state.me);
  return <Appeals key={account} />;
}

function Appeals() {
  const palette = useSettingsPalette();
  const [items, setItems] = useState<ContentAppealItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [sending, setSending] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    setError('');
    void fetchContentAppeals().then((rows) => {
      if (active) setItems(rows);
    }).catch(() => {
      if (active) setError('Could not load appeal status. Please try again.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [refresh]));

  const submit = async () => {
    if (!openId || sending || reason.trim().length < 10) return;
    setSending(true);
    setSubmitError('');
    try {
      const appeal = await submitContentAppeal(openId, reason);
      setItems((rows) => rows?.map((item) => item.id === openId ? {
        ...item, appeal_id: appeal.id, appeal_status: appeal.status, appeal_created_at: appeal.created_at,
      } : item) ?? null);
      setOpenId(null);
    } catch {
      setSubmitError('Could not confirm submission. Try again; each decision can have only one appeal.');
    } finally {
      setSending(false);
    }
  };

  return (
    <SettingsScreen title="Appeals" subtitle="Content decisions">
      <SectionHeader title="Content decisions" />
      <SettingsGroup footer="You can appeal each decision once. A moderator reviews your request.">
        {loading ? <SettingsNote text="Checking appeal status…" /> : null}
        {error ? <SettingsNote text={error} /> : null}
        {!loading && !error && items?.length === 0 ? (
          <SettingsEmpty text="No content decisions to show." icon="shield-checkmark-outline" />
        ) : null}
        {items?.map((item) => (
          <View key={item.id} style={{ padding: 16, gap: 8, borderBottomColor: palette.border, borderBottomWidth: 1 }}>
            <Text style={{ color: palette.text, fontWeight: '700', textTransform: 'capitalize' }}>{item.content_type}</Text>
            <Text style={{ color: palette.secondary }}>
              {item.category.replace(/_/g, ' ')} · {new Date(item.created_at).toLocaleDateString()}
            </Text>
            <Text style={{ color: palette.text }}>{item.appeal_status ? contentAppealLabel[item.appeal_status] : 'Blocked'}</Text>
            {!item.appeal_id && !loading && !error ? (
              <SettingsButton label={`Appeal ${item.content_type}`} variant="secondary" onPress={() => {
                setReason('');
                setSubmitError('');
                setOpenId(item.id);
              }} />
            ) : null}
          </View>
        ))}
      </SettingsGroup>
      <View style={{ padding: 16, gap: 12 }}>
        <SettingsButton label="Refresh status" variant="secondary" disabled={loading || sending} onPress={() => setRefresh((value) => value + 1)} />
        <SettingsButton label="Account status" variant="secondary" onPress={() => go('/settings/account-status')} />
      </View>
      <Sheet visible={openId !== null} title="Appeal a decision" onClose={() => { if (!sending) setOpenId(null); }}>
        <View style={{ gap: 10 }}>
          <TextInput
            value={reason}
            onChangeText={setReason}
            editable={!sending}
            accessibilityLabel="Reason for appeal"
            placeholder="Explain why the decision should be reviewed."
            placeholderTextColor={palette.secondary}
            multiline
            maxLength={2000}
            textAlignVertical="top"
            style={{ minHeight: 120, padding: 12, color: palette.text, backgroundColor: palette.input }}
          />
          {submitError ? <Text accessibilityLiveRegion="polite" style={{ color: palette.danger }}>{submitError}</Text> : null}
          <SettingsButton label={sending ? 'Sending…' : 'Submit appeal'} disabled={sending || reason.trim().length < 10} onPress={() => void submit()} />
        </View>
      </Sheet>
    </SettingsScreen>
  );
}
