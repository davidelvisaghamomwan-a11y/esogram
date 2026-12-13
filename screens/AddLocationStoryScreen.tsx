import { Ionicons } from '@expo/vector-icons';
import { Inter_400Regular } from '@expo-google-fonts/inter';
import { Poppins_700Bold } from '@expo-google-fonts/poppins';
import { useFonts } from 'expo-font';
import * as LocationService from 'expo-location';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NearbyPlacesList } from '@/components/story/NearbyPlacesList';
import { LocationSticker } from '@/components/story/LocationSticker';
import { nearbyLocations, searchLocations } from '@/lib/locationApi';
import type { Location } from '@/lib/mockLocations';
import type { LocationStickerStyle } from '@/lib/storyData';
import { useTheme } from '@/lib/theme';
import { useLocationStore } from '@/store/locationStore';
import { goBack } from '@/utils/navigation';

const variants: { id: LocationStickerStyle; label: string }[] = [
  { id: 'classic', label: 'Classic' }, { id: 'gradient', label: 'Gradient' },
  { id: 'outline', label: 'Outline' }, { id: 'minimal', label: 'Minimal' },
];
export function AddLocationStoryScreen({ sessionId }: { sessionId: string }) {
  const theme = useTheme();
  const [fontsLoaded] = useFonts({ Poppins_700Bold, Inter_400Regular });
  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState<Location[]>([]);
  const [variant, setVariant] = useState<LocationStickerStyle>('classic');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('Search for a place.');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);

  useEffect(() => {
    let active = true;
    if (Platform.OS !== 'web') void (async () => {
      try {
        const permission = await LocationService.requestForegroundPermissionsAsync();
        if (permission.status !== 'granted') { if (active) setMessage('Location permission is off. Search for a place instead.'); return; }
        const current = await LocationService.getCurrentPositionAsync({ accuracy: LocationService.Accuracy.Balanced });
        if (active) setCoords(current.coords);
      } catch { if (active) setMessage('Could not find nearby places. Search for a place instead.'); }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const search = query.trim();
    if (!search && !coords) { setPlaces([]); setLoading(false); return () => { active = false; }; }
    setLoading(true);
    const timer = setTimeout(() => { void (async () => {
      const result = search ? await searchLocations(search) : await nearbyLocations(coords!.latitude, coords!.longitude);
      if (!active) return;
      if (result.ok) { setPlaces(search ? result.data : result.data.filter((place) => typeof place.distanceKm === 'number' && place.distanceKm <= 50)); setMessage(search ? 'No matching places found.' : 'No nearby places found. Search for a place.'); }
      else { setPlaces([]); setMessage('Could not load places. Please try again.'); }
      setLoading(false);
    })(); }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [query, coords]);

  const choose = (place: Location) => {
    if (!sessionId) return;
    useLocationStore.getState().setStorySelection({ sessionId, place, style: variant });
    goBack('/story/camera');
  };
  return <SafeAreaView edges={['top', 'bottom']} style={[styles.screen, { backgroundColor: theme.background }]}>
    <View style={styles.header}>
      <TouchableOpacity onPress={() => goBack('/story/camera')} accessibilityRole="button" accessibilityLabel="Back" style={styles.headerSide}><Ionicons name="chevron-back" size={26} color={theme.text} /></TouchableOpacity>
      <Text style={[styles.title, { color: theme.text }, fontsLoaded && styles.bold]}>Add Location</Text>
      <TouchableOpacity onPress={() => goBack('/story/camera')} accessibilityRole="button" style={styles.headerSide}><Text style={[styles.done, { color: theme.accent }, fontsLoaded && styles.bold]}>Done</Text></TouchableOpacity>
    </View>
    <View style={[styles.search, { backgroundColor: theme.skeleton }]}><Ionicons name="search" size={22} color={theme.textMuted} />
      <TextInput value={query} onChangeText={setQuery} placeholder="Search places" placeholderTextColor={theme.textMuted} style={[styles.input, { color: theme.text }, fontsLoaded && styles.regular]} />
      {query ? <TouchableOpacity onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Clear search"><Ionicons name="close-circle" size={22} color={theme.textMuted} /></TouchableOpacity> : null}
    </View>
    <Text style={[styles.section, { color: theme.text }, fontsLoaded && styles.bold]}>Sticker styles</Text>
    <View style={styles.variants}>{variants.map((item) => <TouchableOpacity key={item.id} onPress={() => setVariant(item.id)} accessibilityRole="button" accessibilityLabel={`${item.label} sticker style`} accessibilityState={{ selected: variant === item.id }} style={[styles.variant, { borderColor: variant === item.id ? theme.accent : theme.border, backgroundColor: theme.elevated }]}>
      <View style={{ transform: [{ scale: 0.65 }], alignItems: 'center' }}><LocationSticker name="Place" variant={item.id} /></View><Text style={{ color: theme.text, fontSize: 11 }}>{item.label}</Text>
    </TouchableOpacity>)}</View>
    <View style={styles.sectionRow}><Text style={[styles.section, { color: theme.text }, fontsLoaded && styles.bold]}>{query.trim() ? 'Places' : 'Nearby Places'}</Text>{loading ? <ActivityIndicator color={theme.accent} /> : null}</View>
    <NearbyPlacesList places={places} onSelect={choose} empty={loading ? 'Loading places…' : message} />
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1 }, header: { flexDirection: 'row', alignItems: 'center', minHeight: 56 }, headerSide: { width: 70, alignItems: 'center', justifyContent: 'center' }, title: { flex: 1, textAlign: 'center', fontSize: 24 }, done: { fontSize: 16 }, bold: { fontFamily: 'Poppins_700Bold' }, regular: { fontFamily: 'Inter_400Regular' },
  search: { marginHorizontal: 16, marginVertical: 12, borderRadius: 16, minHeight: 50, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }, input: { flex: 1, fontSize: 16, paddingVertical: 10 }, section: { fontSize: 16, marginHorizontal: 20, marginTop: 14, marginBottom: 8 }, sectionRow: { flexDirection: 'row', alignItems: 'center' }, variants: { flexDirection: 'row', gap: 5, marginHorizontal: 12 }, variant: { flex: 1, borderWidth: 2, borderRadius: 10, height: 78, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
