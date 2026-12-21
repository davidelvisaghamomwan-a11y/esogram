/**
 * Quiet Mode — /settings/activity/quiet-mode
 *   esogram://settings/activity/quiet-mode
 *
 * During the schedule: push is paused and DM sends the auto-reply. The badge is
 * drawn from `isQuietNow`, which handles a range that crosses midnight.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useActivityStore } from '@/store/activityStore';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { useSettingsPalette } from '@/lib/settingsTheme';

export default function QuietModeScreen() {
  const palette = useSettingsPalette();
  const quietEnabled = useActivityStore((state) => state.quietEnabled);
  const quietFrom = useActivityStore((state) => state.quietFrom);
  const quietTo = useActivityStore((state) => state.quietTo);
  const setQuietEnabled = useActivityStore((state) => state.setQuietEnabled);
  const setQuietSchedule = useActivityStore((state) => state.setQuietSchedule);
  const hydrate = useActivityStore((state) => state.hydrate);
  const isQuietNow = useActivityStore((state) => state.isQuietNow);
  const [from, setFrom] = useState(quietFrom);
  const [to, setTo] = useState(quietTo);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    setFrom(quietFrom);
    setTo(quietTo);
  }, [quietFrom, quietTo]);

  const applyTime = (value: string, setter: (v: string) => void, other: string) => {
    setter(value);
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(value) && /^([01]\d|2[0-3]):[0-5]\d$/.test(other)) {
      setQuietSchedule(value, other);
    }
  };

  const active = isQuietNow();

  return (
    <SettingsScreen title="Quiet mode">
      <SectionHeader title="Quiet hours" />
      <SettingsGroup footer="Notifications pause. A DM gets “I'm in Quiet Mode” once. Calls still ring.">
        <SettingsToggleRow
          title="Quiet mode"
          subtitle={active ? 'Active now' : 'Off outside the schedule'}
          icon="moon-outline"
          value={quietEnabled}
          onChange={setQuietEnabled}
        />
      </SettingsGroup>

      <SectionHeader title="Schedule" />
      <View style={[styles.times, { backgroundColor: palette.row, borderColor: palette.border }]}>
        <View style={styles.timeBlock}>
          <Text style={[styles.timeLabel, { color: palette.secondary }]}>From</Text>
          <TextInput
            value={from}
            onChangeText={(value) => applyTime(value, setFrom, to)}
            placeholder="22:00"
            placeholderTextColor={palette.secondary}
            style={[styles.timeInput, { color: palette.text, borderColor: palette.border }]}
            accessibilityLabel="Quiet mode start time"
          />
        </View>
        <Ionicons name="arrow-forward" size={18} color={palette.secondary} />
        <View style={styles.timeBlock}>
          <Text style={[styles.timeLabel, { color: palette.secondary }]}>To</Text>
          <TextInput
            value={to}
            onChangeText={(value) => applyTime(value, setTo, from)}
            placeholder="07:00"
            placeholderTextColor={palette.secondary}
            style={[styles.timeInput, { color: palette.text, borderColor: palette.border }]}
            accessibilityLabel="Quiet mode end time"
          />
        </View>
      </View>

      {active ? (
        <View style={[styles.badge, { backgroundColor: palette.row, borderColor: palette.border }]}>
          <Ionicons name="moon" size={18} color={palette.text} />
          <Text style={[styles.badgeText, { color: palette.text }]}>Your profile shows “In Quiet Mode”.</Text>
        </View>
      ) : null}

      <SettingsNote
        icon="moon-outline"
        text="Quiet mode is saved with your account and follows you to every device. The auto-reply is sent by the DM composer when a message arrives during the schedule."
      />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  times: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 12, marginHorizontal: 16, padding: 14, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  timeBlock: { flex: 1, gap: 5 },
  timeLabel: { fontSize: 12, fontWeight: '600' },
  timeInput: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 9, fontSize: 16, fontWeight: '600' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 8, margin: 16, padding: 12, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  badgeText: { fontSize: 13 },
});
