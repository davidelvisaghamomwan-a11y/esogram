/**
 * Display settings — /settings/display
 *
 * Deep link: instaclone://settings/display
 *            https://instaclone.app/settings/display
 *
 * Why these five choices:
 *   - Text Size changes the base font everywhere that uses the responsive
 *     hook: Small 13, Normal 14, Large 15 on a normal phone.
 *   - Dark Mode is the same manual Light / Dark / System choice as the profile.
 *   - Reduce Motion calms the animated entrances.
 *   - High Contrast strengthens borders and secondary text.
 *   - Full-Width Feed turns off the 600 max width on a tablet.
 *
 * The preview below updates live, so a choice is seen before it is kept. Every
 * value is saved on the device in `store/responsiveStore.ts`.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Device from 'expo-device';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useResponsive } from '@/hooks/useResponsive';
import { useTheme } from '@/lib/theme';
import { useResponsiveStore, type TextSize } from '@/store/responsiveStore';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsScreen,
  SettingsToggleRow,
} from '@/components/settings/ui';

const TEXT_SIZES: { value: TextSize; label: string; hint: string }[] = [
  { value: 'small', label: 'Small', hint: '13' },
  { value: 'normal', label: 'Normal', hint: '14' },
  { value: 'large', label: 'Large', hint: '15' },
];

export default function DisplaySettingsScreen() {
  const theme = useTheme();
  const { width, height, isTablet, isFoldable, isSmall, fontSize, maxWidth } = useResponsive();
  const { width: liveWidth } = useWindowDimensions();
  const textSize = useResponsiveStore((state) => state.textSize);
  const setTextSize = useResponsiveStore((state) => state.setTextSize);
  const showFullWidthFeed = useResponsiveStore((state) => state.showFullWidthFeed);
  const setShowFullWidthFeed = useResponsiveStore((state) => state.setShowFullWidthFeed);
  const reduceMotion = useResponsiveStore((state) => state.reduceMotion);
  const setReduceMotion = useResponsiveStore((state) => state.setReduceMotion);
  const highContrast = useResponsiveStore((state) => state.highContrast);
  const setHighContrast = useResponsiveStore((state) => state.setHighContrast);

  const deviceLabel = Device.modelName ?? 'This device';

  return (
    <SettingsScreen title="Display" subtitle={deviceLabel}>
      <SectionHeader title="Text size" />
      <SettingsGroup footer="Changes the base text size on every screen that uses the responsive layout.">
        <View style={styles.segmentRow}>
          {TEXT_SIZES.map((item) => {
            const active = textSize === item.value;
            return (
              <Pressable
                key={item.value}
                onPress={() => setTextSize(item.value)}
                style={[
                  styles.segment,
                  {
                    backgroundColor: active ? theme.accent : theme.surface,
                    borderColor: active ? theme.accent : theme.border,
                  },
                ]}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Text size ${item.label}`}>
                <Text style={[styles.segmentLabel, { color: active ? '#FFFFFF' : theme.text }]}>
                  {item.label}
                </Text>
                <Text style={[styles.segmentHint, { color: active ? 'rgba(255,255,255,0.85)' : theme.textMuted }]}>
                  {item.hint}px
                </Text>
              </Pressable>
            );
          })}
        </View>
      </SettingsGroup>

      <SectionHeader title="Appearance" />
      <SettingsGroup>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={[styles.rowTitle, { color: theme.text }]}>Theme</Text>
            <Text style={[styles.rowHint, { color: theme.textMuted }]}>Light, Dark or follow the system.</Text>
          </View>
        </View>
        <View style={styles.segmentRow}>
          {(['light', 'dark', 'system'] as const).map((mode) => {
            const active = theme.mode === mode;
            return (
              <Pressable
                key={mode}
                onPress={() => theme.setMode(mode)}
                style={[
                  styles.segment,
                  {
                    backgroundColor: active ? theme.accent : theme.surface,
                    borderColor: active ? theme.accent : theme.border,
                  },
                ]}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${mode} mode`}>
                <Text style={[styles.segmentLabel, { color: active ? '#FFFFFF' : theme.text }]}>
                  {mode === 'system' ? 'System' : mode === 'dark' ? 'Dark' : 'Light'}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <SettingsToggleRow
          title="Reduce motion"
          subtitle="Shorten the entrances and the confetti."
          icon="pause-circle-outline"
          value={reduceMotion}
          onChange={setReduceMotion}
        />
        <SettingsToggleRow
          title="High contrast"
          subtitle="Stronger borders and darker secondary text."
          icon="contrast-outline"
          value={highContrast}
          onChange={setHighContrast}
        />
        <SettingsToggleRow
          title="Full-width feed on tablet"
          subtitle="Off keeps the 600-point centred column; on fills the screen."
          icon="resize-outline"
          value={showFullWidthFeed}
          onChange={setShowFullWidthFeed}
        />
      </SettingsGroup>

      <SectionHeader title="Preview" />
      <View style={[styles.previewFrame, { borderColor: theme.border, backgroundColor: theme.background }]}>
        <View style={[styles.previewHeader, { borderBottomColor: theme.border }]}>
          <View style={[styles.previewAvatar, { backgroundColor: theme.skeleton }]} />
          <View style={{ flex: 1, gap: 4 }}>
            <View style={[styles.bar, { width: '42%', backgroundColor: theme.textMuted }]} />
            <View style={[styles.bar, { width: '28%', backgroundColor: theme.border }]} />
          </View>
          <Ionicons name="ellipsis-horizontal" size={16} color={theme.textMuted} />
        </View>
        <View
          style={[
            styles.previewImage,
            { backgroundColor: theme.skeleton, maxWidth: Math.min(maxWidth, 600), alignSelf: 'center' },
          ]}
        />
        <Text style={[styles.previewCaption, { color: theme.text, fontSize }]}>
          This is how a caption looks at {textSize} text size.
        </Text>
        <Text style={[styles.previewMeta, { color: theme.textMuted }]}>
          {Math.round(width)} × {Math.round(height)} · {isFoldable ? 'Fold' : isTablet ? 'Tablet' : isSmall ? 'Small phone' : 'Phone'}
          {showFullWidthFeed ? ' · full width' : ''}
        </Text>
      </View>

      <SettingsNote text="Feed and profile stay portrait. Only the video player and Reels can rotate." icon="phone-portrait-outline" />
      <SettingsNote text={`The window is ${Math.round(liveWidth)} points wide. The content column is at most ${Math.round(maxWidth)}.`} icon="resize-outline" />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  segmentRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 12, flexWrap: 'wrap' },
  segment: {
    flexGrow: 1,
    minWidth: 84,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 9,
    alignItems: 'center',
    gap: 2,
  },
  segmentLabel: { fontSize: 14, fontWeight: '700' },
  segmentHint: { fontSize: 11 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 12 },
  rowText: { flex: 1, gap: 3 },
  rowTitle: { fontSize: 15, fontWeight: '600' },
  rowHint: { fontSize: 12, lineHeight: 17 },
  previewFrame: {
    marginHorizontal: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    overflow: 'hidden',
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  previewAvatar: { width: 34, height: 34, borderRadius: 17 },
  bar: { height: 7, borderRadius: 4 },
  previewImage: { width: '100%', aspectRatio: 1 },
  previewCaption: { paddingHorizontal: 12, paddingTop: 10, lineHeight: 19 },
  previewMeta: { paddingHorizontal: 12, paddingBottom: 12, paddingTop: 4, fontSize: 11 },
});
