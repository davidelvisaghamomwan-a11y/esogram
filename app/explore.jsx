import { useCallback, useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { fetchExplore } from '@/lib/api';
import { PostGrid } from '@/components/PostGrid';

export default function ExploreScreen() {
  const router = useRouter();
  const { t } = useLanguage();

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
    <View style={styles.header}>
      <Pressable onPress={() => router.back()} hitSlop={10}>
        <Image
          source={require('@/assets/images/arrow-left.png')}
          style={styles.headerIcon}
        />
      </Pressable>
      <Pressable
        style={styles.searchBar}
        onPress={() => router.push('/search')}
        accessibilityRole="button"
        accessibilityLabel={t.explore.searchPlaceholder}>
        <Image
          source={require('@/assets/images/search-gray.png')}
          style={styles.searchIcon}
        />
        <Text style={styles.searchText} numberOfLines={1}>
          {t.explore.searchPlaceholder}
        </Text>
      </Pressable>
      <View style={styles.headerIcon} />
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#ffffff' }} edges={['top', 'bottom']}>
<View style={styles.screen}>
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
            <ActivityIndicator style={styles.loading} color="#1877F2" />
          ) : (
            <Text style={styles.empty}>{t.explore.empty}</Text>
          )
        }
      />
    </View>
</SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 10,
    paddingHorizontal: 14,
    gap: 10,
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
    gap: 6,
    borderRadius: 8,
    backgroundColor: '#f2f2f2',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  searchIcon: {
    width: 16,
    height: 16,
    resizeMode: 'contain',
  },
  searchText: {
    flex: 1,
    fontSize: 13,
    color: '#8e8e8e',
  },
  loading: {
    marginTop: 40,
  },
  empty: {
    marginTop: 40,
    textAlign: 'center',
    color: '#8e8e8e',
    fontSize: 14,
  },
});
