import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useTheme } from '@/lib/theme';

type Props = {
  username: string;
  caption: string;
  tags: string[];
  moreLabel: string;
};

const COLLAPSE_AFTER = 90;

/** Username, caption and blue hashtags, with "… more" for long text. */
export function PostCaption({ username, caption, tags, moreLabel }: Props) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);
  const tagLine = tags.map((tag) => (tag.startsWith('#') ? tag : `#${tag}`)).join(' ');
  const long = caption.length > COLLAPSE_AFTER;

  return (
    <Text
      style={[styles.caption, { color: theme.text }]}
      numberOfLines={expanded || !long ? undefined : 2}>
      <Text style={styles.username}>{username} </Text>
      {caption}
      {tagLine ? <Text style={{ color: theme.accent }}> {tagLine}</Text> : null}
      {long && !expanded ? (
        <Text style={{ color: theme.textMuted }} onPress={() => setExpanded(true)}>
          {' '}
          … {moreLabel}
        </Text>
      ) : null}
    </Text>
  );
}

const styles = StyleSheet.create({
  caption: {
    fontSize: 14,
    lineHeight: 19,
    paddingHorizontal: 12,
    marginTop: 4,
  },
  username: {
    fontWeight: '700',
  },
});
