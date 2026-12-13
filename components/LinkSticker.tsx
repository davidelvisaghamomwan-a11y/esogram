/**
 * The Story link sticker.
 *
 * A white pill with a link icon and the sticker text. In the viewer a tap
 * records the click in D1, then opens the page in the browser. The poster sees
 * the click count and the list of people who tapped.
 */
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { useTheme } from '@/lib/theme';

type Props = {
  text: string;
  url?: string;
  clicks?: number;
  preview?: boolean;
  onPress?: () => void;
  onSeeClicks?: () => void;
  /** The create screen shows a smaller pill. */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function LinkSticker({
  text,
  url,
  clicks = 0,
  preview = false,
  onPress,
  onSeeClicks,
  compact = false,
  style,
}: Props) {
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;

  return (
    <View style={[styles.wrap, style]}>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        style={({ pressed }) => [
          styles.pill,
          { backgroundColor: colors.pollCard },
          compact ? styles.pillCompact : null,
          pressed ? styles.pressed : null,
        ]}
        accessibilityRole={onPress ? 'link' : 'text'}
        accessibilityLabel={`${text}${url ? `, opens ${url}` : ''}`}
      >
        <View style={[styles.iconCircle, { backgroundColor: colors.surface }]}>
          <Ionicons name="link" size={compact ? 16 : 18} color={colors.textMuted} />
        </View>
        <Text style={[styles.text, { color: colors.text }, bold]} numberOfLines={1}>
          {text || 'Visit Website'}
        </Text>
      </Pressable>

      {!preview && onSeeClicks ? (
        <Pressable onPress={onSeeClicks} accessibilityRole="button" accessibilityLabel="See link clicks">
          <Text style={[styles.clicks, bold, { color: colors.text }]}>{`Link Clicks (${clicks})`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 8 },
  pill: {
    minHeight: 52,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    shadowColor: '#000000',
    shadowOpacity: 0.24,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  pillCompact: { minHeight: 44, paddingVertical: 8 },
  pressed: { opacity: 0.85 },
  iconCircle: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 18, fontWeight: '700', maxWidth: 220 },
  clicks: { fontSize: 16, fontWeight: '700' },
});
