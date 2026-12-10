/**
 * Caption with tappable #hashtags and @mentions.
 *
 * The whole caption is plain text except words that start with # or @, which
 * open the hashtag page or the profile. Used by post detail and the reels
 * player, so both behave the same.
 */
import { StyleSheet, Text } from 'react-native';
import type { StyleProp, TextStyle } from 'react-native';
import { useTheme } from '@/lib/theme';
import { go } from '@/utils/navigation';

const WORD_SPLIT = /(\s+)/;

export function CaptionText({
  caption,
  style,
  tapColor,
}: {
  caption: string;
  style?: StyleProp<TextStyle>;
  /** Override the link colour on a dark photo. */
  tapColor?: string;
}) {
  const theme = useTheme();
  const link = tapColor ?? theme.accent;

  return (
    <Text style={style}>
      {caption.split(WORD_SPLIT).map((word, index) => {
        if (word.startsWith('#') && word.length > 1) {
          const tag = word.slice(1).replace(/[.,!?]+$/, '');
          return (
            <Text
              key={`${word}-${index}`}
              style={[styles.link, { color: link }]}
              onPress={() => go(`/explore/hashtag/${encodeURIComponent(tag)}`)}
              suppressHighlighting>
              {word}
            </Text>
          );
        }
        if (word.startsWith('@') && word.length > 1) {
          const handle = word.slice(1).replace(/[.,!?]+$/, '');
          return (
            <Text
              key={`${word}-${index}`}
              style={[styles.link, { color: link }]}
              onPress={() => go(`/profile/${encodeURIComponent(handle)}`)}
              suppressHighlighting>
              {word}
            </Text>
          );
        }
        return <Text key={`${word}-${index}`}>{word}</Text>;
      })}
    </Text>
  );
}

const styles = StyleSheet.create({
  link: { fontWeight: '600' },
});
