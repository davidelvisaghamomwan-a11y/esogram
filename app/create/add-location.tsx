/**
 * Add location — /create/add-location (esogram://create/add-location)
 *
 * Order on the page:
 *   1. Search bar, auto-focus, live search (300 ms debounce).
 *   2. Use current location (expo-location + reverse geocode).
 *   3. Selected place, with an X to remove it from the post.
 *   4. Nearby places, with distance and post count.
 *   5. Recent places (last five).
 *   6. Add custom place, or open Settings when permission is denied.
 *
 * A pick writes to createStore (the draft post) and to locationStore (recents,
 * known places). The post header then links to /explore/location/:id.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import {
  distanceLabel,
  distanceMeters,
  formatPlaceName,
  locationDisplayCount,
  type Location as Place,
} from '@/lib/mockLocations';
import { useCreateStore, type CreateLocation } from '@/store/createStore';
import { useLocationStore } from '@/store/locationStore';
import { CreateHeader } from '@/components/create/ui';
import { Empty, Notice, Sheet, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';
import { isApiConfigured } from '@/lib/config';

function toDraft(place: Place): CreateLocation {
  return {
    id: place.id,
    name: place.name,
    subtitle: [place.city, place.country].filter(Boolean).join(', '),
    address: place.address,
    city: place.city,
    country: place.country,
    lat: place.lat,
    lng: place.lng,
  };
}

export default function AddLocationScreen() {
  const theme = useTheme();
  const selected = useCreateStore((state) => state.location);
  const setLocation = useCreateStore((state) => state.setLocation);
  const { notice, show } = useNotice();

  const locations = useLocationStore((state) => state.locations);
  const nearbyIds = useLocationStore((state) => state.nearbyLocations);
  const recentIds = useLocationStore((state) => state.recentIds);
  const hydrate = useLocationStore((state) => state.hydrate);
  const searchRemote = useLocationStore((state) => state.searchRemote);
  const loadNearby = useLocationStore((state) => state.loadNearby);
  const createCustomLocation = useLocationStore((state) => state.createCustomLocation);
  const setSelectedLocation = useLocationStore((state) => state.setSelectedLocation);

  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [locating, setLocating] = useState(false);
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [denied, setDenied] = useState(false);
  const [remoteResults, setRemoteResults] = useState<Place[] | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customAddress, setCustomAddress] = useState('');
  const input = useRef<TextInput>(null);

  useEffect(() => {
    void hydrate();
    const timer = setTimeout(() => setDebounced(query), 300);
    return () => clearTimeout(timer);
  }, [hydrate, query]);

  useEffect(() => {
    if (!debounced.trim()) {
      setRemoteResults(null);
      return;
    }
    let alive = true;
    setRemoteResults(null);
    void searchRemote(debounced).then((rows) => {
      if (alive) setRemoteResults(rows);
    });
    return () => {
      alive = false;
    };
  }, [debounced, searchRemote]);

  // Nearby on first open: no prompt, only reuse an existing permission.
  useEffect(() => {
    void (async () => {
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (!permission.granted) return;
        const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        const point = { lat: fix.coords.latitude, lng: fix.coords.longitude };
        setPosition(point);
        await loadNearby(point.lat, point.lng);
      } catch {
        // The list keeps the demo places.
      }
    })();
  }, [loadNearby]);

  const all = useMemo(() => Object.values(locations), [locations]);
  const nearby = useMemo(() => {
    if (nearbyIds.length) return nearbyIds.map((id) => locations[id]).filter(Boolean) as Place[];
    return isApiConfigured ? [] : all.slice(0, 6);
  }, [all, locations, nearbyIds]);
  const recents = recentIds.map((id) => locations[id]).filter(Boolean) as Place[];

  const chosen = (place: Place) => {
    const draft = toDraft(place);
    setLocation(draft);
    setSelectedLocation(place);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    // The caption screen reads the store; the toast confirms the add there.
    goBack('/create/caption');
  };

  const chooseCurrentLocation = async () => {
    setLocating(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setDenied(true);
        show('Location access is off. Allow it in Settings, or pick a place.');
        return;
      }
      const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const point = { lat: fix.coords.latitude, lng: fix.coords.longitude };
      setPosition(point);
      const [geo] = await Location.reverseGeocodeAsync({
        latitude: point.lat,
        longitude: point.lng,
      });
      const name = geo ? formatPlaceName(geo) : 'Current location';
      const place = await createCustomLocation({
        name,
        address: [geo?.street, geo?.city, geo?.country].filter(Boolean).join(', ') || name,
        city: geo?.city ?? '',
        country: geo?.country ?? '',
        lat: point.lat,
        lng: point.lng,
      });
      const draft: CreateLocation = {
        ...toDraft(place),
        name,
        subtitle: [place.city, place.country].filter(Boolean).join(', ') || 'Current location',
      };
      setLocation(draft);
      setSelectedLocation(place);
      await loadNearby(point.lat, point.lng);
      show('Location added');
      setTimeout(() => goBack('/create/caption'), 350);
    } catch {
      show('Could not get your location. Pick a place from the list.');
    } finally {
      setLocating(false);
    }
  };

  const saveCustom = async () => {
    if (!customName.trim()) {
      show('Add a place name first.');
      return;
    }
    try {
      const place = await createCustomLocation({
        name: customName,
        address: customAddress,
        lat: position?.lat,
        lng: position?.lng,
      });
      setSelectedLocation(place);
      const draft: CreateLocation = { ...toDraft(place), name: place.name, subtitle: place.address };
      setLocation(draft);
      setCustomOpen(false);
      setCustomName('');
      setCustomAddress('');
      show('Location added');
      setTimeout(() => goBack('/create/caption'), 350);
    } catch { show('Could not save this place. Please try again.'); }
  };

  const showSearch = Boolean(debounced.trim());
  const results = remoteResults ?? (showSearch && !isApiConfigured ? all.filter((item) =>
    `${item.name} ${item.city} ${item.country} ${item.address}`.toLowerCase().includes(debounced.toLowerCase())
  ) : []);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <CreateHeader title="Add location" onBack={() => goBack('/create/caption')} />

      <View style={[styles.searchWrap, { borderColor: theme.border, backgroundColor: theme.surface }]}>
        <Ionicons name="search" size={18} color={theme.textMuted} />
        <TextInput
          ref={input}
          value={query}
          onChangeText={setQuery}
          placeholder="Search places"
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { color: theme.text }]}
          autoCorrect={false}
          autoFocus
          returnKeyType="search"
          accessibilityLabel="Search places"
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={theme.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {!showSearch ? (
          <>
            <Pressable
              onPress={() => void chooseCurrentLocation()}
              style={[styles.row, { borderBottomColor: '#DBDBDB' }]}
              accessibilityRole="button"
              accessibilityLabel="Use current location">
              <Ionicons name="locate" size={22} color="#0095F6" />
              <View style={styles.rowBody}>
                <Text style={styles.linkTitle}>{locating ? 'Finding you…' : 'Use current location'}</Text>
                <Text style={styles.rowSub}>
                  {denied ? 'Location access is off' : 'Pin the place where you are now'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#737373" />
            </Pressable>

            {denied ? (
              <Pressable
                onPress={() => Linking.openSettings().catch(() => {})}
                style={[styles.permission, { borderColor: '#DBDBDB' }]}
                accessibilityRole="button"
                accessibilityLabel="Open Settings to allow location">
                <Ionicons name="settings-outline" size={20} color="#000000" />
                <View style={styles.rowBody}>
                  <Text style={styles.permTitle}>Allow location access</Text>
                  <Text style={styles.rowSub}>Open Settings and allow Location for this app.</Text>
                </View>
                <Text style={styles.permAction}>Open Settings</Text>
              </Pressable>
            ) : null}

            {selected ? (
              <View style={[styles.selectedRow, { borderColor: '#DBDBDB' }]}>
                <Ionicons name="location" size={20} color="#FF3040" />
                <View style={styles.rowBody}>
                  <Text style={styles.selectedName}>{selected.name}</Text>
                  <Text style={styles.rowSub}>{selected.subtitle || selected.address}</Text>
                </View>
                <Pressable
                  onPress={() => {
                    setLocation(null);
                    setSelectedLocation(null);
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Remove location">
                  <Ionicons name="close" size={22} color="#737373" />
                </Pressable>
              </View>
            ) : null}

            {nearby.length ? (
              <>
                <Text style={styles.section}>Nearby</Text>
                {nearby.map((place) => (
                  <PlaceRow
                    key={place.id}
                    place={place}
                    detail={
                      position
                        ? `${distanceLabel(distanceMeters(position, place))} · ${locationDisplayCount(place.postsCount)}`
                        : `${locationDisplayCount(place.postsCount)}`
                    }
                    selected={selected?.id === place.id}
                    onPress={() => chosen(place)}
                  />
                ))}
              </>
            ) : null}

            {recents.length ? (
              <>
                <Text style={styles.section}>Recent locations</Text>
                {recents.map((place) => (
                  <PlaceRow
                    key={`recent-${place.id}`}
                    place={place}
                    detail={place.address}
                    selected={selected?.id === place.id}
                    onPress={() => chosen(place)}
                  />
                ))}
              </>
            ) : null}

            <Pressable
              onPress={() => setCustomOpen(true)}
              style={[styles.row, { borderBottomColor: '#DBDBDB', marginTop: 8 }]}
              accessibilityRole="button"
              accessibilityLabel="Add custom location">
              <Ionicons name="add-circle-outline" size={22} color="#0095F6" />
              <View style={styles.rowBody}>
                <Text style={styles.linkTitle}>Add custom location</Text>
                <Text style={styles.rowSub}>Create a place that is not in the list</Text>
              </View>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.section}>Results</Text>
            {results.length === 0 ? (
              <Empty text="No places match that search." />
            ) : (
              results.map((place) => (
                <PlaceRow
                  key={place.id}
                  place={place}
                  detail={`${place.address} · ${locationDisplayCount(place.postsCount)}`}
                  selected={selected?.id === place.id}
                  onPress={() => chosen(place)}
                />
              ))
            )}
            <Pressable
              onPress={() => {
                setCustomName(query);
                setCustomOpen(true);
              }}
              style={[styles.row, { borderBottomColor: '#DBDBDB' }]}
              accessibilityRole="button"
              accessibilityLabel="Add custom location">
              <Ionicons name="add-circle-outline" size={22} color="#0095F6" />
              <View style={styles.rowBody}>
                <Text style={styles.linkTitle}>Add “{query}” as a custom place</Text>
              </View>
            </Pressable>
          </>
        )}
      </ScrollView>

      <Sheet visible={customOpen} onClose={() => setCustomOpen(false)} title="Add custom location">
        <View style={styles.customForm}>
          <TextInput
            value={customName}
            onChangeText={setCustomName}
            placeholder="Place name"
            placeholderTextColor="#737373"
            style={[styles.customInput, { borderColor: '#DBDBDB', color: '#000000' }]}
            accessibilityLabel="Custom place name"
          />
          <TextInput
            value={customAddress}
            onChangeText={setCustomAddress}
            placeholder="Address (optional)"
            placeholderTextColor="#737373"
            style={[styles.customInput, { borderColor: '#DBDBDB', color: '#000000' }]}
            accessibilityLabel="Custom place address"
          />
          <Pressable
            onPress={() => void saveCustom()}
            style={[styles.saveButton, !customName.trim() ? styles.saveDisabled : null]}
            disabled={!customName.trim()}
            accessibilityRole="button"
            accessibilityLabel="Save custom location">
            <Text style={styles.saveText}>Add place</Text>
          </Pressable>
        </View>
      </Sheet>
      <Notice message={notice} />
    </SafeAreaView>
  );
}

function PlaceRow({
  place,
  detail,
  selected,
  onPress,
}: {
  place: Place;
  detail: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.row, { borderBottomColor: '#DBDBDB' }]}
      accessibilityRole="button"
      accessibilityLabel={`Choose ${place.name}`}>
      <Ionicons name="location-outline" size={21} color="#737373" />
      <View style={styles.rowBody}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {place.name}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {detail}
        </Text>
      </View>
      {selected ? <Ionicons name="checkmark" size={20} color="#0095F6" /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginTop: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, minHeight: 44, fontSize: 15 },
  content: { paddingBottom: 30 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 58,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowBody: { flex: 1 },
  rowTitle: { fontSize: 15, fontWeight: '600', color: '#000000' },
  rowSub: { fontSize: 12, marginTop: 2, color: '#737373' },
  linkTitle: { fontSize: 15, fontWeight: '600', color: '#0095F6' },
  section: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', color: '#737373', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  selectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    margin: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  selectedName: { fontSize: 15, fontWeight: '700', color: '#000000' },
  permission: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 12,
    marginTop: 10,
    padding: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  permTitle: { fontSize: 14, fontWeight: '700', color: '#000000' },
  permAction: { fontSize: 12, fontWeight: '700', color: '#0095F6' },
  customForm: { gap: 10, paddingBottom: 6 },
  customInput: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, fontSize: 15 },
  saveButton: { minHeight: 46, borderRadius: 10, backgroundColor: '#0095F6', alignItems: 'center', justifyContent: 'center' },
  saveDisabled: { opacity: 0.5 },
  saveText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
