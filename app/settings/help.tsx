/**
 * Help — /settings/help
 *
 * Deep link: instaclone://settings/help
 *
 * Help Center and legal pages open in the browser. The report form takes a
 * topic, a message and an optional screenshot, then POST /api/settings/report.
 * The route is not live yet, so the screen confirms the local copy honestly.
 */
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useSettingsPalette } from '@/lib/settingsTheme';
import { HELP_TOPICS } from '@/lib/settingsData';
import { submitProblemReport } from '@/lib/settingsApi';
import {
  SectionHeader,
  SettingsButton,
  SettingsGroup,
  SettingsNote,
  SettingsPickerRow,
  SettingsRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, Sheet, useNotice } from '@/components/profile/ui';

const REPORT_TOPICS = [
  { value: 'broken', label: 'Something is not working' },
  { value: 'account', label: 'My account or login' },
  { value: 'abuse', label: 'Report abuse' },
  { value: 'other', label: 'Something else' },
];

export default function HelpScreen() {
  const palette = useSettingsPalette();
  const { notice, show } = useNotice();
  const [article, setArticle] = useState<string | null>(null);
  const [topic, setTopic] = useState('broken');
  const [message, setMessage] = useState('');
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const openUrl = (url: string) =>
    void Linking.openURL(url).catch(() => show('Could not open that page.'));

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
    if (message.trim().length < 10) {
      show('Describe the problem in at least 10 characters.');
      return;
    }
    setSending(true);
    const result = await submitProblemReport(message.trim(), topic, Boolean(screenshot));
    setSending(false);
    setMessage('');
    setScreenshot(null);
    show(
      result.ok
        ? 'Report sent. Our team will reply by email.'
        : 'Report saved on this device. It will send when the server route is live.'
    );
  };

  const current = HELP_TOPICS.find((item) => item.id === article);

  return (
    <SettingsScreen title="Help">
      <SectionHeader title="Help Center" />
      <SettingsGroup footer="Tap a topic to read the short answer here. The full Help Center opens in the browser.">
        {HELP_TOPICS.map((item) => (
          <SettingsRow
            key={item.id}
            title={item.title}
            icon="book-outline"
            onPress={() => setArticle(item.id)}
          />
        ))}
        <SettingsRow
          title="Open the full Help Center"
          subtitle="instaclone.app/help"
          icon="globe-outline"
          onPress={() => openUrl('https://instaclone.app/help')}
        />
      </SettingsGroup>

      <SectionHeader title="Report a problem" />
      <SettingsGroup footer="A screenshot helps us see the problem faster. Nothing is attached without your tap.">
        <SettingsPickerRow
          title="Topic"
          icon="list-outline"
          value={topic}
          options={REPORT_TOPICS}
          onChange={setTopic}
          sheetTitle="What is the problem?"
        />
        <View style={[styles.form, { borderBottomColor: palette.border }]}>
          <Text style={[styles.label, { color: palette.secondary }]}>Describe the problem</Text>
          <TextInput
            value={message}
            onChangeText={setMessage}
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
          <Text style={[styles.count, { color: palette.secondary }]}>{message.trim().length}/600</Text>
          <Text style={[styles.label, { color: palette.secondary }]}>Screenshot (optional)</Text>
          {screenshot ? (
            <View style={styles.shotRow}>
              <Image source={{ uri: screenshot }} style={styles.shot} />
              <Pressable onPress={() => setScreenshot(null)} accessibilityRole="button" accessibilityLabel="Remove screenshot">
                <Ionicons name="close-circle" size={22} color={palette.secondary} />
              </Pressable>
            </View>
          ) : (
            <SettingsButton label="Attach a screenshot" variant="secondary" onPress={pickScreenshot} />
          )}
          <View style={{ height: 10 }} />
          <SettingsButton
            label={sending ? 'Sending…' : 'Send report'}
            onPress={submit}
            disabled={sending}
          />
        </View>
      </SettingsGroup>

      <SectionHeader title="Legal" />
      <SettingsGroup>
        <SettingsRow
          title="Privacy Policy"
          icon="document-text-outline"
          onPress={() => openUrl('https://instaclone.app/privacy')}
        />
        <SettingsRow
          title="Terms of Use"
          icon="document-outline"
          onPress={() => openUrl('https://instaclone.app/terms')}
        />
        <SettingsRow
          title="Community Guidelines"
          icon="people-outline"
          onPress={() => openUrl('https://instaclone.app/guidelines')}
        />
      </SettingsGroup>
      <SettingsNote text="Reports are reviewed by the safety team. You can check the result in Account status." icon="shield-checkmark-outline" />

      <Sheet visible={article !== null} onClose={() => setArticle(null)} title={current?.title}>
        <Text style={[styles.article, { color: palette.text }]}>{current?.body}</Text>
        <SettingsNote text="This short answer is part of the in-app help. The full article is in the Help Center." />
      </Sheet>

      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  form: { padding: 16, borderBottomWidth: StyleSheet.hairlineWidth, gap: 8 },
  label: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  textarea: {
    minHeight: 116,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  count: { fontSize: 11, alignSelf: 'flex-end' },
  shotRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  shot: { width: 84, height: 84, borderRadius: 8 },
  article: { fontSize: 15, lineHeight: 22, paddingVertical: 8 },
});
