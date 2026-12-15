import { StyleSheet, Text } from 'react-native';
import { useTheme } from '@/lib/theme';
import { fonts2026 } from '@/src/theme/fonts2026';

type Props = {
  createdAt: string;
  minutesAgo: string;
  hoursAgo: string;
  daysAgo: string;
  today: string;
};

/** "5 min ago", "3 h ago", "2 days ago". */
export function PostTimestamp({ createdAt, minutesAgo, hoursAgo, daysAgo, today }: Props) {
  const theme = useTheme();
  const created = new Date(createdAt).getTime();
  const minutes = Math.max(0, Math.floor((Date.now() - created) / 60_000));
  let label: string;
  if (minutes < 60) {
    const value = Math.max(1, minutes);
    label = `${value} ${minutesAgo}`;
  } else if (minutes < 1440) {
    const value = Math.floor(minutes / 60);
    label = `${value} ${hoursAgo}`;
  } else {
    const days = Math.floor(minutes / 1440);
    label = days === 0 ? today : `${days} ${days === 1 ? 'day ago' : daysAgo}`;
  }

  return <Text style={[styles.time, { color: theme.textMuted }]}>{label}</Text>;
}

const styles = StyleSheet.create({
  time: {
    fontFamily: fonts2026.mono,
    fontSize: 11,
    paddingHorizontal: 12,
    marginTop: 4,
  },
});
