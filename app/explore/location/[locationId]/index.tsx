/**
 * Location page — /explore/location/:locationId
 *
 *   instaclone://explore/location/lagos
 *   https://instaclone.app/explore/location/lagos
 *
 * Top: a 200 px map card. A tap opens the full map
 * (/explore/location/lagos/map), not Google Maps. The info block confirms the
 * name, address, city and post count, then Save / Share / Directions.
 * Below: Top and Recent tabs, a 3-column grid, nearby places, and a Follow
 * Location button. Followed places appear in Explore.
 */
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as Linking from 'expo-linking';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { TileGrid } from '@/components/explore/TileGrid';
import {
  ExploreHeader,
  ExploreToast,
  PrimaryButton,
  ShareLinkButton,
  SmallChips,
} from '@/components/explore/ui';
import { LocationMapPreview } from '@/components/location/LocationMap';
import { useExplorePalette } from '@/lib/exploreTheme';
import {
  locationById,
  locationPostCount,
  postCountLabel,
  resolveLocationId,
  tilesForLocation,
  type ExploreTile,
} from '@/lib/exploreData';
import { placeImage } from '@/lib/searchData';
import { generateLocationLink } from '@/utils/deepLink';
import { go } from '@/utils/navigation';
import { useExploreStore } from '@/store/exploreStore';
import { useLocationStore } from '@/store/locationStore';

type Tab = 'top' | 'recent';

export default function LocationScreen() {
  // Two paths, one screen: /explore/location/:locationId and the brief's
  // /explore/place/:placeId. Either param is enough to resolve the place.
  const { locationId: raw, placeId: rawPlace } = useLocalSearchParams<{
    locationId?: string;
    placeId?: string;
  }>();
  const rawId = resolveLocationId(
    typeof raw === 'string' ? raw : typeof rawPlace === 'string' ? rawPlace : 'lagos'
  );
  const fallback = locationById(rawId);
  const palette = useExplorePalette();
  const hydrate = useExploreStore((state) => state.hydrate);
  const pool = useExploreStore((state) => state.pool);
  const hydrateLocations = useLocationStore((state) => state.hydrate);
  const stored = useLocationStore((state) => state.locations[rawId.toLowerCase()]);
  const savedIds = useLocationStore((state) => state.savedIds);
  const followedIds = useLocationStore((state) => state.followedIds);
  const toggleSaved = useLocationStore((state) => state.toggleSaved);
  const toggleFollow = useLocationStore((state) => state.toggleFollow);
  const setSelectedLocation = useLocationStore((state) => state.setSelectedLocation);
  const loadLocation = useLocationStore((state) => state.loadLocation);
  const [tab, setTab] = useState<Tab>('top');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    hydrate();
    void hydrateLocations();
    void loadLocation(rawId);
  }, [hydrate, hydrateLocations, loadLocation, rawId]);

  const location = useMemo(
    () => ({
      id: stored?.id ?? rawId,
      name: stored?.name ?? fallback.name,
      address: stored?.address ?? fallback.address,
      city: stored?.city ?? fallback.city,
      country: stored?.country ?? '',
      lat: stored?.lat ?? 0,
      lng: stored?.lng ?? 0,
      postsCount: stored?.postsCount ?? fallback.basePosts,
      nearby: stored?.nearby ?? fallback.nearby,
    }),
    [fallback, rawId, stored]
  );

  const tiles = useMemo(
    () => tilesForLocation(pool.filter((tile) => tile.kind !== 'sponsored'), location.id),
    [location.id, pool]
  );
  const visible = useMemo(
    () =>
      [...tiles].sort((a, b) =>
        tab === 'top' ? b.likes - a.likes : a.createdAt < b.createdAt ? 1 : -1
      ),
    [tab, tiles]
  );

  const openDirections = () =>
    Linking.openURL(
      location.lat || location.lng
        ? `https://maps.google.com/?q=${location.lat},${location.lng}`
        : `https://maps.google.com/?q=${encodeURIComponent(fallback.mapsQuery)}`
    ).catch(() => setNotice('Maps could not open.'));

  const saved = savedIds.includes(location.id);
  const followed = followedIds.includes(location.id);

  const share = async () => {
    await Clipboard.setStringAsync(generateLocationLink(location.id));
    setNotice('Link copied');
  };

  const header = (
    <View>
      <LocationMapPreview
        location={{
          id: location.id,
          name: location.name,
          address: location.address,
          city: location.city,
          country: location.country,
          lat: location.lat,
          lng: location.lng,
          postsCount: location.postsCount,
          nearby: location.nearby,
        }}
        onPress={() => go(`/explore/location/${location.id}/map`)}
      />

      <View style={styles.info}>
        <View style={styles.nameRow}>
          <Image
            source={{ uri: placeImage(pool, location.id) }}
            style={[styles.placeThumb, { backgroundColor: palette.skeleton }]}
          />
          <View style={styles.nameBody}>
            <Text style={[styles.name, { color: palette.text }]}>{location.name}</Text>
            <Text style={[styles.place, { color: palette.secondary }]}>
              {location.city}
              {location.country ? `, ${location.country}` : ''}
            </Text>
          </View>
        </View>
        <Text style={[styles.address, { color: palette.secondary }]}>{location.address}</Text>
        <Text style={[styles.count, { color: palette.secondary }]}>
          {postCountLabel(locationPostCount(pool, location.id))}
        </Text>

        <View style={styles.actions}>
          <Pressable
            onPress={openDirections}
            style={styles.directions}
            accessibilityRole="button"
            accessibilityLabel="Get directions">
            <Ionicons name="navigate" size={16} color="#FFFFFF" />
            <Text style={styles.directionsText}>Get directions</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              toggleFollow(location.id);
              setNotice(followed ? 'Location unfollowed' : 'Following location');
            }}
            style={[styles.follow, { borderColor: palette.border, backgroundColor: followed ? palette.chipActiveBg : 'transparent' }]}
            accessibilityRole="button"
            accessibilityLabel={followed ? 'Unfollow location' : 'Follow location'}>
            <Text style={[styles.followText, { color: followed ? palette.chipActiveText : palette.text }]}>
              {followed ? 'Following' : 'Follow Location'}
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={[styles.nearby, { borderTopColor: palette.border }]}>
        <Text style={[styles.nearbyTitle, { color: palette.text }]}>Nearby locations</Text>
        <SmallChips
          items={(location.nearby ?? []).map((id) => ({ id, label: locationById(id).name }))}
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
          <View style={styles.headerRight}>
            <Pressable
              onPress={() => go(`/explore/location/${location.id}/map`)}
              style={styles.headerButton}
              accessibilityRole="button"
              accessibilityLabel={`Open ${location.name} map`}>
              <Ionicons name="map-outline" size={22} color={palette.text} />
            </Pressable>
            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                toggleSaved(location.id);
                setNotice(saved ? 'Removed from saved places' : 'Place saved');
              }}
              style={styles.headerButton}
              accessibilityRole="button"
              accessibilityLabel={saved ? 'Remove saved place' : 'Save location'}>
              <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={22} color={palette.text} />
            </Pressable>
            <ShareLinkButton onPress={() => void share()} />
          </View>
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
            <Ionicons name="location-outline" size={40} color={palette.secondary} />
            <Text style={[styles.emptyTitle, { color: palette.text }]}>
              No posts from this location yet
            </Text>
            <Text style={[styles.emptyText, { color: palette.secondary }]}>
              Be the first to post from {location.name}.
            </Text>
            <PrimaryButton
              label="Be the first to post"
              onPress={() => {
                setSelectedLocation({
                  id: location.id,
                  name: location.name,
                  address: location.address,
                  city: location.city,
                  country: location.country,
                  lat: location.lat,
                  lng: location.lng,
                  postsCount: location.postsCount,
                });
                go(`/create/post?location=${encodeURIComponent(location.id)}`);
              }}
            />
          </View>
        }
      />
      {notice ? <ExploreToast text={notice} onDismiss={() => setNotice('')} /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center' },
  headerButton: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  info: { paddingHorizontal: 16, paddingTop: 16 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nameBody: { flex: 1, minWidth: 0 },
  placeThumb: { width: 44, height: 44, borderRadius: 8 },
  name: { fontSize: 18, fontWeight: '700' },
  address: { fontSize: 14, marginTop: 8 },
  place: { fontSize: 13, marginTop: 2 },
  count: { fontSize: 14, marginTop: 6 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 14, alignItems: 'center' },
  directions: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: '#0095F6',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  directionsText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  follow: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followText: { fontSize: 14, fontWeight: '700' },
  nearby: { marginTop: 18, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  nearbyTitle: { fontSize: 14, fontWeight: '700', paddingHorizontal: 12, paddingBottom: 8 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, marginTop: 8 },
  tab: { flex: 1, alignItems: 'center', paddingTop: 10 },
  tabText: { fontSize: 14, fontWeight: '600', paddingBottom: 8 },
  tabActive: { fontWeight: '700' },
  tabLine: { height: 1.5, width: '100%' },
  empty: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 42, gap: 10 },
  emptyTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 19, marginBottom: 4 },
});
