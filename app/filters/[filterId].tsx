/**
 * One filter — /filters/:filterId (esogram://filters/:filterId)
 *
 * A full preview on the user's media (or the sample photo), the intensity
 * slider, Favorite, Share and the two ways to use it: Story (9:16) or Post
 * (4:5). The first paint comes from the store, so a deep link opens at once.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { FilterPreview } from '@/components/filters/FilterPreview';
import { IntensitySlider } from '@/components/filters/IntensitySlider';
import { FILTER_SAMPLE_MEDIA, FILTER_SURFACE, filterCategoryLabel } from '@/config/filters';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { fetchFilter, hasFilterEffect, scaleParams, type Filter } from '@/lib/filters';
import { useFilterStore } from '@/store/filterStore';
import { openCreateStoryFlow } from '@/src/navigation/createFlow';
import { go, goBack } from '@/utils/navigation';

export default function FilterDetailScreen() {
  const theme = useTheme();
  const { width, gutter } = useLayout();
  const params = useLocalSearchParams<{ filterId?: string; mode?: string; uri?: string }>();
  const filterId = typeof params.filterId === 'string' ? params.filterId : '';
  const mode = params.mode === 'post' ? 'post' : 'story';
  const mediaUri = typeof params.uri === 'string' && params.uri ? params.uri : FILTER_SAMPLE_MEDIA;

  const storeFilter = useFilterStore((state) => state.getFilterById(filterId));
  const favorites = useFilterStore((state) => state.favorites);
  const storeIntensity = useFilterStore((state) => state.intensity);
  const applyFilter = useFilterStore((state) => state.applyFilter);
  const setIntensity = useFilterStore((state) => state.setIntensity);
  const toggleFavorite = useFilterStore((state) => state.toggleFavorite);
  const recordUse = useFilterStore((state) => state.recordUse);

  const [remote, setRemote] = useState<Filter | null>(null);
  const [loading, setLoading] = useState(false);
  const filter = storeFilter ?? remote;
  const [surface, setSurface] = useState<'story' | 'post'>(mode);

  // A deep link with an unknown id is fetched once from the Worker.
  useEffect(() => {
    if (!filterId || storeFilter) return;
    setLoading(true);
    void fetchFilter(filterId)
      .then((row) => setRemote(row))
      .finally(() => setLoading(false));
  }, [filterId, storeFilter]);

  const intensity = storeIntensity;
  const favorite = favorites.includes(filterId) || Boolean(filter?.isFavorite);
  const tokens = FILTER_SURFACE[surface];

  const previewWidth = width - gutter * 2;
  const previewHeight = surface === 'story' ? (previewWidth * 16) / 9 : (previewWidth * 5) / 4;

  const liveParams = useMemo(
    () => scaleParams(filter?.params ?? { brightness: 1, contrast: 1, saturation: 1, warmth: 0, vignette: 0, grain: 0, fade: 0, sepia: 0, grayscale: 0, tintColor: '#FFFFFF', tintIntensity: 0 }, intensity),
    [filter, intensity]
  );

  if (!filter) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <View style={styles.header}>
          <Pressable onPress={() => goBack('/filters')} style={styles.icon} accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color={theme.text} />
          </Pressable>
          <Text style={[styles.title, { color: theme.text }]}>Filter</Text>
          <View style={styles.icon} />
        </View>
        <View style={styles.center}>
          {loading ? (
            <ActivityIndicator color={theme.accent} />
          ) : (
            <Text style={{ color: theme.textMuted }}>This filter is not here.</Text>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const use = (target: 'story' | 'post') => {
    applyFilter(filter.id, intensity);
    recordUse(filter.id);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const query = `?filter=${encodeURIComponent(filter.id)}&intensity=${intensity.toFixed(2)}&uri=${encodeURIComponent(mediaUri)}`;
    if (target === 'story') {
      const video = /\.(mp4|mov|m4v|webm)(\?|$)/i.test(mediaUri);
      openCreateStoryFlow([
        {
          id: `filter-story-${Date.now()}`,
          uri: mediaUri,
          type: video ? 'video' : 'photo',
          width: 1080,
          height: 1920,
          duration: video ? 15 : 0,
          creationTime: Date.now(),
        },
      ]);
    } else {
      go(`/create/edit${query}`);
    }
  };

  const share = () => {
    Haptics.selectionAsync().catch(() => {});
    void Share.share({
      message: `Try the ${filter.name} filter on Esogram: esogram://filters/${filter.id}`,
    });
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/filters')} style={styles.icon} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {filter.name}
        </Text>
        <Pressable
          onPress={() => void toggleFavorite(filter.id)}
          style={styles.icon}
          accessibilityLabel={favorite ? 'Remove from favorites' : 'Add to favorites'}>
          <Ionicons name={favorite ? 'star' : 'star-outline'} size={23} color={favorite ? '#FFC107' : theme.text} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 30 }} showsVerticalScrollIndicator={false}>
        <View style={[styles.modeRow, { paddingHorizontal: gutter }]}>
          {(['story', 'post'] as const).map((item) => (
            <Pressable
              key={item}
              onPress={() => setSurface(item)}
              style={[styles.mode, { borderColor: surface === item ? theme.text : theme.border }]}
              accessibilityRole="tab"
              accessibilityState={{ selected: surface === item }}>
              <Text style={[styles.modeText, { color: surface === item ? theme.text : theme.textMuted }]}>
                {item === 'story' ? 'Story 9:16' : 'Post 4:5'}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={{ paddingHorizontal: gutter, marginTop: 8 }}>
          <FilterPreview
            media={{ uri: mediaUri, type: 'image' }}
            params={liveParams}
            aspect={surface}
            width={previewWidth}
            height={previewHeight}
            radius={14}
            background={tokens.background}
          />
        </View>

        {hasFilterEffect(filter.params) ? (
          <View style={{ marginTop: 14 }}>
            <IntensitySlider
              value={intensity}
              onChange={setIntensity}
              surface={surface === 'story' ? 'story' : 'post'}
            />
          </View>
        ) : null}

        <View style={[styles.meta, { paddingHorizontal: gutter }]}>
          <Text style={[styles.metaTitle, { color: theme.text }]}>{filter.name}</Text>
          <Text style={[styles.metaSub, { color: theme.textMuted }]}>
            {filter.isCustom ? 'Custom filter' : filterCategoryLabel(filter.category)}
            {filter.usesCount > 0 ? ` · ${filter.usesCount.toLocaleString('en-US')} uses` : ''}
            {filter.creatorUsername ? ` · @${filter.creatorUsername}` : ''}
          </Text>
        </View>

        <View style={[styles.actions, { paddingHorizontal: gutter }]}>
          <Pressable
            onPress={() => use('story')}
            style={[styles.primary, { backgroundColor: theme.accent }]}
            accessibilityRole="button"
            accessibilityLabel="Use in a story">
            <Ionicons name="add-circle-outline" size={18} color={theme.onAccent} />
            <Text style={[styles.primaryText, { color: theme.onAccent }]}>Use in story</Text>
          </Pressable>
          <Pressable
            onPress={() => use('post')}
            style={[styles.secondary, { borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel="Use in a post">
            <Ionicons name="images-outline" size={17} color={theme.text} />
            <Text style={[styles.secondaryText, { color: theme.text }]}>Use in post</Text>
          </Pressable>
          <Pressable
            onPress={share}
            style={[styles.secondary, { borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel="Share this filter">
            <Ionicons name="share-outline" size={17} color={theme.text} />
            <Text style={[styles.secondaryText, { color: theme.text }]}>Share</Text>
          </Pressable>
        </View>

        <Text style={[styles.hint, { color: theme.textMuted }]}>
          Intensity keeps the original at 0 and the full look at 100. Long-press a filter in the
          tray to keep it in Favorites.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  modeRow: { flexDirection: 'row', gap: 8, paddingTop: 12 },
  mode: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  modeText: { fontSize: 12, fontWeight: '700' },
  meta: { marginTop: 18, gap: 3 },
  metaTitle: { fontSize: 18, fontWeight: '800' },
  metaSub: { fontSize: 12, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 46,
    borderRadius: 10,
    paddingHorizontal: 18,
    flexGrow: 1,
  },
  primaryText: { fontSize: 14, fontWeight: '700' },
  secondary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 46,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  secondaryText: { fontSize: 13, fontWeight: '700' },
  hint: { fontSize: 12, lineHeight: 17, paddingHorizontal: 16, marginTop: 18 },
});
