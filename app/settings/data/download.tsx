/**
 * Download your data — /settings/data/download
 *
 * Deep link: instaclone://settings/data/download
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
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { DOWNLOAD_QUALITIES, type DownloadQuality } from '@/lib/mockAccount';
import { formatBytes, STORAGE_CATEGORIES } from '@/lib/settingsData';
import { requestDataDownload } from '@/lib/settingsApi';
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
import { confirm } from '@/utils/confirm';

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

  const categories = STORAGE_CATEGORIES.map((item) =>
    item.key === 'cache' ? { ...item, bytes: cacheBytes } : item
  );
  const total = categories.reduce((sum, item) => sum + item.bytes, 0);

  const request = async () => {
    setBusy(true);
    const result = await requestDataDownload();
    updateSetting('downloadRequestedAt', new Date().toISOString());
    setBusy(false);
    show(
      result.ok
        ? 'Request received. The link comes by email within 48 hours.'
        : 'Request saved. The email sends when the server route is live.'
    );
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

  return (
    <SettingsScreen title="Download your data">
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

      <SectionHeader title="Storage usage" />
      <View style={[styles.storage, { backgroundColor: palette.row, borderColor: palette.border }]}>
        <View style={styles.storageTop}>
          <View>
            <Text style={[styles.totalLabel, { color: palette.secondary }]}>Used by Instagram</Text>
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
