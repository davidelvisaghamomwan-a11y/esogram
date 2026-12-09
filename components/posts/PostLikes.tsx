import { StyleSheet, Text } from 'react-native';
import { useTheme } from '@/lib/theme';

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
  const theme = useTheme();
  const formatted = count.toLocaleString('en-US');

  if (likedBy && count > 1) {
    return (
      <Text style={[styles.likes, { color: theme.text }]}>
        {likedByLabel} <Text style={styles.bold}>{likedBy}</Text> {andLabel} {formatted}{' '}
        {othersLabel}
      </Text>
    );
  }

  return (
    <Text style={[styles.likes, { color: theme.text }]}>
      {formatted} {likesLabel}
    </Text>
  );
}

const styles = StyleSheet.create({
  likes: {
    fontSize: 14,
    paddingHorizontal: 12,
    marginTop: 2,
  },
  bold: {
    fontWeight: '700',
  },
});
