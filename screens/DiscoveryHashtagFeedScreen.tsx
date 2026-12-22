import { Ionicons } from '@expo/vector-icons';
import { fonts2026 } from '@/src/theme/fonts2026';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ExploreGrid } from '@/components/explore/ExploreGrid';
import { useTheme } from '@/lib/theme';
import type { ExplorePost } from '@/types/ExplorePost';

export type HashtagFeedTab = 'top' | 'recent' | 'reels';
const tabs: { id: HashtagFeedTab; title: string }[] = [
  { id: 'top', title: 'Top' }, { id: 'recent', title: 'Recent' }, { id: 'reels', title: 'Reels' },
];

export function HashtagFeedScreen({ hashtagName, load, onBack, onOpenPost }: {
  hashtagName: string;
  load: (tag: string, tab: HashtagFeedTab) => Promise<ExplorePost[]>;
  onBack: () => void;
  onOpenPost: (post: ExplorePost, order: ExplorePost[]) => void;
}) {
  const theme = useTheme();
  const fontsLoaded = true; // Shared fonts are loaded by the root navigator.
  const [tab, setTab] = useState<HashtagFeedTab>('top');
  const [posts, setPosts] = useState<ExplorePost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setPosts([]);
    void load(hashtagName, tab).then((items) => {
      if (active) setPosts(items.slice(0, 30));
    }).catch(() => {
      if (active) setError('Could not load posts. Please try again.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [hashtagName, tab, load]);

  const header = <View>
    <View style={styles.header}>
      <TouchableOpacity style={styles.back} onPress={onBack} accessibilityRole="button" accessibilityLabel="Back">
        <Ionicons name="chevron-back" size={27} color={theme.text} />
      </TouchableOpacity>
      <Text numberOfLines={1} style={[styles.title, { color: theme.text }, fontsLoaded && styles.bold]}>#{hashtagName.replace(/^#/, '')}</Text>
      <View style={styles.back} />
    </View>
    <View style={[styles.tabs, { borderBottomColor: theme.border }]}>
      {tabs.map((item) => {
        const selected = item.id === tab;
        return <TouchableOpacity key={item.id} onPress={() => setTab(item.id)} accessibilityRole="tab" accessibilityState={{ selected }} style={[styles.tab, selected && { borderBottomColor: theme.text, borderBottomWidth: 2 }]}>
          <View style={[styles.pill, !selected && { backgroundColor: theme.input }]}>
            {item.id === 'reels' ? <Ionicons name="videocam-outline" size={18} color={selected ? theme.text : theme.textMuted} /> : null}
            <Text style={[styles.tabText, { color: selected ? theme.text : theme.textMuted }, fontsLoaded && styles.bold]}>{item.title}</Text>
          </View>
        </TouchableOpacity>;
      })}
    </View>
  </View>;

  return <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.background }]}>
    <ExploreGrid posts={posts} onPress={(post) => onOpenPost(post, posts)} header={header} empty={loading ? <ActivityIndicator color={theme.accent} style={styles.empty} /> : <Text style={[styles.emptyText, { color: theme.textMuted }]}>{error || 'No posts found.'}</Text>} />
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  bold: { fontFamily: fonts2026.sansBold },
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 24 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8, gap: 6 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 52 },
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: 10, gap: 6, minHeight: 42, alignSelf: 'stretch' },
  tabText: { fontSize: 18 },
  empty: { marginTop: 32 },
  emptyText: { marginTop: 28, textAlign: 'center' },
});
