/**
 * Report a problem — /help/report-problem
 *
 * Deep links:
 *   instaclone://help/report-problem
 *   instaclone://help/report            (same form, short form)
 *   https://instaclone.app/help/report-problem
 *
 * Type, description, optional screenshot and an Include Logs switch, then
 * POST /report/problem. The Worker route is not live yet, so the screen says
 * the copy is saved on this device instead of claiming a ticket.
 */
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PROBLEM_TYPES } from '@/lib/mockSafety';
import { submitProblemReport } from '@/lib/safetyApi';
import { useSettingsPalette } from '@/lib/settingsTheme';
import {
  SectionHeader,
  SettingsButton,
  SettingsGroup,
  SettingsNote,
  SettingsPickerRow,
  SettingsRow,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';

export default function ReportProblemScreen() {
  const palette = useSettingsPalette();
  const { notice, show } = useNotice(2600);
  const [type, setType] = useState('broken');
  const [description, setDescription] = useState('');
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [includeLogs, setIncludeLogs] = useState(true);
  const [sending, setSending] = useState(false);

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

  const submit = async () => {
    if (description.trim().length < 10) {
      show('Describe the problem in at least 10 characters.');
      return;
    }
    setSending(true);
    const result = await submitProblemReport({
      type,
      description: description.trim(),
      hasScreenshot: Boolean(screenshot),
      includeLogs,
    });
    setSending(false);
    setDescription('');
    setScreenshot(null);
    show(
      result.ok
        ? "Thanks! We'll look into it."
        : 'Thanks! Your report is saved on this device and will send when the server route is live.'
    );
    if (result.ok) setTimeout(() => goBack('/settings/help'), 900);
  };

  return (
    <SettingsScreen title="Report a problem">
      <SectionHeader title="What kind of problem?" />
      <SettingsGroup>
        <SettingsPickerRow
          title="Type"
          icon="list-outline"
          value={type}
          options={PROBLEM_TYPES}
          onChange={setType}
          sheetTitle="What kind of problem?"
        />
      </SettingsGroup>

      <SectionHeader title="Tell us what happened" />
      <SettingsGroup
        footer="A screenshot helps us see the problem faster. Nothing is attached without your tap.">
        <View style={[styles.form, { borderBottomColor: palette.border }]}>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="What happened? What did you expect?"
            placeholderTextColor={palette.secondary}
            multiline
            maxLength={600}
            textAlignVertical="top"
            accessibilityLabel="Describe the problem"
            style={[
              styles.textarea,
              { color: palette.text, backgroundColor: palette.input, borderColor: palette.border },
            ]}
          />
          <Text style={[styles.count, { color: palette.secondary }]}>{description.length}/600</Text>
          {screenshot ? (
            <View style={styles.shotRow}>
              <Image source={{ uri: screenshot }} style={styles.shot} />
              <Pressable
                onPress={() => setScreenshot(null)}
                accessibilityRole="button"
                accessibilityLabel="Remove screenshot">
                <Ionicons name="close-circle" size={22} color={palette.secondary} />
              </Pressable>
            </View>
          ) : (
            <SettingsButton label="Attach a screenshot" variant="secondary" onPress={() => void pickScreenshot()} />
          )}
        </View>
        <SettingsToggleRow
          title="Include Logs"
          subtitle="Recent app errors and the device model. No messages or photos."
          icon="document-text-outline"
          value={includeLogs}
          onChange={setIncludeLogs}
        />
      </SettingsGroup>

      <SettingsGroup>
        <View style={styles.actions}>
          <SettingsButton
            label={sending ? 'Sending…' : 'Submit'}
            onPress={() => void submit()}
            disabled={sending}
          />
        </View>
      </SettingsGroup>

      <SectionHeader title="Other ways to get help" />
      <SettingsGroup>
        <SettingsRow
          title="Help Center"
          subtitle="instaclone.app/help"
          icon="help-circle-outline"
          onPress={() => goBack('/settings/help')}
        />
        <SettingsRow
          title="Account status"
          subtitle="Violations and appeals"
          icon="alert-circle-outline"
          onPress={() => goBack('/settings/account-status')}
        />
      </SettingsGroup>
      <SettingsNote
        text="Never send your password in a report. The team never asks for it."
        icon="lock-closed-outline"
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  form: {
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  textarea: {
    minHeight: 130,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  count: { fontSize: 11, alignSelf: 'flex-end' },
  shotRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  shot: { width: 88, height: 88, borderRadius: 8 },
  actions: { padding: 16 },
});
