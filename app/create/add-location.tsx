/**
 * Add location — /create/add-location (instaclone://create/add-location)
 *
 * "Use current location" asks expo-location for the position and turns it into a
 * place name. The list also has nearby places and live search. Picking a place
 * writes it to createStore and returns to the caption; the post detail screen
 * then links the location name to /explore/location/:locationId.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useCreateStore, type CreateLocation } from '@/store/createStore';
import { CreateHeader } from '@/components/create/ui';
import { Empty, Notice, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';

const NEARBY: CreateLocation[] = [
  { id: 'lagos-lekki', name: 'Lekki Phase 1', subtitle: 'Lagos, Nigeria · 2.1 km away' },
  { id: 'lagos-vi', name: 'Victoria Island', subtitle: 'Lagos, Nigeria · 4.8 km away' },
  { id: 'lagos-ikeja', name: 'Ikeja City Mall', subtitle: 'Lagos, Nigeria · 9.3 km away' },
  { id: 'kyoto-gion', name: 'Gion', subtitle: 'Kyoto, Japan · saved place' },
  { id: 'lisbon-alfama', name: 'Alfama', subtitle: 'Lisbon, Portugal · saved place' },
];

const MORE: CreateLocation[] = [
  { id: 'lagos-yaba', name: 'Yaba', subtitle: 'Lagos, Nigeria' },
  { id: 'lagos-ikoyi', name: 'Ikoyi', subtitle: 'Lagos, Nigeria' },
  { id: 'paris-marais', name: 'Le Marais', subtitle: 'Paris, France' },
  { id: 'nyc-brooklyn', name: 'Brooklyn Bridge', subtitle: 'New York, USA' },
];

export default function AddLocationScreen() {
  const theme = useTheme();
  const selected = useCreateStore((state) => state.location);
  const setLocation = useCreateStore((state) => state.setLocation);
  const { notice, show } = useNotice();
  const [query, setQuery] = useState('');
  const [locating, setLocating] = useState(false);

  const all = useMemo(() => [...NEARBY, ...MORE], []);
  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return NEARBY;
    return all.filter(
      (place) => place.name.toLowerCase().includes(needle) || place.subtitle.toLowerCase().includes(needle)
    );
  }, [all, query]);

  // A quiet reminder when location services are off; the list still works.
  useEffect(() => {
    void Location.getForegroundPermissionsAsync().catch(() => {});
  }, []);

  const chooseCurrentLocation = async () => {
    setLocating(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        show('Location access is off. Pick a place from the list.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const [place] = await Location.reverseGeocodeAsync({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      });
      const name = place
        ? [place.name, place.city].filter(Boolean).join(', ')
        : `${position.coords.latitude.toFixed(3)}, ${position.coords.longitude.toFixed(3)}`;
      const location: CreateLocation = {
        id: `current-${place?.city ?? 'here'}`.toLowerCase().replace(/\s+/g, '-'),
        name,
        subtitle: 'Current location',
      };
      setLocation(location);
      goBack('/create/caption');
    } catch {
      show('Could not get your location. Pick a place from the list.');
    } finally {
      setLocating(false);
    }
  };

  const choose = (place: CreateLocation) => {
    setLocation(place);
    goBack('/create/caption');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <CreateHeader title="Add location" onBack={() => goBack('/create/caption')} />

      <View style={[styles.searchWrap, { borderColor: theme.border, backgroundColor: theme.surface }]}>
        <Ionicons name="search" size={18} color={theme.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search places"
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { color: theme.text }]}
          autoCorrect={false}
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={theme.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 28 }}>
        <Pressable
          onPress={() => void chooseCurrentLocation()}
          style={[styles.row, { borderBottomColor: theme.border }]}
          accessibilityRole="button"
          accessibilityLabel="Use current location">
          <Ionicons name="locate-outline" size={22} color={theme.accent} />
          <View style={styles.rowBody}>
            <Text style={[styles.rowTitle, { color: theme.accent }]}>
              {locating ? 'Finding you…' : 'Use current location'}
            </Text>
            <Text style={[styles.rowSub, { color: theme.textMuted }]}>Needs location access</Text>
          </View>
        </Pressable>

        {selected ? (
          <View style={[styles.selectedRow, { borderColor: theme.border }]}>
            <View style={styles.rowBody}>
              <Text style={[styles.rowTitle, { color: theme.text }]}>{selected.name}</Text>
              <Text style={[styles.rowSub, { color: theme.textMuted }]}>{selected.subtitle}</Text>
            </View>
            <Pressable
              onPress={() => setLocation(null)}
              accessibilityRole="button"
              accessibilityLabel="Remove location">
              <Ionicons name="close" size={22} color={theme.textMuted} />
            </Pressable>
          </View>
        ) : null}

        <Text style={[styles.section, { color: theme.textMuted }]}>{query ? 'Results' : 'Nearby'}</Text>
        {results.length === 0 ? (
          <Empty text="No places match that search." />
        ) : (
          results.map((place) => (
            <Pressable
              key={place.id}
              onPress={() => choose(place)}
              style={[styles.row, { borderBottomColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={`Choose ${place.name}`}>
              <Ionicons name="location-outline" size={22} color={theme.textMuted} />
              <View style={styles.rowBody}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>{place.name}</Text>
                <Text style={[styles.rowSub, { color: theme.textMuted }]}>{place.subtitle}</Text>
              </View>
              {selected?.id === place.id ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : null}
            </Pressable>
          ))
        )}
      </ScrollView>
      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    marginTop: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, minHeight: 44, fontSize: 15 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 58,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  selectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    margin: 14,
    padding: 14,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowBody: { flex: 1 },
  rowTitle: { fontSize: 15, fontWeight: '600' },
  rowSub: { fontSize: 12, marginTop: 2 },
  section: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', padding: 16 },
});
