/**
 * Login activity — /settings/security/login-activity
 *
 * Deep link: esogram://settings/security/login-activity
 *
 * Shows where the account is signed in: the current device first, in green,
 * then every other device with its location, IP and last use.
 *
 * Tap a device for the detail: a drawn map card, the app or browser, the IP,
 * Log out this device, and "This wasn't me" which sends the user to Change
 * Password. The bottom button logs out every device except this one.
 *
 * One list only: the settings store's `devices`, shared with the Security hub,
 * so a logout on either screen shows on both.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import type { SettingsDevice } from '@/lib/settingsData';
import { fetchLoginSessions, logOutDevice as revokeLoginDevice, logOutOtherDevices as revokeOtherLoginDevices } from '@/lib/settingsApi';
import {
  SectionHeader,
  SettingsButton,
  SettingsGroup,
  SettingsInlineButton,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
} from '@/components/settings/ui';
import { Notice, Sheet, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

function iconFor(device: SettingsDevice): 'phone-portrait-outline' | 'tablet-portrait-outline' | 'laptop-outline' {
  if (device.platform === 'laptop') return 'laptop-outline';
  if (device.platform === 'tablet') return 'tablet-portrait-outline';
  return 'phone-portrait-outline';
}

/** A small drawn map: pale grid, one road, one pin. No map library needed. */
function MapCard({ label }: { label: string }) {
  const palette = useSettingsPalette();
  return (
    <View
      style={[styles.map, { backgroundColor: palette.iconBackground, borderColor: palette.border }]}
      accessibilityLabel={`Approximate location: ${label}`}>
      {[0, 1, 2, 3].map((line) => (
        <View
          key={`h-${line}`}
          style={[styles.mapLine, { top: `${18 + line * 20}%`, backgroundColor: palette.border }]}
        />
      ))}
      {[0, 1, 2, 3].map((line) => (
        <View
          key={`v-${line}`}
          style={[styles.mapLineV, { left: `${16 + line * 22}%`, backgroundColor: palette.border }]}
        />
      ))}
      <View style={styles.pin}>
        <Ionicons name="location" size={26} color={palette.accent} />
      </View>
      <Text style={[styles.mapLabel, { color: palette.secondary }]}>{label}</Text>
    </View>
  );
}

export default function LoginActivityScreen() {
  const palette = useSettingsPalette();
  const [devices, setDevices] = useState<SettingsDevice[]>([]);
  const [loading, setLoading] = useState(true);
  const { notice, show } = useNotice();
  const [selected, setSelected] = useState<SettingsDevice | null>(null);
  useEffect(() => {
    let active = true;
    fetchLoginSessions().then((items) => { if (active) setDevices(items); })
      .catch((error) => { if (active) show(error instanceof Error ? error.message : 'Could not load login activity'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [show]);

  const others = devices.filter((device) => !device.current);

  const logOutDevice = async (device: SettingsDevice) => {
    const ok = await confirm({
      title: 'Log out this device?',
      message: `${device.name} will need to sign in again with the password and a 2FA code.`,
      confirmLabel: 'Log out',
      destructive: true,
    });
    if (!ok) return;
    const result = await revokeLoginDevice(device.id);
    if (!result.ok) { show(result.message); return; }
    setDevices((items) => items.filter((item) => item.id !== device.id));
    setSelected(null);
    show(`${device.name} logged out`);
  };

  const logOutAll = async () => {
    const ok = await confirm({
      title: 'Log out other devices?',
      message: `${others.length} device${others.length === 1 ? '' : 's'} will be signed out. This device stays in.`,
      confirmLabel: 'Log out',
      destructive: true,
    });
    if (!ok) return;
    const result = await revokeOtherLoginDevices();
    if (!result.ok) { show(result.message); return; }
    setDevices((items) => items.filter((item) => item.current));
    setSelected(null);
    show('All other devices logged out');
  };

  return (
    <SettingsScreen title="Login activity" subtitle={loading ? 'Loading sessions…' : `${devices.length} device${devices.length === 1 ? '' : 's'}`}>
      <SectionHeader title="Current device" />
      <SettingsGroup footer="A login you do not recognise means someone has your password. Change it, then log out that device.">
        {devices
          .filter((device) => device.current)
          .map((device) => (
            <SettingsRow
              key={device.id}
              title={device.name}
              subtitle={`${device.client} · ${device.location}`}
              icon={iconFor(device)}
              showChevron={false}
              right={
                <View style={styles.activeBadge}>
                  <View style={styles.activeDot} />
                  <Text style={styles.activeText}>Active now</Text>
                </View>
              }
              onPress={() => setSelected(device)}
            />
          ))}
      </SettingsGroup>

      <SectionHeader title="Other devices" />
      <SettingsGroup>
        {others.length === 0 ? (
          <SettingsRow title="No other device" subtitle="You are signed in here only." showChevron={false} />
        ) : (
          others.map((device) => (
            <SettingsRow
              key={device.id}
              title={device.name}
              subtitle={`${device.location} · ${device.lastActive}`}
              icon={iconFor(device)}
              onPress={() => setSelected(device)}
              right={
                <SettingsInlineButton
                  label="Log out"
                  destructive
                  onPress={() => void logOutDevice(device)}
                  accessibilityLabel={`Log out ${device.name}`}
                />
              }
              showChevron={false}
            />
          ))
        )}
      </SettingsGroup>

      {others.length > 0 ? (
        <View style={styles.actions}>
          <SettingsButton label="Log out all other devices" variant="danger" onPress={() => void logOutAll()} />
        </View>
      ) : null}

      <SettingsNote
        text="Sessions are verified by Firebase and stored in Esogram's Cloudflare D1 database. IP-based locations are approximate and may be unavailable."
        icon="information-circle-outline"
      />

      <Sheet
        visible={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.name}>
        {selected ? (
          <View style={styles.detail}>
            <MapCard label={selected.location} />

            <View style={[styles.detailGroup, { borderColor: palette.border }]}>
              <Row label="Status" value={selected.current ? 'Active now' : selected.lastActive} />
              <Row label="App or browser" value={selected.client} />
              <Row label="System" value={selected.meta} />
              <Row label="Location" value={selected.location} />
              <Row label="IP address" value={selected.ip} />
            </View>

            {selected.current ? (
              <Text style={[styles.detailBody, { color: palette.secondary }]}>
                This is the device you are using now. It stays signed in.
              </Text>
            ) : (
              <>
                <SettingsButton label="Log out this device" variant="danger" onPress={() => void logOutDevice(selected)} />
                <SettingsButton
                  label="This wasn't me"
                  variant="secondary"
                  onPress={() => {
                    setSelected(null);
                    go('/settings/account/password');
                  }}
                />
              </>
            )}
          </View>
        ) : null}
      </Sheet>

      <Notice message={notice} />
    </SettingsScreen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const palette = useSettingsPalette();
  return (
    <View style={styles.detailRow}>
      <Text style={[styles.detailLabel, { color: palette.secondary }]}>{label}</Text>
      <Text style={[styles.detailValue, { color: palette.text }]} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  activeBadge: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  activeDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#2E7D32' },
  activeText: { fontSize: 12, fontWeight: '700', color: '#2E7D32' },
  actions: { paddingHorizontal: 16, paddingTop: 18 },
  detail: { gap: 12, paddingBottom: 12 },
  map: {
    height: 150,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  mapLine: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
  mapLineV: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth },
  pin: { position: 'absolute', top: 34 },
  mapLabel: { position: 'absolute', bottom: 10, fontSize: 12, fontWeight: '600' },
  detailGroup: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 12 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 10 },
  detailLabel: { fontSize: 13 },
  detailValue: { fontSize: 13, flex: 1, textAlign: 'right' },
  detailBody: { fontSize: 12, lineHeight: 18 },
});
