/**
 * The Story quiz sticker.
 *
 * A white card: "QUIZ" in grey, the question, then up to four answers. Before
 * a vote the rows are buttons; the correct row keeps its green tick in the
 * editor preview. After a vote every row shows the share of answers, with a
 * green bar on the right answer, and a confetti burst when the viewer got it.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { useTheme } from '@/lib/theme';

type Props = {
  question: string;
  options: readonly string[];
  /** The right answer, 0 to 3. */
  correctIndex: number;
  /** Answers per option; missing means no votes yet. */
  votes?: readonly number[];
  /** The viewer's answer, or null before they vote. */
  myVote?: number | null;
  onVote?: (index: number) => void;
  preview?: boolean;
  onSeeResults?: () => void;
  /** A smaller card, for the 9:16 preview on the create screen. */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function QuizSticker({
  question,
  options,
  correctIndex,
  votes = [],
  myVote = null,
  onVote,
  preview = false,
  onSeeResults,
  compact = false,
  style,
}: Props) {
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  const answered = myVote !== null;
  const total = votes.reduce((sum, value) => sum + Math.max(0, value), 0);
  const shares = useMemo(() => {
    const safe = Math.max(1, total);
    return options.map((_, index) => Math.round((Math.max(0, votes[index] ?? 0) / safe) * 100));
  }, [options, total, votes]);

  // Confetti: eight pieces that rise and fade once, when the answer is right.
  const burst = useRef(new Animated.Value(0)).current;
  const correct = answered && myVote === correctIndex;
  useEffect(() => {
    if (!correct) return;
    burst.setValue(0);
    Animated.timing(burst, { toValue: 1, duration: 1200, useNativeDriver: true }).start();
  }, [burst, correct]);

  return (
    <View style={[styles.card, compact ? styles.cardCompact : null, { backgroundColor: colors.pollCard }, style]}>
      <View style={styles.badge}>
        <Ionicons name="help-circle-outline" size={13} color={colors.pollMuted} />
        <Text style={[styles.badgeText, { color: colors.pollMuted }]}>QUIZ</Text>
      </View>

      <Text style={[styles.question, compact ? styles.questionCompact : null, { color: colors.pollText }, bold]} numberOfLines={3}>
        {question || 'Ask a quiz question'}
      </Text>

      {options.map((label, index) => {
        const right = index === correctIndex;
        const picked = myVote === index;
        return (
          <Pressable
            key={`quiz-${index}`}
            disabled={preview || !onVote}
            onPress={() => {
              if (myVote !== null) return;
              onVote?.(index);
            }}
            accessibilityRole="button"
            accessibilityLabel={answered ? `${label}: ${shares[index]}%` : `Answer ${label}`}
            style={({ pressed }) => [
              styles.option,
              compact ? styles.optionCompact : null,
              {
                borderColor: right && (answered || preview) ? colors.pollYes : colors.pollTrack,
                backgroundColor: right && (answered || preview) ? colors.pollYes : 'transparent',
              },
              pressed && !answered && !preview ? styles.pressed : null,
            ]}
          >
            <Text
              style={[
                styles.optionText,
                compact ? styles.optionTextCompact : null,
                { color: right && (answered || preview) ? '#FFFFFF' : colors.pollText },
                bold,
              ]}
              numberOfLines={1}
            >
              {label}
            </Text>
            {answered && total > 0 ? (
              <Text style={[styles.percent, { color: right ? '#FFFFFF' : colors.pollText }, bold]}>
                {`${shares[index]}%`}
              </Text>
            ) : null}
            {right && (answered || preview) ? (
              <View style={[styles.check, { backgroundColor: right && answered ? '#FFFFFF' : '#FFFFFF' }]}>
                <Ionicons name="checkmark" size={14} color={colors.pollYes} />
              </View>
            ) : picked ? (
              <Ionicons name="ellipse" size={10} color={colors.pollText} />
            ) : null}
          </Pressable>
        );
      })}

      <View style={styles.footer}>
        <Text style={[styles.footerText, { color: colors.pollMuted }]}>
          {preview
            ? 'Viewers see if they were right after voting'
            : answered
              ? total > 0
                ? `${total} votes`
                : 'Your answer is marked'
              : 'Pick one answer'}
        </Text>
        {answered && onSeeResults ? (
          <Pressable onPress={onSeeResults} accessibilityRole="button" accessibilityLabel="See quiz results">
            <Text style={[styles.link, bold]}>See results</Text>
          </Pressable>
        ) : null}
      </View>

      {correct ? (
        <View pointerEvents="none" style={styles.confetti}>
          {['🎉', '✨', '🎊', '⭐', '🎉', '✨'].map((piece, index) => (
            <Animated.Text
              key={`confetti-${index}`}
              style={[
                styles.confettiPiece,
                {
                  left: 18 + index * 40,
                  opacity: burst.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] }),
                  transform: [
                    {
                      translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [0, -70 - index * 8] }),
                    },
                  ],
                },
              ]}
            >
              {piece}
            </Animated.Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    minWidth: 250,
    maxWidth: 300,
    borderRadius: 16,
    padding: 16,
    gap: 10,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  badgeText: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6 },
  question: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
  option: {
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pressed: { opacity: 0.7 },
  optionText: { flex: 1, fontSize: 18, fontWeight: '700' },
  percent: { fontSize: 16, fontWeight: '700' },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  footerText: { fontSize: 14 },
  link: { fontSize: 14, color: '#1877F2' },
  cardCompact: { minWidth: 0, padding: 10, gap: 6, borderRadius: 12 },
  questionCompact: { fontSize: 15, lineHeight: 19 },
  optionCompact: { minHeight: 34, borderRadius: 10, paddingHorizontal: 9 },
  optionTextCompact: { fontSize: 14 },
  confetti: { ...StyleSheet.absoluteFillObject },
  confettiPiece: { position: 'absolute', top: 40, fontSize: 20 },
});
