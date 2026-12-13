/**
 * The Story question sticker.
 *
 * A rounded card on the photo: a question mark badge, the big prompt and the
 * poster's question. Four colours: purple to pink (the default), white, black
 * and green. A viewer sees a one-line answer box under the card; the poster's
 * tap opens Story Responses.
 *
 * Colours come from `lib/theme.tsx`; the card sits on a photo, so the theme
 * only decides the text colours, never the sticker fill.
 */
import { Ionicons } from '@expo/vector-icons';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';

type Props = {
  /** The big line, "Ask me anything". */
  title?: string;
  /** The poster's question, drawn as "Q: …". */
  question: string;
  /** `gradient`, `white`, `black` or `green`. */
  color?: string;
  /** The card is small and not interactive: editor and create previews. */
  preview?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
};

const FILL: Record<string, { from: string; to: string; text: string; soft: string }> = {
  gradient: { from: '#9333EA', to: '#EC4899', text: '#FFFFFF', soft: 'rgba(255,255,255,0.86)' },
  white: { from: '#FFFFFF', to: '#FFFFFF', text: '#111111', soft: 'rgba(17,17,17,0.6)' },
  black: { from: '#111111', to: '#111111', text: '#FFFFFF', soft: 'rgba(255,255,255,0.7)' },
  green: { from: '#22C55E', to: '#4ADE80', text: '#FFFFFF', soft: 'rgba(255,255,255,0.85)' },
};

/** The colours of one sticker choice; Create Question draws the same card. */
export function questionFill(color?: string) {
  return FILL[color ?? 'gradient'] ?? FILL.gradient;
}

/** One slice colour of the fill, 0 to `steps - 1`. */
export function questionSlice(color: string | undefined, slice: number, steps = 16): string {
  const fill = questionFill(color);
  return mix(fill.from, fill.to, steps <= 1 ? 0 : slice / (steps - 1));
}

/** Mixes two #RRGGBB colours; `amount` 0 gives the first one. */
function mix(from: string, to: string, amount: number): string {
  const read = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const a = read(from);
  const b = read(to);
  const channel = (index: number) => Math.round(a[index] + (b[index] - a[index]) * amount);
  return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`;
}

/** The fill drawn as slices, so no gradient library is needed. */
const SLICES = 16;

export function QuestionSticker({
  title = 'Ask me anything',
  question,
  color = 'gradient',
  preview = false,
  onPress,
  style,
}: Props) {
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  const fill = questionFill(color);

  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`Question sticker: ${question}`}
      style={[styles.card, style]}
    >
      {/* The gradient fill, clipped by the card's radius. */}
      <View style={[StyleSheet.absoluteFill, styles.fill]} pointerEvents="none">
        {Array.from({ length: SLICES }).map((_, slice) => (
          <View
            key={`q-${slice}`}
            style={[
              styles.slice,
              { backgroundColor: mix(fill.from, fill.to, slice / (SLICES - 1)) },
            ]}
          />
        ))}
      </View>

      <View style={styles.titleRow}>
        <View style={[styles.badge, { borderColor: fill.soft }]}>
          <Ionicons name="help" size={14} color={fill.text} />
        </View>
        <Text style={[styles.title, { color: fill.text }, bold]} numberOfLines={2}>
          {title}
        </Text>
      </View>

      <Text style={[styles.question, { color: fill.text }, bold]} numberOfLines={3}>
        {`Q: ${question || 'Ask me anything'}`}
      </Text>

      {!preview && onPress ? (
        <Text style={[styles.hint, { color: fill.soft }]}>Tap to see the answers</Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minWidth: 250,
    maxWidth: 300,
    borderRadius: 16,
    padding: 16,
    gap: 8,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  fill: { flexDirection: 'row' },
  slice: { flex: 1, height: '100%' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 22, fontWeight: '700', flexShrink: 1, lineHeight: 27 },
  question: { fontSize: 18, fontWeight: '700', lineHeight: 24 },
  hint: { fontSize: 12 },
});
