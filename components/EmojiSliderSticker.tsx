/**
 * The Story emoji slider sticker.
 *
 * A white card with the question and a track. The viewer drags the emoji from
 * left (0) to right (100); on release the value goes to the poster. After a
 * vote the card shows the average instead of the track.
 */
import { useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { GradientFill } from '@/components/GradientFill';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { useTheme } from '@/lib/theme';

type Props = {
  question: string;
  emoji: string;
  /** The viewer's answer, 0 to 100. Null before they vote. */
  myValue?: number | null;
  average?: number;
  votes?: number;
  onVote?: (value: number) => void;
  preview?: boolean;
  onSeeVoters?: () => void;
  /** A smaller card, for the 9:16 preview on the create screen. */
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function EmojiSliderSticker({
  question,
  emoji,
  myValue = null,
  average = 0,
  votes = 0,
  onVote,
  preview = false,
  onSeeVoters,
  compact = false,
  style,
}: Props) {
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  const [trackWidth, setTrackWidth] = useState(220);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const live = useRef(50);
  const answered = myValue !== null;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !answered && !preview,
        onMoveShouldSetPanResponder: () => !answered && !preview,
        onPanResponderGrant: (event) => {
          const value = Math.max(0, Math.min(100, (event.nativeEvent.locationX / Math.max(1, trackWidth)) * 100));
          live.current = value;
          setDragValue(value);
        },
        onPanResponderMove: (event) => {
          const value = Math.max(0, Math.min(100, (event.nativeEvent.locationX / Math.max(1, trackWidth)) * 100));
          live.current = value;
          setDragValue(value);
        },
        onPanResponderRelease: () => {
          setDragValue(null);
          onVote?.(Math.round(live.current));
        },
      }),
    [answered, onVote, preview, trackWidth]
  );

  const shown = answered ? Math.round(myValue ?? 0) : Math.round(dragValue ?? 50);

  if (answered && !preview) {
    return (
      <View style={[styles.card, compact ? styles.cardCompact : null, { backgroundColor: colors.pollCard }, style]}>
        <Text style={[styles.question, compact ? styles.questionCompact : null, { color: colors.pollText }, bold]} numberOfLines={2}>
          {question}
        </Text>
        <Text style={styles.bigEmoji}>{emoji}</Text>
        <Text style={[styles.average, { color: colors.pollText }, bold]}>
          {`Average ${Math.round(average || myValue || 0)}%`}
        </Text>
        <View style={styles.footerRow}>
          <Text style={[styles.small, { color: colors.pollMuted }]}>{`${votes} votes`}</Text>
          {onSeeVoters ? (
            <Pressable onPress={onSeeVoters} accessibilityRole="button" accessibilityLabel="See voters">
              <Text style={[styles.link, bold]}>See voters</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.card, compact ? styles.cardCompact : null, { backgroundColor: colors.pollCard }, style]}>
      <Text style={[styles.question, compact ? styles.questionCompact : null, { color: colors.pollText }, bold]} numberOfLines={2}>
        {question}
      </Text>

      <View
        style={styles.trackWrap}
        onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
        {...(preview ? {} : pan.panHandlers)}
      >
        <View style={[styles.track, { backgroundColor: colors.pollTrack }]}>
          <View style={{ width: `${shown}%` as `${number}%`, height: 8, borderRadius: 4, overflow: 'hidden' }}>
            <GradientFill from="#F472B6" to="#EC4899" steps={10} />
          </View>
        </View>
        <View style={[styles.thumb, { left: `${shown}%` as `${number}%` }]}>
          <Text style={styles.thumbEmoji}>{emoji}</Text>
        </View>
      </View>

      <Text style={[styles.small, { color: colors.pollMuted }]}>
        {preview ? 'Viewers drag the emoji to answer' : 'Drag the emoji, then let go'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    minWidth: 250,
    maxWidth: 300,
    borderRadius: 16,
    padding: 16,
    gap: 12,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  question: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
  cardCompact: { minWidth: 0, padding: 10, gap: 8, borderRadius: 12 },
  questionCompact: { fontSize: 15, lineHeight: 19 },
  trackWrap: { height: 48, justifyContent: 'center' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  thumb: {
    position: 'absolute',
    marginLeft: -16,
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbEmoji: { fontSize: 30 },
  bigEmoji: { fontSize: 56, alignSelf: 'center' },
  average: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  small: { fontSize: 14 },
  footerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  link: { fontSize: 14, color: '#1877F2' },
});
