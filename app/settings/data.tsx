/**
 * Data and storage — /settings/data
 *
 * Deep link: esogram://settings/data
 * Also reachable as /settings/data-usage (data-usage.tsx re-exports this file).
 *
 * Download your data (POST /api/settings/data-download), a storage breakdown
 * with Clear cache, and the Data saver / auto-play switches.
 */
import { useEffect, useState } from 'react';
import { Alert, Platform, StyleSheet, Text, View } from 'react-native';
import { setBackgroundSyncMode } from '@/lib/androidHomeBackground';
import { getBackgroundSyncMode, syncBackgroundContent } from '@/lib/backgroundContentSync';
import { clearBackgroundContent } from '@/lib/backgroundContentCache';
import type { BackgroundSyncMode } from '@/lib/backgroundSyncPolicy';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { formatBytes, STORAGE_CATEGORIES } from '@/lib/settingsData';
import { requestDataDownload } from '@/lib/settingsApi';
import { useSettingsStore } from '@/store/settingsStore';
import { useFeedVideoStore } from '@/store/feedVideoStore';
import {
  SectionHeader,
  SettingsButton,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { confirm } from '@/utils/confirm';
import { go } from '@/utils/navigation';

function requestedLabel(iso: string | null): string {
  if (!iso) return 'No previous requests.';
  const when = new Date(iso);
  const today = new Date();
  return `Requested ${when.toDateString() === today.toDateString() ? 'today' : when.toLocaleDateString()}.`;
}

export default function DataScreen() {
  const palette = useSettingsPalette();
  const cacheBytes = useSettingsStore((state) => state.cacheBytes);
  const requestedAt = useSettingsStore((state) => state.downloadRequestedAt);
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const [result, setResult] = useState<{ text: string; ok: boolean } | null>(null);
  // The video switches belong to the video store, so the feed and both
  // settings screens always agree.
  const dataSaver = useFeedVideoStore((state) => state.dataSaver);
  const setDataSaver = useFeedVideoStore((state) => state.setDataSaver);
  const autoPlay = useFeedVideoStore((state) => state.autoplay);
  const setAutoPlay = useFeedVideoStore((state) => state.setAutoplay);
  const clearCache = useSettingsStore((state) => state.clearCache);
  const { notice, show } = useNotice();
  const [requesting, setRequesting] = useState(false);

  const [backgroundRefresh, setBackgroundRefresh] = useState<BackgroundSyncMode>('data');
  const [updatingRefresh, setUpdatingRefresh] = useState(false);

  useEffect(() => {
    let active = true;
    void getBackgroundSyncMode().then((enabled) => {
      if (active) setBackgroundRefresh(enabled);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const changeBackgroundRefresh = async (enabled: BackgroundSyncMode) => {
    if (updatingRefresh) return;
    setUpdatingRefresh(true);
    try {
      await setBackgroundSyncMode(enabled);
      setBackgroundRefresh(enabled);
      if (enabled !== 'off') void syncBackgroundContent().catch(() => {});
    } catch {
      void getBackgroundSyncMode().then(setBackgroundRefresh).catch(() => {});
      show('Could not update background refresh. Try again.');
    } finally {
      setUpdatingRefresh(false);
    }
  };

  const categories = STORAGE_CATEGORIES.map((item) =>
    item.key === 'cache' ? { ...item, bytes: cacheBytes } : item
  );
  const total = categories.reduce((sum, item) => sum + item.bytes, 0);

  const download = async () => {
    if (requesting) return;
    setRequesting(true);
    setResult(null);
    const outcome = await requestDataDownload();
    setRequesting(false);
    if (outcome.ok) updateSetting('downloadRequestedAt', outcome.requestedAt);
    setResult({ text: outcome.message, ok: outcome.ok });
    show(outcome.message);
  };

  return (
    <SettingsScreen title="Data and storage">
      <SectionHeader title="Download your data" />
      <SettingsGroup footer="The archive includes photos, videos, comments and profile details. It never includes your password.">
        <SettingsRow
          title="Request a download"
          subtitle={
            requesting ? 'Sending the request…' : 'We email a link when the archive is ready.'
          }
          icon="cloud-download-outline"
          onPress={requesting ? undefined : download}
        />
        <SettingsRow
          title="Download history"
          subtitle={requestedLabel(requestedAt)}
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

      <SectionHeader title="Storage usage" />
      <View style={[styles.storage, { backgroundColor: palette.row, borderColor: palette.border }]}>
        <Text style={[styles.totalLabel, { color: palette.secondary }]}>Used by Esogram</Text>
        <Text style={[styles.total, { color: palette.text }]}>{formatBytes(total)}</Text>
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
          <View key={item.key} style={styles.legendRow}>
            <View style={styles.legendLeft}>
              <View
                style={[
                  styles.legendDot,
                  {
                    backgroundColor:
                      item.key === 'cache' ? palette.accent : item.key === 'photos' ? '#8E8E8E' : '#C7C7C7',
                  },
                ]}
              />
              <Text style={[styles.legendLabel, { color: palette.text }]}>{item.label}</Text>
            </View>
            <Text style={[styles.legendValue, { color: palette.secondary }]}>
              {formatBytes(item.bytes)}
            </Text>
          </View>
        ))}
        <View style={styles.clearWrap}>
          <SettingsButton
            label={cacheBytes === 0 ? 'Cache is empty' : 'Clear cache'}
            variant="secondary"
            disabled={cacheBytes === 0}
            onPress={() =>
              void (async () => {
                const ok = await confirm({
                  title: 'Clear cache?',
                  message: 'Downloaded previews are removed. Nothing you posted is deleted.',
                  confirmLabel: 'Clear',
                });
                if (!ok) return;
                await clearBackgroundContent().catch(() => {});
                clearCache();
                show(
                  `Cache cleared · ${formatBytes(
                    STORAGE_CATEGORIES.find((item) => item.key === 'cache')?.bytes ?? 0
                  )} freed`
                );
              })()
            }
          />
        </View>
      </View>

      <SectionHeader title="Data use" />
      <SettingsGroup>
        <SettingsToggleRow
          title="Data saver"
          subtitle="Load lower-resolution photos and fewer videos on mobile data."
          icon="cellular-outline"
          value={dataSaver}
          onChange={setDataSaver}
        />
        {Platform.OS === 'android' || Platform.OS === 'ios' ? (
          <SettingsRow
            title="Background Sync"
            subtitle={backgroundRefresh === 'wifi' ? 'WiFi Only' : backgroundRefresh === 'data' ? 'WiFi + Data' : 'Off'}
            icon="refresh-outline"
            onPress={updatingRefresh ? undefined : () => {
              Alert.alert('Background Sync', 'Choose when Esogram can refresh its cache.', [
                { text: 'WiFi Only', onPress: () => void changeBackgroundRefresh('wifi') },
                { text: 'WiFi + Data', onPress: () => void changeBackgroundRefresh('data') },
                { text: 'Off', onPress: () => void changeBackgroundRefresh('off') },
              ]);
            }}
          />
        ) : null}
        <SettingsToggleRow
          title="Auto-play videos"
          subtitle="Play videos in the feed without a tap."
          icon="play-circle-outline"
          value={autoPlay}
          onChange={setAutoPlay}
        />
        <SettingsRow
          title="Photo settings"
          subtitle="High quality upload, alt text and like counts"
          icon="images-outline"
          onPress={() => go('/settings/photos')}
        />
        <SettingsRow
          title="Video settings"
          subtitle="Mute by default, low quality and the full-screen player"
          icon="film-outline"
          onPress={() => go('/settings/video')}
        />
      </SettingsGroup>
      <SettingsNote text="Photos and videos you posted stay in your account. Clear cache removes local copies only." icon="information-circle-outline" />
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
  totalLabel: { fontSize: 12, textTransform: 'uppercase', fontWeight: '700', letterSpacing: 0.4 },
  total: { fontSize: 28, fontWeight: '700' },
  bar: { height: 10, borderRadius: 5, flexDirection: 'row', overflow: 'hidden', marginVertical: 6 },
  legendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  legendLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendLabel: { fontSize: 14 },
  legendValue: { fontSize: 13 },
  clearWrap: { paddingTop: 8 },
});
