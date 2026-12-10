/**
 * Full-screen location map — /explore/location/:locationId/map
 *
 *   instaclone://explore/location/lagos/map
 *   https://instaclone.app/explore/location/lagos/map
 *
 * The map fills the screen. A bottom sheet keeps the name, address and the two
 * useful actions: Get directions and View posts. Nearby places are pins; a tap
 * opens that place's map.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';
import { Animated, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeLocationMap } from '@/components/location/NativeMap';
import {
  locationById,
  postCountLabel,
  locationPostCount,
  resolveLocationId,
} from '@/lib/exploreData';
import { useLocationStore } from '@/store/locationStore';
import { useExploreStore } from '@/store/exploreStore';
import { go, goBack } from '@/utils/navigation';

export default function LocationMapScreen() {
  // /explore/location/:locationId/map and /explore/place/:placeId/map.
  const params = useLocalSearchParams<{ locationId?: string; placeId?: string }>();
  const rawId = resolveLocationId(
    typeof params.locationId === 'string'
      ? params.locationId
      : typeof params.placeId === 'string'
        ? params.placeId
        : 'lagos'
  );
  const fallback = locationById(rawId);
  const stored = useLocationStore((state) => state.locations[rawId.toLowerCase()]);
  const hydrate = useLocationStore((state) => state.hydrate);
  const pool = useExploreStore((state) => state.pool);
  const sheet = useRef(new Animated.Value(1)).current;

  const location = {
    id: rawId,
    name: stored?.name ?? fallback.name,
    address: stored?.address ?? fallback.address,
    city: stored?.city ?? fallback.city,
    country: stored?.country ?? '',
    lat: stored?.lat ?? 0,
    lng: stored?.lng ?? 0,
    postsCount: stored?.postsCount ?? fallback.basePosts,
    nearby: stored?.nearby ?? fallback.nearby,
  };

  const nearby = useMemo(
    () =>
      (location.nearby ?? [])
        .map((id) => {
          const row = useLocationStore.getState().byId(id);
          const demo = locationById(id);
          if (row) return row;
          return {
            id: demo.id,
            name: demo.name,
            address: demo.address,
            city: demo.city,
            country: '',
            lat: 0,
            lng: 0,
            postsCount: demo.basePosts,
          };
        })
        .filter((item) => item.id !== location.id)
        .slice(0, 5),
    [location.id, location.nearby]
  );

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    Animated.spring(sheet, { toValue: 1, friction: 8, tension: 90, useNativeDriver: true }).start();
  }, [sheet]);

  const openDirections = () =>
    Linking.openURL(`https://maps.google.com/?q=${encodeURIComponent(location.name)}`).catch(() => {});

  return (
    <View style={styles.screen}>
      <NativeLocationMap
        location={location}
        nearby={nearby}
        onPressPin={(item) => go(`/explore/location/${item.id}/map`)}
      />

      <SafeAreaView style={styles.overlay} edges={['top']} pointerEvents="box-none">
        <View style={styles.topBar} pointerEvents="box-none">
          <Pressable
            onPress={() => goBack(`/explore/location/${location.id}`)}
            style={styles.circle}
            accessibilityRole="button"
            accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={24} color="#000000" />
          </Pressable>
          <View style={styles.titlePill}>
            <Text style={styles.title} numberOfLines={1}>
              {location.name}
            </Text>
          </View>
          <Pressable
            onPress={openDirections}
            style={styles.circle}
            accessibilityRole="button"
            accessibilityLabel="Directions">
            <Ionicons name="navigate" size={20} color="#000000" />
          </Pressable>
        </View>

        <Animated.View
          style={[
            styles.sheet,
            {
              transform: [
                {
                  translateY: sheet.interpolate({ inputRange: [0, 1], outputRange: [260, 0] }),
                },
              ],
            },
          ]}>
          <View style={styles.grabber} />
          <Text style={styles.name}>{location.name}</Text>
          <Text style={styles.address}>{location.address}</Text>
          <Text style={styles.count}>
            {postCountLabel(locationPostCount(pool, location.id))} · {location.city}
            {location.country ? `, ${location.country}` : ''}
          </Text>
          {location.lat || location.lng ? (
            <Text style={styles.coords}>
              {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
            </Text>
          ) : null}

          <View style={styles.actions}>
            <Pressable
              onPress={openDirections}
              style={styles.primary}
              accessibilityRole="button"
              accessibilityLabel="Get directions">
              <Ionicons name="navigate" size={16} color="#FFFFFF" />
              <Text style={styles.primaryText}>Get directions</Text>
            </Pressable>
            <Pressable
              onPress={() => go(`/explore/location/${location.id}`)}
              style={styles.secondary}
              accessibilityRole="button"
              accessibilityLabel="View posts from this location">
              <Ionicons name="grid-outline" size={16} color="#000000" />
              <Text style={styles.secondaryText}>View posts</Text>
            </Pressable>
          </View>

          {nearby.length ? (
            <View style={styles.nearbyRow}>
              <Text style={styles.nearbyLabel}>Nearby</Text>
              {nearby.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => go(`/explore/location/${item.id}/map`)}
                  style={styles.nearbyChip}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${item.name}`}>
                  <Ionicons name="location" size={12} color="#FFFFFF" />
                  <Text style={styles.nearbyText}>{item.name}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </Animated.View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#EFEFEF' },
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  circle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.14,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  titlePill: {
    flex: 1,
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    shadowColor: '#000000',
    shadowOpacity: 0.14,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  title: { fontSize: 15, fontWeight: '700', color: '#000000' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 22,
    gap: 3,
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -2 },
    elevation: 8,
  },
  grabber: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: '#DBDBDB', marginBottom: 8 },
  name: { fontSize: 18, fontWeight: '700', color: '#000000' },
  address: { fontSize: 14, color: '#737373' },
  count: { fontSize: 14, color: '#737373', marginTop: 2 },
  coords: { fontSize: 12, color: '#737373', marginTop: 2 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  primary: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: '#0095F6',
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  secondary: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DBDBDB',
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: '#000000', fontSize: 14, fontWeight: '700' },
  nearbyRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, flexWrap: 'wrap' },
  nearbyLabel: { fontSize: 12, fontWeight: '700', color: '#737373' },
  nearbyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#000000',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  nearbyText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
});
