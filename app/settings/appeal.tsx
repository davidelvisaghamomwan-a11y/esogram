/**
 * Appeals — /settings/appeal
 *
 * Deep links:
 *   instaclone://settings/appeal
 *   https://instaclone.app/settings/appeal
 *
 * Lists every removed post, comment, reel or story with its date and reason,
 * then takes one appeal per violation (a reason, an optional screenshot) and
 * POST /appeal. The status starts Pending. When the review approves it, the
 * content is restored and a notification is added.
 */
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { APPEAL_STATUS_LABEL } from '@/lib/mockSafety';
import { useSafetyStore } from '@/store/safetyStore';
import { useSettingsPalette } from '@/lib/settingsTheme';
import {
  SectionHeader,
  SettingsButton,
  SettingsEmpty,
  SettingsGroup,
  SettingsInlineButton,
  SettingsNote,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

export default function AppealScreen() {
  const palette = useSettingsPalette();
  const { notice, show } = useNotice(2600);
  const hydrate = useSafetyStore((state) => state.hydrate);
  const violations = useSafetyStore((state) => state.violations);
  const appeals = useSafetyStore((state) => state.appeals);
  const submitAppeal = useSafetyStore((state) => state.appeal);

  const [openId, setOpenId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const current = violations.find((item) => item.id === openId);
  const appealFor = (id: string) => appeals.find((item) => item.violationId === id);
  const restoredCount = violations.filter((item) => item.status === 'restored').length;

  const close = () => {
    setOpenId(null);
    setMessage('');
    setScreenshot(null);
  };

  const pickScreenshot = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        show('Allow photo access to attach a screenshot.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.6,
        allowsEditing: false,
      });
      if (!result.canceled && result.assets[0]) setScreenshot(result.assets[0].uri);
    } catch {
      show('Could not open the photo picker.');
    }
  };

  const submit = () => {
    if (!current) return;
    if (message.trim().length < 20) {
      show('Write at least 20 characters so the team can review it.');
      return;
    }
    setSending(true);
    submitAppeal(current.id, message, Boolean(screenshot));
    setSending(false);
    close();
    show('Appeal sent. Status: Pending review.');
  };

  return (
    <SettingsScreen title="Appeals" subtitle="Removed content">
      {restoredCount > 0 ? (
        <View style={[styles.banner, { backgroundColor: palette.row, borderColor: palette.border }]}>
          <Ionicons name="checkmark-circle" size={20} color="#1DB954" />
          <Text style={[styles.bannerText, { color: palette.text }]}>
            {restoredCount === 1 ? 'One item was restored' : `${restoredCount} items were restored`} after
            review.
          </Text>
        </View>
      ) : null}

      <SectionHeader title="Removed content" />
      <SettingsGroup footer="You can appeal each decision once. New content is reviewed first; an appeal goes to a second check.">
        {violations.length === 0 ? (
          <SettingsEmpty text="No content was removed from your account." icon="shield-checkmark-outline" />
        ) : (
          violations.map((item) => {
            const appeal = appealFor(item.id);
            return (
              <View
                key={item.id}
                style={[styles.violation, { borderBottomColor: palette.border, backgroundColor: palette.row }]}>
                {item.image ? (
                  <Image source={{ uri: item.image }} style={styles.thumb} />
                ) : (
                  <View style={[styles.thumb, styles.thumbIcon, { backgroundColor: palette.iconBackground }]}>
                    <Ionicons
                      name={item.kind === 'comment' ? 'chatbubble-outline' : 'image-outline'}
                      size={20}
                      color={palette.secondary}
                    />
                  </View>
                )}
                <View style={styles.violationBody}>
                  <Text style={[styles.violationTitle, { color: palette.text }]} numberOfLines={1}>
                    {item.contentLabel}
                  </Text>
                  <Text style={[styles.violationMeta, { color: palette.secondary }]} numberOfLines={2}>
                    {item.kind} · {item.reason}
                  </Text>
                  <Text style={[styles.violationDate, { color: palette.secondary }]}>{formatDate(item.date)}</Text>
                  <View style={styles.statusRow}>
                    <StatusPill
                      label={
                        item.status === 'restored'
                          ? 'Restored'
                          : appeal
                            ? APPEAL_STATUS_LABEL[appeal.status]
                            : 'Removed'
                      }
                      tone={item.status === 'restored' || appeal?.status === 'approved' ? 'good' : appeal ? 'wait' : 'bad'}
                    />
                  </View>
                </View>
                {item.status === 'restored' || appeal ? null : (
                  <SettingsInlineButton
                    label="Appeal"
                    accessibilityLabel={`Appeal ${item.contentLabel}`}
                    onPress={() => setOpenId(item.id)}
                  />
                )}
              </View>
            );
          })
        )}
      </SettingsGroup>

      <SectionHeader title="Your appeals" />
      <SettingsGroup>
        {appeals.length === 0 ? (
          <SettingsEmpty text="You have not sent an appeal yet." icon="mail-outline" />
        ) : (
          appeals.map((item) => {
            const violation = violations.find((row) => row.id === item.violationId);
            return (
              <View
                key={item.id}
                style={[styles.appealRow, { borderBottomColor: palette.border, backgroundColor: palette.row }]}>
                <View style={styles.violationBody}>
                  <Text style={[styles.violationTitle, { color: palette.text }]} numberOfLines={1}>
                    {violation?.contentLabel ?? 'Removed content'}
                  </Text>
                  <Text style={[styles.violationDate, { color: palette.secondary }]}>
                    Sent {formatDate(item.createdAt.slice(0, 10))}
                  </Text>
                </View>
                <StatusPill
                  label={APPEAL_STATUS_LABEL[item.status]}
                  tone={item.status === 'approved' ? 'good' : item.status === 'pending' ? 'wait' : 'bad'}
                />
              </View>
            );
          })
        )}
      </SettingsGroup>

      <SettingsNote
        text="An approved appeal restores the content and sends a notification. You can check Account status at any time."
        icon="notifications-outline"
      />
      <View style={styles.links}>
        <SettingsButton label="Account status" variant="secondary" onPress={() => go('/settings/account-status')} />
      </View>

      <Sheet visible={current !== undefined} onClose={close} title="Appeal a decision">
        {current ? (
          <View style={styles.form}>
            <View style={[styles.formContext, { borderColor: palette.border, backgroundColor: palette.input }]}>
              <Text style={[styles.formContextTitle, { color: palette.text }]} numberOfLines={1}>
                {current.contentLabel}
              </Text>
              <Text style={[styles.violationMeta, { color: palette.secondary }]}>{current.reason}</Text>
            </View>
            <Text style={[styles.label, { color: palette.secondary }]}>Why should we restore it?</Text>
            <TextInput
              value={message}
              onChangeText={setMessage}
              placeholder="Explain what the content is and why the decision is wrong."
              placeholderTextColor={palette.secondary}
              multiline
              maxLength={500}
              textAlignVertical="top"
              accessibilityLabel="Why should we restore it"
              style={[
                styles.textarea,
                { color: palette.text, backgroundColor: palette.input, borderColor: palette.border },
              ]}
            />
            <Text style={[styles.count, { color: palette.secondary }]}>{message.length}/500</Text>
            {screenshot ? (
              <View style={styles.shotRow}>
                <Image source={{ uri: screenshot }} style={styles.shot} />
                <Pressable
                  onPress={() => setScreenshot(null)}
                  accessibilityRole="button"
                  accessibilityLabel="Remove attachment">
                  <Ionicons name="close-circle" size={22} color={palette.secondary} />
                </Pressable>
              </View>
            ) : (
              <SettingsButton label="Attach" variant="secondary" onPress={() => void pickScreenshot()} />
            )}
            <SettingsButton
              label={sending ? 'Sending…' : 'Submit appeal'}
              onPress={submit}
              disabled={sending}
            />
          </View>
        ) : null}
      </Sheet>

      <Notice message={notice} />
    </SettingsScreen>
  );
}

function StatusPill({ label, tone }: { label: string; tone: 'good' | 'wait' | 'bad' }) {
  const palette = useSettingsPalette();
  const color = tone === 'good' ? '#1DB954' : tone === 'wait' ? palette.accent : palette.danger;
  return (
    <View style={[styles.pill, { borderColor: color }]}>
      <Text style={[styles.pillText, { color }]}>{label}</Text>
    </View>
  );
}

function formatDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginTop: 16,
    padding: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bannerText: { flex: 1, fontSize: 13, lineHeight: 18 },
  violation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  thumb: { width: 54, height: 54, borderRadius: 8 },
  thumbIcon: { alignItems: 'center', justifyContent: 'center' },
  violationBody: { flex: 1, minWidth: 0, gap: 2 },
  violationTitle: { fontSize: 15, fontWeight: '600' },
  violationMeta: { fontSize: 12, lineHeight: 16, textTransform: 'capitalize' },
  violationDate: { fontSize: 12 },
  statusRow: { flexDirection: 'row', marginTop: 4 },
  appealRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillText: { fontSize: 11, fontWeight: '700' },
  links: { paddingHorizontal: 16, paddingTop: 12 },
  form: { gap: 10, paddingVertical: 6 },
  formContext: { padding: 10, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, gap: 2 },
  formContextTitle: { fontSize: 14, fontWeight: '600' },
  label: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  textarea: {
    minHeight: 120,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  count: { fontSize: 11, alignSelf: 'flex-end' },
  shotRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  shot: { width: 84, height: 84, borderRadius: 8 },
});
