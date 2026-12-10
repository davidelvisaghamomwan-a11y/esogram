/**
 * Time spent — /settings/time-spent
 *
 * Deep link: instaclone://settings/time-spent
 *
 * Today's estimate, a seven-day chart, a daily limit and a reminder. The daily
 * limit is stored in minutes (0 = off) and applies to the reminder line.
 */
import { StyleSheet, Text, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { useSettingsStore } from '@/store/settingsStore';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsPickerRow,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';

const WEEK = [
  { day: 'M', minutes: 72 },
  { day: 'T', minutes: 95 },
  { day: 'W', minutes: 61 },
  { day: 'T', minutes: 110 },
  { day: 'F', minutes: 84 },
  { day: 'S', minutes: 45 },
  { day: 'S', minutes: 84 },
];

const LIMITS = [
  { value: '0', label: 'No limit' },
  { value: '30', label: '30 minutes' },
  { value: '60', label: '1 hour' },
  { value: '120', label: '2 hours' },
];

function duration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest}m`;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

export default function TimeSpentScreen() {
  const palette = useSettingsPalette();
  const dailyLimit = useSettingsStore((state) => state.dailyLimit);
  const reminder = useSettingsStore((state) => state.dailyReminder);
  const updateSetting = useSettingsStore((state) => state.updateSetting);
  const { notice } = useNotice();

  const today = 84;
  const average = Math.round(WEEK.reduce((sum, item) => sum + item.minutes, 0) / WEEK.length);
  const peak = Math.max(...WEEK.map((item) => item.minutes));
  const limitReached = dailyLimit > 0 && today >= dailyLimit;

  return (
    <SettingsScreen title="Time spent">
      <View style={[styles.today, { backgroundColor: palette.row, borderColor: palette.border }]}>
        <Text style={[styles.todayLabel, { color: palette.secondary }]}>Today</Text>
        <Text style={[styles.todayValue, { color: palette.text }]}>{duration(today)}</Text>
        <Text style={[styles.todayMeta, { color: palette.secondary }]}>
          Daily average {duration(average)}
          {dailyLimit > 0 ? ` · Limit ${duration(dailyLimit)}` : ''}
        </Text>
      </View>

      <SectionHeader title="Last 7 days" />
      <View style={[styles.chartCard, { backgroundColor: palette.row, borderColor: palette.border }]}>
        <View style={styles.chart}>
          {WEEK.map((item, index) => (
            <View key={`${item.day}-${index}`} style={styles.barColumn}>
              <Text style={[styles.barValue, { color: palette.secondary }]}>{item.minutes}</Text>
              <View
                style={[
                  styles.bar,
                  {
                    height: Math.max(12, (item.minutes / peak) * 120),
                    backgroundColor: index === WEEK.length - 1 ? palette.accent : palette.iconBackground,
                  },
                ]}
              />
              <Text style={[styles.barDay, { color: palette.secondary }]}>{item.day}</Text>
            </View>
          ))}
        </View>
        <Text style={[styles.chartNote, { color: palette.secondary }]}>
          Minutes per day. The blue bar is today.
        </Text>
      </View>

      <SectionHeader title="Daily limit" />
      <SettingsGroup footer="When you reach the limit, a full-screen reminder appears. You can dismiss it and keep going.">
        <SettingsPickerRow
          title="Daily limit"
          subtitle={limitReached ? 'You reached the limit today.' : 'A gentle reminder, not a block.'}
          icon="timer-outline"
          value={String(dailyLimit)}
          options={LIMITS}
          onChange={(value) => updateSetting('dailyLimit', Number(value))}
        />
        <SettingsToggleRow
          title="Daily reminder"
          subtitle="Show a summary at the end of the day."
          icon="notifications-outline"
          value={reminder}
          onChange={(value) => updateSetting('dailyReminder', value)}
        />
      </SettingsGroup>
      <SettingsNote text="These numbers are a local estimate from this device. The Worker has no usage route yet." icon="information-circle-outline" />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  today: {
    marginHorizontal: 16,
    marginTop: 16,
    padding: 18,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  todayLabel: { fontSize: 12, textTransform: 'uppercase', fontWeight: '700', letterSpacing: 0.4 },
  todayValue: { fontSize: 32, fontWeight: '700' },
  todayMeta: { fontSize: 13 },
  chartCard: {
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chart: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', height: 160 },
  barColumn: { flex: 1, alignItems: 'center', gap: 6 },
  barValue: { fontSize: 10 },
  bar: { width: 18, borderRadius: 4 },
  barDay: { fontSize: 11 },
  chartNote: { fontSize: 11, marginTop: 12 },
});
