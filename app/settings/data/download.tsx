/**
 * Download your data — /settings/data/download
 *
 * Deep link: esogram://settings/data/download
 *
 * Four parts, as the brief lists:
 *   1. Request a download: POST /api/settings/data-download, then a note that
 *      the link comes by email within 48 hours. The request time is stored, so
 *      the screen can say "Requested today" after a restart.
 *   2. Storage usage: photos, cache, drafts and other, with Clear cache.
 *   3. Data saver.
 *   4. Download quality: Original, High or Data saver.
 *
 * /settings/data keeps the older combined screen; this route is the one the
 * Account Center and the deep links use.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { DOWNLOAD_QUALITIES, type DownloadQuality } from '@/lib/mockAccount';
import { formatBytes, STORAGE_CATEGORIES } from '@/lib/settingsData';
import { requestDataDownload } from '@/lib/settingsApi';
import { downloadExpiryText } from '@/lib/deletedApi';
import { downloadIsExpired, formatDeletedDate } from '@/data/mockDeleted';
import { useAccountDeleteStore } from '@/store/accountDeleteStore';
import { useSettingsStore } from '@/store/settingsStore';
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
import {
  DeletedBody,
  DeletedButton,
  DeletedFootnote,
  DeletedHeader,
  DeletedInfoCard,
  DeletedLink,
  DeletedScreen,
  DeletedTitle,
} from '@/components/deleted/ui';
import { confirm } from '@/utils/confirm';
import { goBack } from '@/utils/navigation';

function friendlyTime(iso: string | null): string {
  if (!iso) return 'No previous request.';
  const when = new Date(iso);
  const today = new Date();
  const sameDay = when.toDateString() === today.toDateString();
  return `Last requested ${sameDay ? 'today' : when.toLocaleDateString()}.`;
}

export default function DataDownloadScreen() {
  const palette = useSettingsPalette();
  const cacheBytes = useSettingsStore((state) => state.cacheBytes);
  const dataSaver = useSettingsStore((state) => state.dataSaver);
  const quality = useSettingsStore((state) => state.downloadQuality);
  const requestedAt = useSettingsStore((state) => state.downloadRequestedAt);
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const clearCache = useSettingsStore((state) => state.clearCache);
  const { notice, show } = useNotice();
  const [busy, setBusy] = useState(false);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; ok: boolean } | null>(null);
  // While the account is deactivated or pending deletion, this page is also
  // reachable from the account pages and uses the same POST /data/download.
  const archiveInfo = useAccountDeleteStore((state) => state.info);
  const requestArchive = useAccountDeleteStore((state) => state.requestDownload);
  const archiveVisible = Boolean(archiveInfo && archiveInfo.status !== 'deleted');

  const categories = STORAGE_CATEGORIES.map((item) =>
    item.key === 'cache' ? { ...item, bytes: cacheBytes } : item
  );
  const total = categories.reduce((sum, item) => sum + item.bytes, 0);

  const request = async () => {
    if (archiveVisible) {
      setArchiveBusy(true);
      const result = await requestArchive();
      if (result.ok) {
        updateSetting(
          'downloadRequestedAt',
          result.info?.downloadRequestedAt ?? new Date().toISOString()
        );
      }
      setArchiveBusy(false);
      show(
        result.ok
          ? `Archive requested. The link comes by email within 48 hours and expires in 7 days.`
          : result.message
      );
      return;
    }
    if (busy) return;
    setBusy(true);
    setResult(null);
    const outcome = await requestDataDownload();
    setBusy(false);
    if (outcome.ok) updateSetting('downloadRequestedAt', outcome.requestedAt);
    setResult({ text: outcome.message, ok: outcome.ok });
    show(outcome.message);
  };

  const openArchive = () => {
    const url = archiveInfo?.downloadUrl;
    if (!url) {
      show('The download link is not ready yet. It arrives by email within 48 hours.');
      return;
    }
    if (archiveInfo && downloadIsExpired(archiveInfo)) {
      show('This download link has expired. Request a new one.');
      return;
    }
    Linking.openURL(url).catch(() => show('Could not open the download link.'));
  };

  const askClear = async () => {
    const ok = await confirm({
      title: 'Clear cache?',
      message: 'Downloaded previews are removed. Nothing you posted is deleted.',
      confirmLabel: 'Clear',
    });
    if (!ok) return;
    clearCache();
    show(`Cache cleared · ${formatBytes(cacheBytes)} freed`);
  };

  // While the account is gone, this route becomes part of the full-screen
  // account flow: white background, no tab bar and the 4-day archive link.
  if (archiveVisible && archiveInfo) {
    const fallback =
      archiveInfo.status === 'deactivated' ? '/account/deactivated' : '/account/deleted';
    return (
      <DeletedScreen>
        <DeletedHeader title="Download Your Data" onBack={() => goBack(fallback)} />
        <DeletedTitle>Download your data</DeletedTitle>
        <DeletedBody>
          We email a ZIP with your photos, videos, comments, messages and profile information
          within 48 hours. The download link expires in 4 days.
        </DeletedBody>
        <DeletedInfoCard
          rows={[
            { label: 'Account', value: `@${archiveInfo.username}` },
            { label: 'Send to', value: archiveInfo.downloadEmail ?? archiveInfo.email },
            {
              label: 'Requested',
              value: archiveInfo.downloadRequestedAt
                ? formatDeletedDate(archiveInfo.downloadRequestedAt)
                : 'Not requested yet',
            },
            {
              label: 'Link expires',
              value: archiveInfo.downloadExpiresAt
                ? formatDeletedDate(archiveInfo.downloadExpiresAt)
                : '4 days after request',
            },
          ]}
        />
        {archiveInfo.downloadUrl ? (
          <>
            <Text style={styles.expiry}>{downloadExpiryText(archiveInfo)}</Text>
            <DeletedButton
              label="Download"
              variant="primary"
              icon="download-outline"
              onPress={openArchive}
            />
          </>
        ) : null}
        <DeletedButton
          label={archiveBusy ? 'Sending request…' : archiveInfo.downloadUrl ? 'Request a New Link' : 'Request Download'}
          variant={archiveInfo.downloadUrl ? 'grey' : 'black'}
          busy={archiveBusy}
          onPress={() => void request()}
        />
        <DeletedFootnote>
          The archive includes photos, videos, comments, messages and profile information. It
          never includes your password.
        </DeletedFootnote>
        <DeletedLink label={`Back to @${archiveInfo.username}`} onPress={() => goBack(fallback)} />
      </DeletedScreen>
    );
  }

  return (
    <SettingsScreen title="Download your data">
      {archiveVisible && archiveInfo ? (
        <>
          <SectionHeader title="Account archive" />
          <SettingsGroup
            footer={`The archive holds your photos, videos, comments, messages and profile details. It never holds your password.${
              archiveInfo.downloadExpiresAt
                ? ` The link expires on ${formatDeletedDate(archiveInfo.downloadExpiresAt)}.`
                : ''
            }`}>
            <SettingsRow
              title={`Archive for @${archiveInfo.username}`}
              subtitle={
                archiveBusy
                  ? 'Sending the request…'
                  : 'We email a link within 48 hours. The link expires in 4 days.'
              }
              icon="cloud-download-outline"
              onPress={archiveBusy ? undefined : () => void request()}
            />
            {archiveInfo.downloadUrl ? (
              <SettingsRow
                title="Download archive"
                subtitle={
                  archiveInfo.downloadExpiresAt
                    ? downloadExpiryText(archiveInfo)
                    : 'The download link is ready.'
                }
                icon="download-outline"
                onPress={openArchive}
              />
            ) : (
              <SettingsRow
                title="Download link"
                subtitle={
                  archiveInfo.downloadRequestedAt
                    ? 'Not ready yet. Check your email within 48 hours.'
                    : 'Request the archive to get a link.'
                }
                icon="time-outline"
                showChevron={false}
              />
            )}
            <SettingsRow
              title="Request history"
              subtitle={friendlyTime(archiveInfo.downloadRequestedAt ?? requestedAt)}
              icon="time-outline"
              showChevron={false}
            />
          </SettingsGroup>
          <View style={styles.archiveActions}>
            <SettingsButton
              label={archiveBusy ? 'Sending request…' : 'Request Download'}
              variant="secondary"
              disabled={archiveBusy}
              onPress={() => void request()}
            />
            {archiveInfo.downloadUrl ? (
              <SettingsButton label="Download" onPress={openArchive} />
            ) : null}
          </View>
        </>
      ) : (
        <>
          <SectionHeader title="Your archive" />
          <SettingsGroup footer="The archive holds your photos, videos, comments, messages and profile details. It never holds your password.">
            <SettingsRow
              title="Request a download"
              subtitle={busy ? 'Sending the request…' : 'We email a link when the archive is ready.'}
              icon="cloud-download-outline"
              onPress={busy ? undefined : () => void request()}
            />
            <SettingsRow
              title="Request history"
              subtitle={friendlyTime(requestedAt)}
              icon="time-outline"
              showChevron={false}
            />
          </SettingsGroup>
          {result ? (
            <SettingsNote
              text={result.text}
              icon={result.ok ? 'checkmark-circle-outline' : 'alert-circle-outline'}
            />
          ) : null}
        </>
      )}

      <SectionHeader title="Storage usage" />
      <View style={[styles.storage, { backgroundColor: palette.row, borderColor: palette.border }]}>
        <View style={styles.storageTop}>
          <View>
            <Text style={[styles.totalLabel, { color: palette.secondary }]}>Used by Esogram</Text>
            <Text style={[styles.total, { color: palette.text }]}>{formatBytes(total)}</Text>
          </View>
          <Ionicons name="phone-portrait-outline" size={26} color={palette.secondary} />
        </View>
        <View style={[styles.bar, { backgroundColor: palette.iconBackground }]}>
          {categories.map((item, index) => (
            <View
              key={item.key}
              style={{
                width: `${total ? (item.bytes / total) * 100 : 0}%`,
                height: '100%',
                backgroundColor: index === 1 ? palette.accent : index === 0 ? '#8E8E8E' : '#C7C7C7',
              }}
            />
          ))}
        </View>
        {categories.map((item) => (
          <View key={item.key} style={styles.legend}>
            <View style={styles.legendLeft}>
              <View
                style={[
                  styles.dot,
                  {
                    backgroundColor:
                      item.key === 'cache' ? palette.accent : item.key === 'photos' ? '#8E8E8E' : '#C7C7C7',
                  },
                ]}
              />
              <Text style={[styles.legendLabel, { color: palette.text }]}>{item.label}</Text>
            </View>
            <Text style={[styles.legendValue, { color: palette.secondary }]}>{formatBytes(item.bytes)}</Text>
          </View>
        ))}
        <SettingsButton
          label={cacheBytes === 0 ? 'Cache is empty' : 'Clear cache'}
          variant="secondary"
          disabled={cacheBytes === 0}
          onPress={() => void askClear()}
        />
      </View>

      <SectionHeader title="Data use" />
      <SettingsGroup>
        <SettingsToggleRow
          title="Data saver"
          subtitle="Use lower-resolution photos and fewer videos on mobile data."
          icon="cellular-outline"
          value={dataSaver}
          onChange={(value) => updateSetting('dataSaver', value)}
        />
        <SettingsPickerRow
          title="Download quality"
          subtitle="Applies to photos and reels you save to this phone."
          icon="options-outline"
          value={quality}
          valueLabel={DOWNLOAD_QUALITIES.find((item) => item.value === quality)?.label}
          options={DOWNLOAD_QUALITIES.map((item) => ({ value: item.value, label: item.label }))}
          onChange={(value) => updateSetting('downloadQuality', value as DownloadQuality)}
          sheetTitle="Download quality"
        />
      </SettingsGroup>
      <SettingsNote
        text="Photos and videos you posted stay in your account. Clear cache removes local copies only."
        icon="information-circle-outline"
      />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  archiveActions: { paddingHorizontal: 16, paddingTop: 10, gap: 10 },
  expiry: { fontSize: 13, lineHeight: 18, color: '#737373', textAlign: 'center' },
  storage: {
    marginHorizontal: 16,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 8,
  },
  storageTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { fontSize: 12, textTransform: 'uppercase', fontWeight: '700', letterSpacing: 0.4 },
  total: { fontSize: 28, fontWeight: '700' },
  bar: { height: 10, borderRadius: 5, flexDirection: 'row', overflow: 'hidden', marginVertical: 6 },
  legend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  legendLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  legendLabel: { fontSize: 14 },
  legendValue: { fontSize: 13 },
});
