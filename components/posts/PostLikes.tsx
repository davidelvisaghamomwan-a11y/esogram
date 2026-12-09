import { StyleSheet, Text } from 'react-native';
import { TEXT } from './theme';

type Props = {
  count: number;
  likedBy?: string;
  likesLabel: string;
  likedByLabel: string;
  andLabel: string;
  othersLabel: string;
};

/** "Liked by wander.max and 1,234 others", or "128 likes" without a name. */
export function PostLikes({ count, likedBy, likesLabel, likedByLabel, andLabel, othersLabel }: Props) {
  const formatted = count.toLocaleString('en-US');

  if (likedBy && count > 1) {
    return (
      <Text style={styles.likes}>
        {likedByLabel} <Text style={styles.bold}>{likedBy}</Text> {andLabel} {formatted}{' '}
        {othersLabel}
      </Text>
    );
  }

  return (
    <Text style={styles.likes}>
      {formatted} {likesLabel}
    </Text>
  );
}

const styles = StyleSheet.create({
  likes: {
    color: TEXT,
    fontSize: 14,
    paddingHorizontal: 12,
    marginTop: 2,
  },
  bold: {
    fontWeight: '700',
  },
});
