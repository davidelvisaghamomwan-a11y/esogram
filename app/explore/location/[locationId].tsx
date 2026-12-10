/**
 * Location page (/explore/location/:locationId, instaclone://explore/location/lagos).
 *
 * A place is a map card, one Save button and the photos taken there. The card
 * opens Google Maps; so does "Get directions", so the page is useful outside the
 * app as well as inside it.
 */
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as Linking from 'expo-linking';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { TileGrid } from '@/components/explore/TileGrid';
import {
  ExploreHeader,
  ExploreToast,
  MapPreview,
  PrimaryButton,
  ShareLinkButton,
  SmallChips,
} from '@/components/explore/ui';
import { useExplorePalette } from '@/lib/exploreTheme';
import {
  locationById,
  locationPostCount,
  postCountLabel,
  tilesForLocation,
  type ExploreTile,
} from '@/lib/exploreData';
import { generateLocationLink } from '@/utils/deepLink';
import { go } from '@/utils/navigation';
import { useExploreStore } from '@/store/exploreStore';

type Tab = 'top' | 'recent';

export default function LocationScreen() {
  const { locationId: raw } = useLocalSearchParams<{ locationId?: string }>();
  const location = locationById(typeof raw === 'string' ? raw : '');
  const palette = useExplorePalette();
  const hydrate = useExploreStore((state) => state.hydrate);
  const pool = useExploreStore((state) => state.pool);
  const savedLocations = useExploreStore((state) => state.savedLocationIds);
  const saveLocation = useExploreStore((state) => state.saveLocation);
  const [tab, setTab] = useState<Tab>('top');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const tiles = useMemo(
    () => tilesForLocation(pool.filter((tile) => tile.kind !== 'sponsored'), location.id),
    [pool, location.id]
  );
  const visible = useMemo(
    () =>
      [...tiles].sort((a, b) =>
        tab === 'top' ? b.likes - a.likes : a.createdAt < b.createdAt ? 1 : -1
      ),
    [tiles, tab]
  );

  const openMaps = () =>
    Linking.openURL(`https://maps.google.com/?q=${encodeURIComponent(location.mapsQuery)}`).catch(() =>
      setNotice('Maps could not open.')
    );

  const saved = savedLocations.includes(location.id);

  const header = (
    <View>
      <MapPreview label={location.name} onPress={openMaps} />
      <View style={styles.info}>
        <Text style={[styles.name, { color: palette.text }]}>{location.name}</Text>
        <Text style={[styles.address, { color: palette.secondary }]}>{location.address}</Text>
        <Text style={[styles.count, { color: palette.secondary }]}>
          {postCountLabel(locationPostCount(pool, location.id))}
        </Text>
        <View style={styles.actions}>
          <PrimaryButton
            label={saved ? 'Saved location' : 'Save location'}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              saveLocation(location.id);
              setNotice(saved ? 'Removed from saved places' : 'Place saved');
            }}
            tone={saved ? 'light' : 'dark'}
          />
          <PrimaryButton label="Get directions" onPress={openMaps} tone="light" />
        </View>
      </View>

      <View style={[styles.nearby, { borderTopColor: palette.border }]}>
        <Text style={[styles.nearbyTitle, { color: palette.text }]}>Nearby locations</Text>
        <SmallChips
          items={location.nearby.map((id) => ({ id, label: locationById(id).name }))}
          onSelect={(item) => go(`/explore/location/${item.id}`)}
        />
      </View>

      <View style={[styles.tabs, { borderBottomColor: palette.border }]}>
        {(['top', 'recent'] as Tab[]).map((item) => {
          const selected = tab === item;
          return (
            <Pressable
              key={item}
              onPress={() => setTab(item)}
              style={styles.tab}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={item === 'top' ? 'Top posts' : 'Recent posts'}>
              <Text
                style={[
                  styles.tabText,
                  { color: selected ? palette.text : palette.secondary },
                  selected ? styles.tabActive : null,
                ]}>
                {item === 'top' ? 'Top' : 'Recent'}
              </Text>
              <View style={[styles.tabLine, { backgroundColor: selected ? palette.text : 'transparent' }]} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
      <ExploreHeader
        title={location.name}
        subtitle={location.city}
        right={
          <ShareLinkButton
            onPress={async () => {
              await Clipboard.setStringAsync(generateLocationLink(location.id));
              setNotice('Link copied');
            }}
          />
        }
      />
      <TileGrid
        tiles={visible}
        header={header}
        onPressTile={(tile: ExploreTile) => {
          if (tile.reelId) go(`/reel/${tile.reelId}?source=explore`);
          else if (tile.postId) go(`/post/${tile.postId}?from=explore`);
        }}
        empty={
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: palette.text }]}>
              No posts from {location.name} yet
            </Text>
            <Text style={[styles.emptyText, { color: palette.secondary }]}>
              Be the first to post from here, or explore another place.
            </Text>
            <PrimaryButton label="Explore places" onPress={() => go('/explore/trending')} />
          </View>
        }
      />
      {notice ? <ExploreToast text={notice} onDismiss={() => setNotice('')} /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  info: { paddingHorizontal: 12, paddingTop: 14 },
  name: { fontSize: 20, fontWeight: '700' },
  address: { fontSize: 14, marginTop: 3 },
  count: { fontSize: 14, marginTop: 4 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  nearby: { marginTop: 18, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  nearbyTitle: { fontSize: 14, fontWeight: '700', paddingHorizontal: 12, paddingBottom: 8 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, marginTop: 8 },
  tab: { flex: 1, alignItems: 'center', paddingTop: 10 },
  tabText: { fontSize: 14, fontWeight: '600', paddingBottom: 8 },
  tabActive: { fontWeight: '700' },
  tabLine: { height: 1.5, width: '100%' },
  empty: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 48, gap: 10 },
  emptyTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 19, marginBottom: 4 },
});
