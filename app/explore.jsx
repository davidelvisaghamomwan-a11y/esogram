import { useCallback, useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { fetchExplore } from '@/lib/api';
import { PostGrid } from '@/components/PostGrid';

export default function ExploreScreen() {
  const router = useRouter();
  const { t } = useLanguage();
  const theme = useTheme();
  const { gutter } = useLayout();

  const [tiles, setTiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const next = await fetchExplore();
    setTiles(next);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const header = (
    <View style={[styles.header, { paddingHorizontal: gutter }]}>
      <Pressable
        onPress={() => router.back()}
        style={styles.iconButton}
        accessibilityRole="button"
        accessibilityLabel="Back">
        <Image
          source={require('@/assets/images/arrow-left.png')}
          style={[styles.headerIcon, { tintColor: theme.text }]}
        />
      </Pressable>
      <Pressable
        style={[styles.searchBar, { backgroundColor: theme.surface, borderColor: theme.border }]}
        onPress={() => router.push('/search')}
        accessibilityRole="button"
        accessibilityLabel={t.explore.searchPlaceholder}>
        <Image
          source={require('@/assets/images/search-gray.png')}
          style={[styles.searchIcon, { tintColor: theme.textMuted }]}
        />
        <Text style={[styles.searchText, { color: theme.textMuted }]} numberOfLines={1}>
          {t.explore.searchPlaceholder}
        </Text>
      </Pressable>
      <View style={styles.iconButton} />
    </View>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <PostGrid
        tiles={tiles}
        header={header}
        refreshing={refreshing}
        onRefresh={handleRefresh}
        onPressTile={(tile) =>
          router.push(`/comments?postId=${encodeURIComponent(tile.id)}`)
        }
        empty={
          loading ? (
            <ActivityIndicator style={styles.loading} color={theme.textMuted} />
          ) : (
            <Text style={[styles.empty, { color: theme.textMuted }]}>{t.explore.empty}</Text>
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 8,
    gap: 8,
  },
  iconButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIcon: {
    width: 22,
    height: 22,
    resizeMode: 'contain',
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  searchIcon: {
    width: 16,
    height: 16,
    resizeMode: 'contain',
  },
  searchText: {
    flex: 1,
    fontSize: 13,
  },
  loading: {
    marginTop: 40,
  },
  empty: {
    marginTop: 40,
    textAlign: 'center',
    fontSize: 14,
    paddingHorizontal: 24,
  },
});
