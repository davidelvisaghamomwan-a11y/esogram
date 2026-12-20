import { Ionicons } from '@expo/vector-icons';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as TouchableOpacity } from '@/components/SmartPressable';
import type { Location } from '@/lib/mockLocations';
import { useTheme } from '@/lib/theme';
import { fonts2026 } from '@/src/theme/fonts2026';

export function NearbyPlacesList({ places, onSelect, empty }: { places: Location[]; onSelect: (place: Location) => void; empty: string }) {
  const theme = useTheme();
  return <FlatList data={places} keyExtractor={(item) => item.id} keyboardShouldPersistTaps="handled"
    ListEmptyComponent={<Text style={[styles.empty, { color: theme.textMuted }]}>{empty}</Text>}
    renderItem={({ item }) => <TouchableOpacity onPress={() => onSelect(item)} style={styles.row} accessibilityRole="button" accessibilityLabel={`Select ${item.name}`}>
      <View style={[styles.icon, { backgroundColor: theme.skeleton }]}><Ionicons name="location" size={25} color={theme.locationPin} /></View>
      <View style={styles.copy}><Text style={[styles.name, { color: theme.text }]}>{item.name}</Text>
        <Text style={[styles.detail, { color: theme.textMuted }]}>{[item.address, item.city, item.country].filter(Boolean).filter((value, index, values) => values.indexOf(value) === index).join(' · ')}</Text></View>
      <Ionicons name="chevron-forward" size={20} color={theme.textMuted} />
    </TouchableOpacity>} />;
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12, gap: 12 },
  icon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1 }, name: { fontFamily: fonts2026.sansBold, fontSize: 18 }, detail: { fontFamily: fonts2026.body, fontSize: 14 },
  empty: { padding: 24, textAlign: 'center', fontSize: 14 },
});
