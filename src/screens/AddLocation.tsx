/**
 * Esogram POST — ADD LOCATION Page (new Post flow, MAIN).
 *
 *   ┌──────────────────────────────────┐
 *   │ <       Add location       Done  │  white top bar
 *   ├──────────────────────────────────┤
 *   │ [🔍 Search for a location     ]  │  gray search bar
 *   │ (pin) Naples, Italy          >   │
 *   │       address                    │
 *   │ (pin) Rome, Italy            >   │
 *   │ …                                │
 *   │ Choose a location to add…        │  bottom hint
 *   └──────────────────────────────────┘
 *
 * No photos: text + icons only.
 *
 * Tap a row to select it (blue checkmark + highlight); only ONE location can be
 * selected, tapping another replaces it and tapping the selected row removes
 * it. Done saves to createStore + locationStore and returns to Caption, where
 * the row shows "Naples, Italy". Back without Done cancels and saves nothing.
 */
import { Ionicons } from '@expo/vector-icons';
import * as DeviceLocation from 'expo-location';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';
import { useLayout } from '@/lib/layout';
import type { Location as Place } from '@/lib/mockLocations';
import { nearbyLocations } from '@/lib/locationApi';
import { useCreateStore, type CreateLocation } from '@/store/createStore';
import { useLocationStore } from '@/store/locationStore';
import { fonts2026 } from '../theme/fonts2026';

const WHITE = '#FFFFFF';
const TEXT = '#111111';
const MUTED = '#8E8E8E';
const LINE = '#E5E5E5';
const BLUE = '#0095F6';
const SEARCH_FILL = '#F2F2F2';

/** The five design rows shown before a search. */
const DESIGN_LOCATIONS: Place[] = [
  { id: 'napoli', name: 'Naples', address: 'Naples, Italy', city: 'Naples', country: 'Italy', lat: 40.8518, lng: 14.2681, postsCount: 0 },
  { id: 'rome', name: 'Rome', address: 'Rome, Italy', city: 'Rome', country: 'Italy', lat: 41.9028, lng: 12.4964, postsCount: 0 },
  { id: 'milan', name: 'Milan', address: 'Milan, Italy', city: 'Milan', country: 'Italy', lat: 45.4642, lng: 9.19, postsCount: 0 },
  { id: 'paris', name: 'Paris', address: 'Paris, France', city: 'Paris', country: 'France', lat: 48.8566, lng: 2.3522, postsCount: 0 },
  { id: 'new-york', name: 'New York', address: 'New York, USA', city: 'New York', country: 'USA', lat: 40.7128, lng: -74.006, postsCount: 0 },
];

function toDraft(place: Place): CreateLocation {
  const subtitle = [place.city, place.country].filter(Boolean).join(', ');
  return {
    id: place.id,
    name: place.name,
    subtitle,
    address: place.address || subtitle,
    city: place.city,
    country: place.country,
    lat: place.lat,
    lng: place.lng,
  };
}

function matches(place: Place, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return `${place.name} ${place.city} ${place.country} ${place.address} ${place.id}`
    .toLowerCase()
    .includes(needle);
}

export default function AddLocation() {
  const insets = useSafeAreaInsets();
  const keyboardPad = useKeyboardPadding();
  const { gutter, contentMax } = useLayout();
  const savedLocation = useCreateStore((state) => state.location);
  const setLocation = useCreateStore((state) => state.setLocation);
  const setSelectedLocation = useLocationStore((state) => state.setSelectedLocation);
  const rememberRecent = useLocationStore((state) => state.rememberRecent);
  const storeLocations = useLocationStore((state) => state.locations);
  const searchRemote = useLocationStore((state) => state.searchRemote);

  // Local selection: saved only when Done is tapped.
  const [selected, setSelected] = useState<Place | null>(() => {
    if (!savedLocation) return null;
    return (
      DESIGN_LOCATIONS.find((place) => place.id === savedLocation.id) ?? {
        id: savedLocation.id,
        name: savedLocation.name,
        address: savedLocation.address ?? savedLocation.subtitle ?? '',
        city: savedLocation.city ?? '',
        country: savedLocation.country ?? '',
        lat: savedLocation.lat ?? 0,
        lng: savedLocation.lng ?? 0,
        postsCount: 0,
      }
    );
  });
  const [query, setQuery] = useState('');
  const [remote, setRemote] = useState<Place[]>([]);
  const [nearby, setNearby] = useState<Place[]>([]);
  const [nearbyBusy, setNearbyBusy] = useState(false);
  const [nearbyMessage, setNearbyMessage] = useState('');
  const requestId = useRef(0);

  // Live remote search while typing (300 ms debounce).
  useEffect(() => {
    const value = query.trim();
    if (!value) {
      setRemote([]);
      return;
    }
    const id = ++requestId.current;
    const timer = setTimeout(() => {
      void searchRemote(value)
        .then((rows) => {
          if (id === requestId.current) setRemote(rows);
        })
        .catch(() => {
          if (id === requestId.current) setRemote([]);
        });
    }, 300);
    return () => clearTimeout(timer);
  }, [query, searchRemote]);

  const loadNearby = useCallback(async () => {
    if (nearbyBusy) return;
    setNearbyBusy(true);
    setNearbyMessage('');
    try {
      const permission = await DeviceLocation.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setNearbyMessage('Location access is off. You can still search by place or city.');
        return;
      }
      const { coords } = await DeviceLocation.getCurrentPositionAsync({ accuracy: DeviceLocation.Accuracy.Low });
      const response = await nearbyLocations(coords.latitude, coords.longitude);
      if (response.ok) {
        setNearby(response.data);
        if (!response.data.length) setNearbyMessage('No nearby places found. Try searching by name.');
      } else setNearbyMessage('Nearby places could not load. Search by name.');
    } catch {
      setNearbyMessage('Nearby places could not load. Search by name.');
    } finally {
      setNearbyBusy(false);
    }
  }, [nearbyBusy]);

  const baseList = useMemo<Place[]>(() => {
    if (!query.trim()) {
      const seen = new Set<string>();
      return [...nearby, ...DESIGN_LOCATIONS].filter((place) => {
        if (seen.has(place.id)) return false;
        seen.add(place.id);
        return true;
      });
    }
    const known = [...DESIGN_LOCATIONS, ...Object.values(storeLocations), ...remote];
    const seen = new Set<string>();
    const rows: Place[] = [];
    for (const place of known) {
      if (seen.has(place.id) || !matches(place, query)) continue;
      seen.add(place.id);
      rows.push(place);
    }
    return rows;
  }, [query, remote, storeLocations, nearby]);

  const onPick = useCallback((place: Place) => {
    setSelected((current) => (current && current.id === place.id ? null : place));
  }, []);

  const onBack = useCallback(() => {
    // Cancel: nothing is written to the stores.
    if (router.canGoBack()) router.back();
    else router.replace('/create/caption' as never);
  }, []);

  const onDone = useCallback(() => {
    if (selected) {
      setLocation(toDraft(selected));
      setSelectedLocation(selected);
      rememberRecent(selected.id);
    } else {
      setLocation(null);
      setSelectedLocation(null);
    }
    if (router.canGoBack()) router.back();
    else router.replace('/create/caption' as never);
  }, [rememberRecent, selected, setLocation, setSelectedLocation]);

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Top bar: Back, Add location, Done */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.backBtn}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back without saving">
          <Ionicons name="chevron-back" size={30} color={TEXT} />
        </Pressable>
        <View style={styles.titleWrap}>
          <Text style={styles.title}>Add location</Text>
        </View>
        <Pressable
          style={styles.doneBtn}
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel="Done, save location">
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>

      {/* Search bar */}
      <View style={styles.searchBar}>
        <Ionicons name="search" size={20} color={MUTED} />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Search for a location"
          placeholderTextColor={MUTED}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search for a location"
        />
        {query ? (
          <Pressable
            onPress={() => setQuery('')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={MUTED} />
          </Pressable>
        ) : null}
      </View>

      {/* Location rows */}
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + 12 + keyboardPad, paddingHorizontal: gutter, maxWidth: contentMax, width: '100%', alignSelf: 'center' }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        showsVerticalScrollIndicator={false}>
        {!query.trim() ? (
          <View style={{ marginBottom: 8 }}>
            <Pressable accessibilityRole="button" disabled={nearbyBusy} onPress={() => void loadNearby()}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 }}>
              <Ionicons name="navigate-outline" size={22} color={BLUE} />
              <Text style={{ color: BLUE, fontSize: 16, fontFamily: fonts2026.sans }}>
                {nearbyBusy ? 'Finding nearby places…' : 'Find places near me'}
              </Text>
            </Pressable>
            {nearbyMessage ? <Text style={{ color: MUTED, fontSize: 13 }}>{nearbyMessage}</Text> : null}
          </View>
        ) : null}
        {baseList.length === 0 ? (
          <Text style={styles.emptyText}>No locations found for “{query.trim()}”.</Text>
        ) : (
          baseList.map((place) => {
            const active = selected?.id === place.id;
            const title = [place.name, place.country].filter(Boolean).join(', ');
            return (
              <Pressable
                key={place.id}
                style={[styles.row, active ? styles.rowActive : null]}
                onPress={() => onPick(place)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${title}${active ? ', selected' : ''}`}>
                <Ionicons name="location-outline" size={26} color={TEXT} />
                <View style={styles.rowText}>
                  <Text
                    style={[styles.rowName, active ? styles.rowNameActive : null]}
                    numberOfLines={1}>
                    {title}
                  </Text>
                  <Text style={styles.rowAddress} numberOfLines={1}>
                    {place.address}
                  </Text>
                </View>
                {active ? (
                  <Ionicons name="checkmark-circle" size={24} color={BLUE} />
                ) : (
                  <Ionicons name="chevron-forward" size={20} color={MUTED} />
                )}
              </Pressable>
            );
          })
        )}
      </ScrollView>

      <Text style={[styles.bottomHint, { paddingBottom: insets.bottom + 14 }]}>
        Choose a location to add to your post.
      </Text>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: WHITE,
  },
  flex: {
    flex: 1,
  },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  backBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: TEXT,
    fontSize: 18,
    fontFamily: fonts2026.sansBold,
  },
  doneBtn: {
    minWidth: 64,
    height: 48,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  doneText: {
    color: BLUE,
    fontSize: 17,
    fontFamily: fonts2026.sansBold,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    marginHorizontal: 16,
    marginTop: 14,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: SEARCH_FILL,
  },
  searchInput: {
    flex: 1,
    color: TEXT,
    fontSize: 16,
    fontFamily: fonts2026.sans,
    paddingVertical: 0,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 76,
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LINE,
  },
  rowActive: {
    backgroundColor: 'rgba(0, 149, 246, 0.08)',
  },
  rowText: {
    flex: 1,
  },
  rowName: {
    color: '#8A8A8A',
    fontSize: 19,
    fontFamily: fonts2026.sansMedium,
  },
  rowNameActive: {
    color: BLUE,
  },
  rowAddress: {
    color: '#B0B0B0',
    fontSize: 13,
    marginTop: 4,
    fontFamily: fonts2026.sans,
  },
  emptyText: {
    color: MUTED,
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 28,
    fontFamily: fonts2026.sans,
  },
  bottomHint: {
    color: '#9A9A9A',
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 24,
    paddingTop: 8,
    fontFamily: fonts2026.sans,
  },
});
