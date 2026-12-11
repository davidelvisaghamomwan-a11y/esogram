/**
 * Effects — /filters/effects (instaclone://filters/effects)
 *
 * The AR effect shelf: Trending, Saved, By Creator. A category row narrows the
 * grid. Try opens the story camera with the effect; the card opens
 * /reels/effects/:effectId. Photo filters live at /filters.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import type { Effect } from '@/lib/mockAll';
import { useEffectStore } from '@/store/effectStore';
import { go, goBack } from '@/utils/navigation';

const TABS = ['Trending', 'Saved', 'By Creator'] as const;
const CATEGORIES: (Effect['category'] | 'All')[] = ['All', 'Beauty', 'Funny', 'World', 'Vintage', 'Light'];
type Tab = (typeof TABS)[number];

const TINTS = ['#F3D9C6', '#D9E7F2', '#E7DDF3', '#DDF3E4', '#F3E7C9', '#F2D9DE'];

export default function FiltersScreen() {
  const theme = useTheme();
  const { width, gutter } = useLayout();
  const effects = useEffectStore((state) => state.effects);
  const savedIds = useEffectStore((state) => state.savedIds);
  const hydrate = useEffectStore((state) => state.hydrate);
  const toggleSave = useEffectStore((state) => state.toggleSave);
  const [tab, setTab] = useState<Tab>('Trending');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All');
  const [query, setQuery] = useState('');

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const list = useMemo(() => {
    let rows = effects;
    if (tab === 'Saved') rows = rows.filter((effect) => savedIds.includes(effect.id));
    if (tab === 'By Creator') rows = rows.filter((effect) => effect.creator === 'alex_travels');
    if (category !== 'All') rows = rows.filter((effect) => effect.category === category);
    const needle = query.trim().toLowerCase();
    if (needle) rows = rows.filter((effect) => `${effect.name} ${effect.creator}`.toLowerCase().includes(needle));
    return rows;
  }, [category, effects, query, savedIds, tab]);

  const tile = Math.floor((width - gutter * 2 - 8) / 2);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/filters')} style={styles.icon} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Effects</Text>
        <Pressable onPress={() => go('/filters/saved')} style={styles.icon} accessibilityLabel="Saved effects">
          <Ionicons name="bookmark-outline" size={22} color={theme.text} />
        </Pressable>
      </View>

      <View style={[styles.search, { backgroundColor: '#EFEFEF', borderColor: '#DBDBDB' }]}>
        <Ionicons name="search" size={17} color="#737373" />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search effects"
          placeholderTextColor="#737373"
          style={[styles.input, { color: theme.text }]}
          accessibilityLabel="Search effects"
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {TABS.map((item) => (
          <Pressable
            key={item}
            onPress={() => setTab(item)}
            style={[styles.tab, { backgroundColor: tab === item ? '#000000' : '#EFEFEF' }]}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === item }}>
            <Text style={[styles.tabText, { color: tab === item ? '#FFFFFF' : '#000000' }]}>{item}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categories}>
        {CATEGORIES.map((item) => (
          <Pressable
            key={item}
            onPress={() => setCategory(item)}
            style={[styles.category, { borderColor: category === item ? theme.text : theme.border }]}
            accessibilityRole="button">
            <Text style={[styles.categoryText, { color: theme.text }]}>{item}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <ScrollView contentContainerStyle={{ padding: gutter, paddingBottom: 40 }}>
        {list.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="sparkles-outline" size={42} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>No effects here yet.</Text>
          </View>
        ) : (
          <View style={styles.grid}>
            {list.map((effect, index) => (
              <View key={effect.id} style={{ width: tile }}>
                <Pressable
                  onPress={() => go(`/reels/effects/${effect.id}`)}
                  style={[styles.card, { width: tile, height: tile * 1.15, backgroundColor: TINTS[index % TINTS.length] }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${effect.name} effect`}>
                  <Ionicons name="sparkles" size={34} color="#000000" />
                  <Text style={styles.categoryTag}>{effect.category}</Text>
                </Pressable>
                <View style={styles.cardFooter}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>{effect.name}</Text>
                    <Text style={[styles.creator, { color: theme.textMuted }]} numberOfLines={1}>@{effect.creator}</Text>
                  </View>
                  <Pressable onPress={() => toggleSave(effect.id)} hitSlop={8} accessibilityLabel={savedIds.includes(effect.id) ? 'Unsave effect' : 'Save effect'}>
                    <Ionicons name={savedIds.includes(effect.id) ? 'bookmark' : 'bookmark-outline'} size={18} color={theme.text} />
                  </Pressable>
                </View>
                <Pressable
                  onPress={() => go(`/create/story?effect=${effect.id}`)}
                  style={[styles.tryButton, { borderColor: theme.border }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Try ${effect.name}`}>
                  <Ionicons name="camera-outline" size={14} color={theme.text} />
                  <Text style={[styles.tryText, { color: theme.text }]}>Try</Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 12, marginTop: 10, paddingHorizontal: 12, minHeight: 42, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, fontSize: 14, paddingVertical: 8 },
  tabs: { gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  tab: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  tabText: { fontSize: 13, fontWeight: '600' },
  categories: { gap: 7, paddingHorizontal: 12, paddingBottom: 10 },
  category: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  categoryText: { fontSize: 12, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: { borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  categoryTag: { position: 'absolute', left: 8, bottom: 8, fontSize: 10, fontWeight: '700', color: 'rgba(0,0,0,0.6)' },
  cardFooter: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 },
  name: { fontSize: 13, fontWeight: '700' },
  creator: { fontSize: 11, marginTop: 1 },
  tryButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, minHeight: 32, marginTop: 6, marginBottom: 12 },
  tryText: { fontSize: 12, fontWeight: '700' },
  empty: { alignItems: 'center', gap: 10, paddingTop: 60 },
  emptyText: { fontSize: 14 },
});
