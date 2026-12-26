import { StyleSheet, Text } from 'react-native';
import { useTheme } from '@/lib/theme';

type Props = {
  createdAt: string;
  minutesAgo: string;
  hoursAgo: string;
  daysAgo: string;
  today: string;
};

/** Instagram-style: relative for the first week ("5 min ago", "3 h ago", "2 days ago"), then the calendar date ("December 12", or "December 12, 2025" from an earlier year). */
export function PostTimestamp({ createdAt, minutesAgo, hoursAgo, daysAgo, today }: Props) {
  const theme = useTheme();
  const created = new Date(createdAt);
  const minutes = Math.max(0, Math.floor((Date.now() - created.getTime()) / 60_000));
  let label: string;
  if (minutes < 60) {
    const value = Math.max(1, minutes);
    label = `${value} ${minutesAgo}`;
  } else if (minutes < 1440) {
    const value = Math.floor(minutes / 60);
    label = `${value} ${hoursAgo}`;
  } else if (minutes < 7 * 1440) {
    const days = Math.floor(minutes / 1440);
    label = days === 0 ? today : `${days} ${days === 1 ? 'day ago' : daysAgo}`;
  } else {
    label = postDateLabel(created, new Date());
  }

  return <Text style={[styles.time, { color: theme.textMuted }]}>{label}</Text>;
}

/** "December 12" in the current year, "December 12, 2025" in an earlier one. */
export function postDateLabel(date: Date, now: Date): string {
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString(undefined, sameYear
    ? { month: 'long', day: 'numeric' }
    : { month: 'long', day: 'numeric', year: 'numeric' });
}

const styles = StyleSheet.create({
  time: {
    fontSize: 12,
    paddingHorizontal: 12,
    marginTop: 4,
  },
});
