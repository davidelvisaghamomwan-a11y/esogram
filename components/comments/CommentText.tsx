/**
 * A comment body with blue, tappable @mentions and #hashtags, plus any GIF the
 * author picked.
 *
 * The text is split once by `parseCommentText`, so each token is its own
 * `Text`. A mention opens `/profile/:username`, a hashtag opens
 * `/explore/tags/:tag` — the same paths as the deep links.
 *
 * A GIF is stored in the text as `[gif:URL]` and a picked photo as
 * `[image:URI]`; `splitGifTokens` pulls both out and they render under the
 * words, so the picture shows on every screen that uses this component.
 */
import { Image, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { parseCommentText, splitGifTokens } from '@/lib/mockComments';
import { go } from '@/utils/navigation';
import { fonts2026 } from '@/src/theme/fonts2026';

export function CommentText({
  text,
  author,
  numberOfLines,
  size = 13,
}: {
  text: string;
  /** When set, the bold handle leads the sentence as Instagram shows it. */
  author?: string;
  numberOfLines?: number;
  /** Font size in points; the comments sheet uses 15, the previews 13. */
  size?: number;
}) {
  const theme = useTheme();
  const { text: body, gifs, images } = splitGifTokens(text);
  const parts = parseCommentText(body);
  const showGifs = gifs.length > 0 && numberOfLines === undefined;
  const showImages = images.length > 0 && numberOfLines === undefined;

  return (
    <View style={styles.wrap}>
      <Text
        style={[styles.text, { color: theme.text, fontSize: size, lineHeight: Math.round(size * 1.35) }]}
        numberOfLines={numberOfLines}
        accessibilityLabel={author ? `${author} ${body}` : body}>
        {author ? (
          <Text
            style={styles.author}
            onPress={() => go(`/profile/${author}`)}
            suppressHighlighting>
            {author}{' '}
          </Text>
        ) : null}
        {parts.map((part, index) => {
          if (part.kind === 'text') {
            return <Text key={`t-${index}`}>{part.text}</Text>;
          }
          const isMention = part.kind === 'mention';
          const target = isMention
            ? `/profile/${part.text.slice(1)}`
            : `/explore/tags/${part.text.slice(1).toLowerCase()}`;
          return (
            <Text
              key={`${part.kind}-${index}`}
              style={[styles.link, { color: theme.accent, fontFamily: fonts2026.body, fontWeight: '700' }]}
              onPress={() => go(target)}
              suppressHighlighting
              accessibilityRole="link"
              accessibilityLabel={`Open ${part.text}`}>
              {part.text}
            </Text>
          );
        })}
      </Text>
      {showGifs
        ? gifs.map((url, index) => (
            <Image
              key={`${url}-${index}`}
              source={{ uri: url }}
              style={[styles.gif, { backgroundColor: theme.surface }]}
              accessibilityLabel="GIF"
            />
          ))
        : null}
      {showImages
        ? images.map((uri, index) => (
            <Image
              key={`${uri}-${index}`}
              source={{ uri }}
              style={[styles.photo, { backgroundColor: theme.surface }]}
              accessibilityLabel="Picture"
            />
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexShrink: 1 },
  text: { fontSize: 13, lineHeight: 18 },
  author: { fontSize: 13, fontWeight: '700' },
  link: { fontWeight: '500' },
  gif: { width: 172, height: 129, borderRadius: 10, marginTop: 6 },
  photo: { width: 172, height: 172, borderRadius: 10, marginTop: 6 },
});
