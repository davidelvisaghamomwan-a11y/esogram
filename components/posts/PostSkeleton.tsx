import { StyleSheet, View } from 'react-native';
import { useTheme } from '@/lib/theme';

/** Grey blocks in the shape of a post, shown on the first load. */
export function PostSkeleton() {
  const theme = useTheme();
  const block = { backgroundColor: theme.skeleton };

  return (
    <View style={[styles.card, { backgroundColor: theme.background, borderBottomColor: theme.border }]}>
      <View style={styles.header}>
        <View style={[styles.avatar, block]} />
        <View style={styles.lines}>
          <View style={[styles.line, block, { width: '46%' }]} />
          <View style={[styles.line, block, { width: '32%', marginTop: 6 }]} />
        </View>
      </View>
      <View style={[styles.media, block]} />
      <View style={styles.actions}>
        <View style={[styles.actionDot, block]} />
        <View style={[styles.actionDot, block]} />
        <View style={[styles.actionDot, block]} />
      </View>
      <View style={[styles.line, block, { width: '58%', marginLeft: 12, marginTop: 8 }]} />
      <View style={[styles.line, block, { width: '80%', marginLeft: 12, marginTop: 8 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  lines: {
    flex: 1,
    marginLeft: 10,
  },
  line: {
    height: 10,
    borderRadius: 5,
  },
  media: {
    width: '100%',
    aspectRatio: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: 18,
    paddingHorizontal: 12,
    paddingTop: 12,
  },
  actionDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
});
