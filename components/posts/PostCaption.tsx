import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { LINK, TEXT } from './theme';

type Props = {
  username: string;
  caption: string;
  tags: string[];
  moreLabel: string;
};

const COLLAPSE_AFTER = 90;

/** Username, caption and blue hashtags, with "… more" for long text. */
export function PostCaption({ username, caption, tags, moreLabel }: Props) {
  const [expanded, setExpanded] = useState(false);
  const tagLine = tags.map((tag) => (tag.startsWith('#') ? tag : `#${tag}`)).join(' ');
  const long = caption.length > COLLAPSE_AFTER;

  return (
    <Text style={styles.caption} numberOfLines={expanded || !long ? undefined : 2}>
      <Text style={styles.username}>{username} </Text>
      {caption}
      {tagLine ? <Text style={styles.tags}> {tagLine}</Text> : null}
      {long && !expanded ? (
        <Text style={styles.more} onPress={() => setExpanded(true)}>
          {' '}
          … {moreLabel}
        </Text>
      ) : null}
    </Text>
  );
}

const styles = StyleSheet.create({
  caption: {
    color: TEXT,
    fontSize: 14,
    lineHeight: 19,
    paddingHorizontal: 12,
    marginTop: 5,
  },
  username: {
    fontWeight: '700',
  },
  tags: {
    color: LINK,
  },
  more: {
    color: '#A8A8A8',
  },
});
