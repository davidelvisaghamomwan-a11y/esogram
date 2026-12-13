/**
 * Nearby locations — /explore/location/nearby
 *
 *   esogram://explore/location/nearby
 *
 * Uses the last fix from expo-location to order the places by real distance.
 * Without permission it lists the demo cities, so the page still works.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ExploreHeader } from '@/components/explore/ui';
import { useExplorePalette } from '@/lib/exploreTheme';
import { distanceLabel, distanceMeters, locationDisplayCount, type Location as Place } from '@/lib/mockLocations';
import { useLocationStore } from '@/store/locationStore';
import { go } from '@/utils/navigation';
import { isApiConfigured } from '@/lib/config';

export default function NearbyLocationsScreen() {
  const palette = useExplorePalette();
  const locations = useLocationStore((state) => state.locations);
  const hydrate = useLocationStore((state) => state.hydrate);
  const loadNearby = useLocationStore((state) => state.loadNearby);
  const nearbyIds = useLocationStore((state) => state.nearbyLocations);
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    void hydrate();
    void (async () => {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!permission.granted) {
          setDenied(true);
          return;
        }
        const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        const point = { lat: fix.coords.latitude, lng: fix.coords.longitude };
        setPosition(point);
        await loadNearby(point.lat, point.lng);
      } catch {
        setDenied(true);
      }
    })();
  }, [hydrate, loadNearby]);

  const rows = useMemo(() => {
    const all = Object.values(locations);
    if (isApiConfigured) return position ? nearbyIds.map((id) => locations[id]).filter(Boolean) as Place[] : [];
    if (!position) {
      const ids = nearbyIds.length ? nearbyIds : Object.keys(locations);
      return ids.map((id) => locations[id]).filter(Boolean).slice(0, 8) as Place[];
    }
    return [...all]
      .sort((a, b) => distanceMeters(position, a) - distanceMeters(position, b))
      .slice(0, 8);
  }, [locations, nearbyIds, position]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.background }]} edges={['top']}>
      <ExploreHeader title="Nearby" subtitle={position ? 'Sorted by distance' : 'Location access needed'} />

      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          denied ? (
            <Pressable
              onPress={() => Linking.openSettings().catch(() => {})}
              style={[styles.permission, { borderColor: palette.border }]}
              accessibilityRole="button"
              accessibilityLabel="Open Settings to allow location">
              <Ionicons name="location-outline" size={22} color={palette.text} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.permissionTitle, { color: palette.text }]}>Allow location access</Text>
                <Text style={[styles.permissionText, { color: palette.secondary }]}>
                  Tap to open Settings and find nearby places.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={palette.secondary} />
            </Pressable>
          ) : null
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => go(`/explore/location/${item.id}`)}
            style={[styles.row, { borderBottomColor: palette.border }]}
            accessibilityRole="button"
            accessibilityLabel={`Open ${item.name}`}>
            <View style={[styles.thumb, { backgroundColor: palette.border }]}>
              <Ionicons name="location" size={20} color="#FF3040" />
            </View>
            <View style={styles.body}>
              <Text style={[styles.name, { color: palette.text }]} numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={[styles.meta, { color: palette.secondary }]} numberOfLines={1}>
                {position
                  ? `${distanceLabel(distanceMeters(position, item))} · ${locationDisplayCount(item.postsCount)}`
                  : `${item.city}, ${item.country} · ${locationDisplayCount(item.postsCount)}`}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={palette.secondary} />
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { paddingBottom: 30 },
  permission: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    margin: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  permissionTitle: { fontSize: 14, fontWeight: '700' },
  permissionText: { fontSize: 12, marginTop: 2, lineHeight: 17 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 62,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  thumb: { width: 46, height: 46, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1 },
  name: { fontSize: 14, fontWeight: '700' },
  meta: { fontSize: 12, marginTop: 3 },
});
