import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Poppins_700Bold } from '@expo-google-fonts/poppins/700Bold';
import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { TagRadioRow } from '@/components/TagRadioRow';
import { TagToggleRow } from '@/components/TagToggleRow';
import { useTheme } from '@/lib/theme';
import type { TagAudience, TagSettings } from '@/types/TagSettings';

const AUDIENCES: { value: TagAudience; title: string; subtitle: string }[] = [
  { value: 'everyone', title: 'Everyone', subtitle: 'Anyone on Esogram can tag you' },
  { value: 'following', title: 'People You Follow', subtitle: 'Only people you follow can tag you' },
  { value: 'noOne', title: 'No One', subtitle: 'You cannot be tagged by anyone' },
];

export function TagSettingsScreen({ loadSettings, saveSettings, onBack }: {
  loadSettings: () => Promise<TagSettings>;
  saveSettings: (settings: TagSettings) => Promise<void>;
  onBack: () => void;
}) {
  const theme = useTheme();
  const [fontsReady] = useFonts({ 'Poppins-Bold': Poppins_700Bold, 'Inter-Regular': Inter_400Regular });
  const [settings, setSettings] = useState<TagSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setSettings(null);
    setMessage('');
    void loadSettings().then((value) => {
      if (active) setSettings(value);
    }).catch(() => {
      if (active) setMessage('Could not load tag settings. Try again.');
    });
    return () => { active = false; };
  }, [loadSettings, reload]);

  const save = async (next: TagSettings) => {
    if (!settings || busy) return;
    const previous = settings;
    setSettings(next);
    setBusy(true);
    setMessage('');
    try {
      await saveSettings(next);
      setMessage('Saved');
    } catch {
      setSettings(previous);
      setMessage('Could not save tag settings. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const bold = fontsReady && styles.bold;
  const regular = fontsReady && styles.regular;
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={[styles.nav, { borderBottomColor: theme.border }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.navSide}>
          <Text style={[styles.back, { color: theme.text }]}>‹</Text>
        </TouchableOpacity>
        <Text accessibilityRole="header" style={[styles.heading, bold, { color: theme.text }]}>Tag Settings</Text>
        <View style={styles.navSide} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {!settings ? (
          <View style={styles.section}>
            <Text accessibilityLiveRegion="polite" style={[styles.description, regular, { color: theme.textMuted }]}>{message || 'Loading…'}</Text>
            {message ? <TouchableOpacity accessibilityRole="button" onPress={() => setReload((value) => value + 1)} style={styles.retry}>
              <Text style={{ color: theme.accent }}>Retry</Text>
            </TouchableOpacity> : null}
          </View>
        ) : (
          <>
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, regular, { color: theme.textMuted }]}>WHO CAN TAG YOU</Text>
              <Text style={[styles.description, regular, { color: theme.text }]}>Choose who can tag you in posts</Text>
            </View>
            <View accessibilityRole="radiogroup">
              {AUDIENCES.map((choice) => (
                <TagRadioRow
                  key={choice.value} title={choice.title} subtitle={choice.subtitle}
                  selected={settings.whoCanTagYou === choice.value} disabled={busy} fontsReady={fontsReady}
                  onPress={() => void save({ ...settings, whoCanTagYou: choice.value })}
                />
              ))}
            </View>
            <View style={[styles.approval, { borderTopColor: theme.border }]}>
              <Text style={[styles.sectionTitle, regular, { color: theme.textMuted }]}>TAG APPROVAL</Text>
              <TagToggleRow
                title="Tag Approval" subtitle="Review tags before they appear on your profile"
                value={settings.requireTagApproval} disabled={busy} fontsReady={fontsReady} color="pink"
                onValueChange={(value) => void save({ ...settings, requireTagApproval: value, manuallyApproveTags: value ? settings.manuallyApproveTags : false })}
              />
              <TagToggleRow
                title="Manually Approve Tags" subtitle="You will need to approve tags before they show on your profile"
                value={settings.manuallyApproveTags} disabled={busy || !settings.requireTagApproval} fontsReady={fontsReady} color="purple"
                onValueChange={(value) => void save({ ...settings, manuallyApproveTags: value })}
              />
              {settings.requireTagApproval && !settings.manuallyApproveTags ? (
                <Text style={[styles.infoText, regular, { color: theme.textMuted }]}>Tags remain pending while Tag Approval is on.</Text>
              ) : null}
              <View style={[styles.info, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={[styles.infoText, regular, { color: theme.text }]}>ⓘ  Approved tags will appear on your profile after you approve them</Text>
              </View>
              <Text accessibilityLiveRegion="polite" style={[styles.infoText, regular, { color: message === 'Saved' ? theme.textMuted : theme.danger }]}>{message}</Text>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  nav: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  navSide: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  back: { fontSize: 36, lineHeight: 40 },
  heading: { flex: 1, fontSize: 24, fontWeight: '700', textAlign: 'center' },
  content: { paddingBottom: 32 },
  section: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 16, gap: 8 },
  sectionTitle: { fontSize: 13 },
  description: { fontSize: 15 },
  approval: { marginHorizontal: 16, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 20 },
  info: { marginTop: 16, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 12 },
  infoText: { fontSize: 14 },
  retry: { minHeight: 48, justifyContent: 'center' },
  bold: { fontFamily: 'Poppins-Bold', fontWeight: 'normal' },
  regular: { fontFamily: 'Inter-Regular' },
});
