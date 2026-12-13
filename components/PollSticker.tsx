/**
 * The Story poll sticker.
 *
 * One white card on top of a story photo: the question, then the two answers.
 * Before a vote the rows are buttons. After a vote the same rows show the
 * result: a purple-to-pink bar for the answers people picked and a grey bar for
 * the one they did not. The poster gets a "See voters" button.
 *
 * The editor uses `preview` to draw the card while the poll is still a draft.
 * Colours come from `lib/theme.tsx`; the card is white in both themes because
 * it sits on a photo, as on Instagram.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { useTheme } from '@/lib/theme';

export type PollAnswer = 'Yes' | 'No';

type Props = {
  question: string;
  option1: string;
  option2: string;
  /** Vote totals in option order. */
  votes?: readonly [number, number];
  /** The viewer's answer, or null before they vote. */
  myVote?: PollAnswer | null;
  onVote?: (answer: PollAnswer) => void;
  onSeeVoters?: () => void;
  /** "Poll ends in 23h" or "Poll ended 12m ago". */
  endsLabel?: string;
  /** Draft card: no buttons, no numbers. */
  preview?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Mixes two #RRGGBB colours; `amount` 0 gives the first one. */
function mix(from: string, to: string, amount: number): string {
  const read = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const a = read(from);
  const b = read(to);
  const channel = (index: number) => Math.round(a[index] + (b[index] - a[index]) * amount);
  return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`;
}

/** A bar drawn as 14 slices, so no gradient library is needed. */
const BARS = 14;

export function PollSticker({
  question,
  option1,
  option2,
  votes = [0, 0],
  myVote = null,
  onVote,
  onSeeVoters,
  endsLabel,
  preview = false,
  style,
}: Props) {
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  const total = Math.max(0, votes[0]) + Math.max(0, votes[1]);
  // A draft shows the two answers; only a vote turns the card into results.
  const answered = myVote !== null;
  const shares = useMemo(() => {
    const safe = Math.max(1, total);
    return [
      Math.round((Math.max(0, votes[0]) / safe) * 100),
      Math.round((Math.max(0, votes[1]) / safe) * 100),
    ] as [number, number];
  }, [total, votes]);

  const rows: { label: string; answer: PollAnswer; index: 0 | 1 }[] = [
    { label: option1 || 'Yes', answer: 'Yes', index: 0 },
    { label: option2 || 'No', answer: 'No', index: 1 },
  ];

  return (
    <View
      style={[styles.card, { backgroundColor: colors.pollCard, borderColor: colors.pollTrack }, style]}
      accessibilityLabel={`Poll: ${question}`}
    >
      <Text style={[styles.question, { color: colors.pollText }, bold]} numberOfLines={3}>
        {question || 'Ask a question…'}
      </Text>

      {rows.map((row) => {
        const picked = myVote === row.answer;
        const showResult = answered;
        return (
          <Pressable
            key={row.answer}
            disabled={preview || !onVote}
            accessibilityRole="button"
            accessibilityLabel={showResult ? `${row.label}: ${shares[row.index]}%` : `Vote ${row.label}`}
            onPress={() => onVote?.(row.answer)}
            style={({ pressed }) => [
              styles.row,
              { borderColor: colors.pollTrack },
              preview && styles.rowPreview,
              !preview && myVote === null && styles.rowButton,
              pressed && myVote === null && !preview ? styles.rowPressed : null,
            ]}
          >
            {/* Dot: a green tick on a live poll, a green tick on the voter's
                own answer, a hollow circle on everything else. */}
            {picked || (preview && row.index === 0) ? (
              <View style={[styles.dotFilled, { backgroundColor: colors.pollYes }]}>
                <Ionicons name="checkmark" size={16} color="#FFFFFF" />
              </View>
            ) : (
              <View style={[styles.dotHollow, { borderColor: colors.pollTrack }]} />
            )}

            <View style={styles.rowBody}>
              <View style={styles.labelRow}>
                <Text
                  style={[styles.label, { color: colors.pollText }, bold]}
                  numberOfLines={1}
                >
                  {row.label}
                </Text>
                {showResult ? (
                  <Text style={[styles.percent, { color: colors.pollText }, bold]}>{`${shares[row.index]}%`}</Text>
                ) : preview ? null : (
                  <Text style={[styles.voteHint, { color: colors.pollMuted }]}>Vote</Text>
                )}
              </View>

              {showResult ? (
                row.index === 0 ? (
                  <View style={styles.barTrack}>
                    <View style={styles.gradientBar}>
                      {Array.from({ length: BARS }).map((_, slice) => (
                        <View
                          key={`yes-${slice}`}
                          style={[
                            styles.gradientSlice,
                            {
                              backgroundColor: mix(colors.pollGradientStart, colors.pollGradientEnd, slice / (BARS - 1)),
                              opacity: slice / (BARS - 1) <= shares[row.index] / 100 ? 1 : 0,
                            },
                          ]}
                        />
                      ))}
                    </View>
                  </View>
                ) : (
                  <View style={[styles.barTrack, { backgroundColor: colors.pollTrack }]}>
                    <View
                      style={[
                        styles.greyBar,
                        { backgroundColor: colors.pollTrack, width: `${shares[row.index]}%` as `${number}%` },
                      ]}
                    />
                  </View>
                )
              ) : null}
            </View>
          </Pressable>
        );
      })}

      <View style={styles.footer}>
        <Text style={[styles.footerText, { color: colors.pollMuted }]} numberOfLines={2}>
          {preview
            ? 'Votes are anonymous to viewers, only you see who voted'
            : myVote !== null
              ? `${total} votes${endsLabel ? ' · ' + endsLabel : ''}`
              : endsLabel || 'Poll ends in 24h'}
        </Text>
        {!preview && onSeeVoters ? (
          <Pressable
            onPress={onSeeVoters}
            style={({ pressed }) => [styles.votersButton, { borderColor: colors.pollTrack }, pressed && styles.rowPressed]}
            accessibilityRole="button"
            accessibilityLabel="See voters"
          >
            <Ionicons name="people-outline" size={14} color={colors.pollText} />
            <Text style={[styles.votersText, { color: colors.pollText }, bold]}>See voters</Text>
          </Pressable>
        ) : null}
      </View>

      {!preview && myVote === null && onVote ? (
        <Text style={[styles.anonymous, { color: colors.pollMuted }]}>Tap an answer to vote. You can vote once.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    minWidth: 240,
    maxWidth: 290,
    borderRadius: 16,
    padding: 16,
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  question: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  rowPreview: { borderColor: 'transparent' },
  rowButton: { borderWidth: 1 },
  rowPressed: { opacity: 0.6 },
  dotFilled: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotHollow: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
  },
  rowBody: { flex: 1, gap: 4 },
  percent: {
    fontSize: 18,
    fontWeight: '700',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  label: {
    fontSize: 18,
    fontWeight: '700',
    flexShrink: 1,
  },
  voteHint: { fontSize: 13 },
  barTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: 'transparent',
    overflow: 'hidden',
  },
  gradientBar: { flexDirection: 'row', height: 8 },
  gradientSlice: { flex: 1, height: 8 },
  greyBar: { height: 8, borderRadius: 4 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  footerText: {
    flexShrink: 1,
    fontSize: 14,
    lineHeight: 18,
  },
  votersButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minHeight: 32,
  },
  votersText: { fontSize: 13, fontWeight: '600' },
  anonymous: { fontSize: 12 },
});
