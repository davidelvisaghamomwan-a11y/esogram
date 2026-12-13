/**
 * Text with blue, tappable @mentions.
 *
 * `parseMentions` splits the words once; each mention is drawn as its own nested
 * `Text`, so the handle is blue and bold inside the sentence and a tap opens
 * that profile. Plain words stay in the normal text colour.
 *
 * Hashtags keep the same blue link, as they do on the rest of the app.
 */
import { StyleSheet, Text } from 'react-native';
import { useTheme } from '@/lib/theme';
import { go } from '@/utils/navigation';
import { parseMentions } from '@/utils/parseMentions';

const TAG_REGEX = /#[a-zA-Z0-9_]+/g;

/** Splits plain words once more so a #hashtag inside them stays a link. */
function textPieces(text: string): { text: string; tag: boolean }[] {
  const pieces: { text: string; tag: boolean }[] = [];
  let cursor = 0;
  for (const match of text.matchAll(TAG_REGEX)) {
    const start = match.index ?? 0;
    if (start > cursor) pieces.push({ text: text.slice(cursor, start), tag: false });
    pieces.push({ text: match[0], tag: true });
    cursor = start + match[0].length;
  }
  if (cursor < text.length) pieces.push({ text: text.slice(cursor), tag: false });
  return pieces;
}

export function MentionText({
  text,
  author,
  size = 15,
  numberOfLines,
  onMentionPress,
}: {
  text: string;
  /** When set, the bold handle leads the sentence as Instagram shows it. */
  author?: string;
  /** Font size in points. The comments sheet uses 15, previews use 13. */
  size?: number;
  numberOfLines?: number;
  /** Defaults to opening the profile of the handle. */
  onMentionPress?: (username: string) => void;
}) {
  const theme = useTheme();
  const { parts } = parseMentions(text);
  const lineHeight = Math.round(size * 1.35);

  return (
    <Text
      style={[styles.text, { color: theme.text, fontSize: size, lineHeight }]}
      numberOfLines={numberOfLines}
      accessibilityLabel={author ? `${author} ${text}` : text}>
      {author ? (
        <Text
          style={styles.author}
          onPress={() => go(`/profile/${author}`)}
          suppressHighlighting>
          {author}{' '}
        </Text>
      ) : null}
      {parts.map((part, index) => {
        if (part.kind === 'mention') {
          const username = part.username ?? part.text.slice(1);
          return (
            <Text
              key={`mention-${index}`}
              style={[styles.mention, { color: theme.accent }]}
              onPress={() => {
                if (onMentionPress) onMentionPress(username);
                else go(`/profile/${username}`);
              }}
              suppressHighlighting
              accessibilityRole="link"
              accessibilityLabel={`Open @${username}`}>
              {part.text}
            </Text>
          );
        }
        return textPieces(part.text).map((piece, pieceIndex) =>
          piece.tag ? (
            <Text
              key={`tag-${index}-${pieceIndex}`}
              style={[styles.link, { color: theme.accent }]}
              onPress={() => go(`/explore/tags/${piece.text.slice(1).toLowerCase()}`)}
              suppressHighlighting
              accessibilityRole="link"
              accessibilityLabel={`Open ${piece.text}`}>
              {piece.text}
            </Text>
          ) : (
            <Text key={`text-${index}-${pieceIndex}`}>{piece.text}</Text>
          )
        );
      })}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: { fontWeight: '400' },
  author: { fontWeight: '700' },
  mention: { fontWeight: '700' },
  link: { fontWeight: '500' },
});
