/**
 * Filters — /filters (instaclone://filters, https://instaclone.app/filters)
 *
 * Story and Post tabs change the preview shape: a story card is 9:16, a post
 * card is 4:5. Category chips narrow the shelf. Every card shows the filter on
 * the user's own media (or the sample photo), because a generic swatch hides
 * the real look. Tap a card for the full preview and the intensity slider.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { FilterPreview } from '@/components/filters/FilterPreview';
import {
  FILTER_CATEGORIES,
  FILTER_SAMPLE_MEDIA,
  FILTER_SURFACE,
} from '@/config/filters';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { scaleParams, type Filter, type FilterCategory, type FilterMode } from '@/lib/filters';
import { useFilterStore } from '@/store/filterStore';
import { go, goBack } from '@/utils/navigation';

const MODES: { id: FilterMode; label: string; aspect: 'story' | 'post' | 'square' }[] = [
  { id: 'story', label: 'Story', aspect: 'story' },
  { id: 'post', label: 'Post', aspect: 'post' },
];

export default function FiltersScreen() {
  const theme = useTheme();
  const { width, gutter } = useLayout();
  const params = useLocalSearchParams<{ uri?: string; mode?: string; filter?: string }>();
  const mediaUri = typeof params.uri === 'string' && params.uri ? params.uri : FILTER_SAMPLE_MEDIA;
  const [mode, setMode] = useState<FilterMode>(params.mode === 'post' ? 'post' : 'story');
  const [category, setCategory] = useState<FilterCategory | 'ALL'>('ALL');

  const allFilters = useFilterStore((state) => state.allFilters);
  const favorites = useFilterStore((state) => state.favorites);
  const isLoading = useFilterStore((state) => state.isLoading);
  const loadFilters = useFilterStore((state) => state.loadFilters);
  const toggleFavorite = useFilterStore((state) => state.toggleFavorite);

  useEffect(() => {
    void loadFilters();
  }, [loadFilters]);

  const filtered = useMemo(
    () =>
      allFilters.filter((filter) => {
        if (category === 'ALL') return true;
        if (category === 'CUSTOM') return filter.isCustom;
        return filter.category === category;
      }),
    [allFilters, category]
  );

  const columns = 2;
  const cardWidth = (width - gutter * 2 - 10) / columns;
  const aspect = MODES.find((item) => item.id === mode)?.aspect ?? 'story';
  const cardHeight = aspect === 'story' ? cardWidth * 1.6 : cardWidth * 1.15;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/create')} style={styles.icon} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Filters</Text>
        <Pressable
          onPress={() => go('/filters/my')}
          style={styles.icon}
          accessibilityLabel="My filters">
          <Ionicons name="person-circle-outline" size={24} color={theme.text} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: 36 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        <View style={styles.tabs}>
          {MODES.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => setMode(item.id)}
              style={[
                styles.tab,
                { backgroundColor: mode === item.id ? theme.text : theme.surface },
              ]}
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === item.id }}>
              <Text style={[styles.tabText, { color: mode === item.id ? theme.background : theme.text }]}>
                {item.label}
              </Text>
            </Pressable>
          ))}
          <View style={{ flex: 1 }} />
          <Pressable
            onPress={() => go('/filters/effects')}
            style={styles.linkTap}
            accessibilityRole="button"
            accessibilityLabel="Browse effects">
            <Text style={[styles.link, { color: theme.textMuted }]}>Effects</Text>
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.chips, { paddingHorizontal: gutter }]}>
          {FILTER_CATEGORIES.map((item) => {
            const active = category === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => setCategory(item.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.text : theme.surface,
                    borderColor: active ? theme.text : theme.border,
                  },
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}>
                <Text style={[styles.chipText, { color: active ? theme.background : theme.text }]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={[styles.grid, { paddingHorizontal: gutter }]}>
          <Pressable
            onPress={() => go(`/filters/create?uri=${encodeURIComponent(mediaUri)}`)}
            style={[
              styles.createCard,
              { width: cardWidth, height: cardHeight, borderColor: theme.border, backgroundColor: theme.surface },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Create a custom filter">
            <Ionicons name="add-circle-outline" size={34} color={theme.text} />
            <Text style={[styles.createText, { color: theme.text }]}>Create</Text>
            <Text style={[styles.createHint, { color: theme.textMuted }]}>Your own look</Text>
          </Pressable>

          {filtered.map((filter) => (
            <FilterCard
              key={filter.id}
              filter={filter}
              width={cardWidth}
              height={cardHeight}
              aspect={aspect === 'post' ? 'post' : 'story'}
              uri={mediaUri}
              onOpen={() =>
                go(
                  `/filters/${filter.id}?mode=${mode}&uri=${encodeURIComponent(mediaUri)}`
                )
              }
              onFavorite={() => void toggleFavorite(filter.id)}
            />
          ))}
        </View>

        {!filtered.length && !isLoading ? (
          <Text style={[styles.empty, { color: theme.textMuted }]}>No filters in this category.</Text>
        ) : null}

        <Pressable
          onPress={() => go('/filters/my')}
          style={[styles.myRow, { borderColor: theme.border }]}
          accessibilityRole="button"
          accessibilityLabel="My filters">
          <Ionicons name="sparkles-outline" size={18} color={theme.text} />
          <Text style={[styles.myText, { color: theme.text }]}>
            My filters ({favorites.length} favorite{favorites.length === 1 ? '' : 's'})
          </Text>
          <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function FilterCard({
  filter,
  width,
  height,
  aspect,
  uri,
  onOpen,
  onFavorite,
}: {
  filter: Filter;
  width: number;
  height: number;
  aspect: 'story' | 'post';
  uri: string;
  onOpen: () => void;
  onFavorite: () => void;
}) {
  const theme = useTheme();
  const tokens = FILTER_SURFACE[aspect === 'post' ? 'post' : 'story'];
  return (
    <View style={{ width }}>
      <Pressable
        onPress={onOpen}
        style={[styles.card, { width, height }]}
        accessibilityRole="button"
        accessibilityLabel={`${filter.name} filter`}>
        <FilterPreview
          media={{ uri, type: 'image' }}
          params={scaleParams(filter.params, 1)}
          aspect={aspect}
          width={width}
          height={height}
        />
        <View style={[styles.badge, { backgroundColor: tokens.trayBg }]}>
          <Text style={[styles.badgeText, { color: tokens.nameSelected }]}>
            {filter.isCustom ? 'CUSTOM' : filter.category.replace('_', ' ')}
          </Text>
        </View>
        {filter.usesCount > 0 ? (
          <View style={styles.uses}>
            <Ionicons name="flame" size={10} color="#FFFFFF" />
            <Text style={styles.usesText}>{filter.usesCount}</Text>
          </View>
        ) : null}
      </Pressable>
      <View style={styles.cardFooter}>
        <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
          {filter.name}
        </Text>
        <Pressable
          onPress={onFavorite}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={filter.isFavorite ? `Unfavorite ${filter.name}` : `Favorite ${filter.name}`}>
          <Ionicons
            name={filter.isFavorite ? 'star' : 'star-outline'}
            size={17}
            color={filter.isFavorite ? '#FFC107' : theme.textMuted}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  tabs: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 10 },
  tab: { minHeight: 32, borderRadius: 16, paddingHorizontal: 14, justifyContent: 'center' },
  tabText: { fontSize: 13, fontWeight: '700' },
  linkTap: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 6 },
  link: { fontSize: 13, fontWeight: '600' },
  chips: { gap: 7, paddingVertical: 10 },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { fontSize: 12, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  createCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  createText: { fontSize: 14, fontWeight: '700' },
  createHint: { fontSize: 11 },
  card: { borderRadius: 12, overflow: 'hidden', backgroundColor: '#111111' },
  badge: { position: 'absolute', left: 6, top: 6, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2 },
  badgeText: { fontSize: 8, fontWeight: '800', letterSpacing: 0.3 },
  uses: {
    position: 'absolute',
    right: 6,
    top: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 8,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  usesText: { color: '#FFFFFF', fontSize: 9, fontWeight: '700' },
  cardFooter: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5, marginBottom: 8 },
  name: { flex: 1, fontSize: 13, fontWeight: '700' },
  empty: { fontSize: 14, textAlign: 'center', paddingVertical: 40 },
  myRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 12,
    marginTop: 14,
    paddingHorizontal: 14,
    minHeight: 52,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  myText: { flex: 1, fontSize: 14, fontWeight: '600' },
});
