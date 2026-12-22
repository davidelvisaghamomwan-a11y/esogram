/**
 * Send diagnostics — /help/diagnostics
 *
 * Shows the phone log, a "Send diagnostics" button that uploads it and shows
 * a Report ID, plus Copy and Share so the log can leave the phone without a
 * computer.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import {
  SectionHeader,
  SettingsButton,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { useSettingsPalette } from '@/lib/settingsTheme';
import {
  getDiagnosticsLogText,
  getDiagnosticsState,
  sendDiagnostics,
  subscribeDiagnostics,
} from '@/lib/diagnostics';
import { go } from '@/utils/navigation';

type Status = {
  text: string;
  reportId: string | null;
  uploaded: boolean;
};

export default function DiagnosticsScreen() {
  const palette = useSettingsPalette();
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [snapshot, setSnapshot] = useState(() => getDiagnosticsState());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const sync = () => setSnapshot(getDiagnosticsState());
    return subscribeDiagnostics(sync);
  }, []);

  const latestReport = snapshot.reports[0] ?? null;
  const shownReportId = status?.reportId ?? latestReport?.reportId ?? null;

  const send = useCallback(async () => {
    if (sending) return;
    setSending(true);
    setCopied(false);
    try {
      const result = await sendDiagnostics();
      setStatus({ text: result.message, reportId: result.reportId, uploaded: result.uploaded });
      setSnapshot(getDiagnosticsState());
    } catch {
      setStatus({
        text: 'Could not build the report. Try Copy log and send the text.',
        reportId: latestReport?.reportId ?? null,
        uploaded: false,
      });
    } finally {
      setSending(false);
    }
  }, [latestReport?.reportId, sending]);

  const copyLog = async () => {
    const log = getDiagnosticsLogText(shownReportId ?? undefined);
    await Clipboard.setStringAsync(log);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareLog = async () => {
    const log = getDiagnosticsLogText(shownReportId ?? undefined);
    try {
      await Share.share({
        title: `Esogram diagnostics ${shownReportId ?? ''}`.trim(),
        message: log,
      });
    } catch { /* The share sheet can be dismissed. */ }
  };

  const logPreview = getDiagnosticsLogText(shownReportId ?? undefined);

  return (
    <SettingsScreen title="Send diagnostics">
      <SectionHeader title="Report ID" />
      <SettingsGroup footer="Send this ID with your message. It finds the exact log on the server.">
        <View style={styles.idBox}>
          <Text style={[styles.idLabel, { color: palette.secondary }]}>Report ID</Text>
          <Text style={[styles.idValue, { color: palette.text }]} selectable>
            {shownReportId ?? 'Not sent yet'}
          </Text>
          {status ? (
            <Text style={[styles.status, { color: palette.secondary }]}>{status.text}</Text>
          ) : null}
        </View>
      </SettingsGroup>

      <SettingsGroup>
        <SettingsButton
          label={sending ? 'Sending…' : 'Send diagnostics'}
          onPress={() => void send()}
          disabled={sending}
        />
        <SettingsRow
          title={copied ? 'Copied' : 'Copy log'}
          subtitle="Copy the full log text to the clipboard"
          icon="copy-outline"
          onPress={() => void copyLog()}
        />
        <SettingsRow
          title="Share log"
          subtitle="Send the log text with any app"
          icon="share-outline"
          onPress={() => void shareLog()}
        />
      </SettingsGroup>

      {latestReport ? (
        <>
          <SectionHeader title="Last report" />
          <SettingsGroup>
            <SettingsRow
              title={`${latestReport.kind === 'freeze' ? 'Freeze' : latestReport.kind === 'crash' ? 'Crash' : 'Manual check'} · ${latestReport.reportId}`}
              subtitle={`${latestReport.createdAt} · ${latestReport.sent ? 'Uploaded' : 'Saved on phone, waiting for internet'}`}
              icon={latestReport.kind === 'freeze' ? 'hourglass-outline' : latestReport.kind === 'crash' ? 'warning-outline' : 'document-text-outline'}
            />
          </SettingsGroup>
        </>
      ) : null}

      <SectionHeader title="Phone and app" />
      <SettingsGroup>
        <SettingsRow title="App version" subtitle={snapshot.device.appVersion} icon="phone-portrait-outline" />
        <SettingsRow title="Phone" subtitle={`${snapshot.device.deviceModel} · ${snapshot.device.androidVersion}`} icon="hardware-chip-outline" />
        <SettingsRow title="Last screen" subtitle={snapshot.screen} icon="layers-outline" />
        <SettingsRow title="Memory" subtitle={snapshot.memory} icon="speedometer-outline" />
        <SettingsRow title="Breadcrumbs" subtitle={`${snapshot.breadcrumbs.length} of 50 recent actions saved`} icon="list-outline" />
      </SettingsGroup>

      <SectionHeader title="Recent actions" />
      <SettingsGroup>
        {snapshot.breadcrumbs.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={[styles.status, { color: palette.secondary }]}>No actions recorded yet.</Text>
          </View>
        ) : (
          snapshot.breadcrumbs
            .slice(-15)
            .reverse()
            .map((item, index) => (
              <View key={`${item.at}-${index}`} style={styles.row}>
                <Text style={[styles.rowTime, { color: palette.secondary }]}>{item.at.slice(11, 19)}</Text>
                <Text style={[styles.rowAction, { color: palette.text }]} numberOfLines={2}>
                  {item.action}
                </Text>
              </View>
            ))
        )}
      </SettingsGroup>

      <SectionHeader title="Log text" />
      <SettingsGroup>
        <View style={styles.logBox}>
          <Text style={[styles.logText, { color: palette.text }]} selectable numberOfLines={24}>
            {logPreview}
          </Text>
        </View>
      </SettingsGroup>

      <SettingsNote
        text="The log stays on this phone until you send it. It holds recent screens and actions, app version, phone model and Android version. It does not hold passwords."
        icon="lock-closed-outline"
      />

      <View style={styles.backWrap}>
        <Pressable onPress={() => go('/settings/help')} accessibilityRole="button">
          <Text style={[styles.link, { color: palette.accent }]}>
            <Ionicons name="chevron-back" size={13} color={palette.accent} /> Back to Help
          </Text>
        </Pressable>
      </View>
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  idBox: { padding: 16, gap: 6 },
  idLabel: { fontSize: 12 },
  idValue: { fontSize: 22, fontWeight: '700', letterSpacing: 0.6 },
  status: { fontSize: 13, lineHeight: 18 },
  emptyBox: { padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
  rowTime: { fontSize: 12, width: 64 },
  rowAction: { flex: 1, fontSize: 13 },
  logBox: { padding: 14, maxHeight: 320 },
  logText: { fontSize: 11, lineHeight: 16 },
  backWrap: { paddingHorizontal: 16, paddingTop: 12 },
  link: { fontSize: 14, fontWeight: '600' },
});
