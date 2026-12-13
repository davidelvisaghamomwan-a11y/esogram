/**
 * A comment body with blue, tappable @mentions and #hashtags, plus any GIF the
 * author picked.
 *
 * `MentionText` draws the words and the blue handles, so a comment reads the
 * same here, in a reply and on a caption. A mention opens `/profile/:username`,
 * the same path as the deep links.
 *
 * A GIF is stored in the text as `[gif:URL]`; `splitGifTokens` pulls it out and
 * the image renders under the words, so a GIF comment shows the GIF on every
 * screen that uses this component.
 */
import { Image, StyleSheet, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import { splitGifTokens } from '@/lib/mockComments';
import { MentionText } from '@/components/MentionText';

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
  const { text: body, gifs } = splitGifTokens(text);
  const showGifs = gifs.length > 0 && numberOfLines === undefined;

  return (
    <View style={styles.wrap}>
      <MentionText text={body} author={author} size={size} numberOfLines={numberOfLines} />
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
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexShrink: 1 },
  gif: { width: 172, height: 129, borderRadius: 10, marginTop: 6 },
});
