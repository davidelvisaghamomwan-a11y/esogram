import { StyleSheet, View } from 'react-native';
import { LINE } from './theme';

/** Grey blocks in the shape of a post, shown on the first load. */
export function PostSkeleton() {
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.avatar} />
        <View style={styles.lines}>
          <View style={[styles.line, { width: 120 }]} />
          <View style={[styles.line, { width: 80, marginTop: 6 }]} />
        </View>
      </View>
      <View style={styles.media} />
      <View style={styles.actions}>
        <View style={styles.actionDot} />
        <View style={styles.actionDot} />
        <View style={styles.actionDot} />
      </View>
      <View style={[styles.line, { width: 160, marginLeft: 12, marginTop: 8 }]} />
      <View style={[styles.line, { width: 240, marginLeft: 12, marginTop: 8 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#000000',
    borderBottomWidth: 1,
    borderBottomColor: LINE,
    paddingBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1E1E1E',
  },
  lines: {
    marginLeft: 10,
  },
  line: {
    height: 10,
    borderRadius: 5,
    backgroundColor: '#1E1E1E',
  },
  media: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: '#151515',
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
    backgroundColor: '#1E1E1E',
  },
});
