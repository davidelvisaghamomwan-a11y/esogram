/**
 * Metric tiles and the small chart.
 *
 * The pro dashboard, Family Center and the activity screens all show the same
 * shape: a label, a big number, a change, and sometimes a bar. One tile and one
 * chart keep those screens consistent. The chart draws with plain views, so it
 * needs no chart library and works on web.
 */
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { ELEVATION, RADIUS, SPACE } from '@/lib/design';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';

type TileProps = {
  label: string;
  value: string;
  /** e.g. "+12% vs last week". */
  change?: string;
  trend?: 'up' | 'down' | 'flat';
  icon?: keyof typeof Ionicons.glyphMap;
  /** 0 to 1: draws a progress bar under the value. */
  progress?: number;
  onPress?: () => void;
};

export function MetricTile({ label, value, change, trend = 'flat', icon, progress, onPress }: TileProps) {
  const theme = useTheme();
  const trendColor = trend === 'up' ? theme.success : trend === 'down' ? theme.danger : theme.textMuted;

  return (
    <View
      style={[styles.tile, { backgroundColor: theme.surface, borderColor: theme.border }, ELEVATION.low]}
      accessibilityLabel={`${label}: ${value}${change ? `, ${change}` : ''}`}>
      <View style={styles.tileTop}>
        <Text style={[type.caption, { color: theme.textMuted }]} numberOfLines={1}>
          {label}
        </Text>
        {icon ? <Ionicons name={icon} size={16} color={theme.textMuted} /> : null}
      </View>
      <Text style={[type.h2, { color: theme.text }]} numberOfLines={1}>
        {value}
      </Text>
      {change ? (
        <View style={styles.changeRow}>
          <Ionicons
            name={trend === 'up' ? 'trending-up' : trend === 'down' ? 'trending-down' : 'remove'}
            size={14}
            color={trendColor}
          />
          <Text style={[type.caption, { color: trendColor }]} numberOfLines={1}>
            {change}
          </Text>
        </View>
      ) : null}
      {typeof progress === 'number' ? (
        <View style={[styles.progressTrack, { backgroundColor: theme.surfaceAlt }]}>
          <View
            style={[
              styles.progressFill,
              { width: `${Math.min(100, Math.max(0, progress * 100))}%`, backgroundColor: theme.accent },
            ]}
          />
        </View>
      ) : null}
      {onPress ? null : null}
    </View>
  );
}

type ChartProps = {
  title?: string;
  /** One value per bar, oldest first. */
  values: number[];
  labels?: string[];
  /** The bar colour; the theme accent by default. */
  color?: string;
  /** Height of the bar area. */
  height?: number;
  /** Print the value above the tallest bar. */
  showPeak?: boolean;
};

export function MetricChart({
  title,
  values,
  labels,
  color,
  height = 96,
  showPeak = false,
}: ChartProps) {
  const theme = useTheme();
  const peak = Math.max(...values, 1);
  const barColor = color ?? theme.accent;

  return (
    <View
      style={[styles.chart, { backgroundColor: theme.surface, borderColor: theme.border }]}
      accessibilityLabel={title ? `${title} chart` : 'Chart'}>
      {title ? (
        <View style={styles.chartHead}>
          <Text style={[type.label, { color: theme.text }]}>{title}</Text>
          {showPeak ? (
            <Text style={[type.caption, { color: theme.textMuted }]}>Peak {peak}</Text>
          ) : null}
        </View>
      ) : null}

      <View style={[styles.bars, { height }]}>
        {values.map((value, index) => (
          <View key={`${index}-${value}`} style={styles.barSlot}>
            <View
              style={[
                styles.bar,
                {
                  height: Math.max(3, (value / peak) * height),
                  backgroundColor: barColor,
                  opacity: value === peak ? 1 : 0.55,
                },
              ]}
            />
          </View>
        ))}
      </View>

      {labels ? (
        <View style={styles.labels}>
          {labels.map((label, index) => (
            <Text key={`${label}-${index}`} style={[type.caption, styles.label, { color: theme.textMuted }]} numberOfLines={1}>
              {label}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    minWidth: 140,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADIUS.md,
    padding: SPACE.md,
    gap: SPACE.xxs,
  },
  tileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACE.xs },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: SPACE.xxs },
  progressTrack: { height: 6, borderRadius: 3, marginTop: SPACE.xs, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3 },
  chart: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADIUS.md,
    padding: SPACE.md,
    gap: SPACE.sm,
  },
  chartHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: SPACE.xs },
  barSlot: { flex: 1, alignItems: 'stretch', justifyContent: 'flex-end' },
  bar: { borderRadius: 4, minHeight: 3 },
  labels: { flexDirection: 'row', gap: SPACE.xs },
  label: { flex: 1, textAlign: 'center' },
});
