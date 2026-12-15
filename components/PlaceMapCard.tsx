import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LocationMapPreview } from '@/components/location/LocationMap';
import { useTheme } from '@/lib/theme';
import type { Location } from '@/lib/mockLocations';
import { fonts2026 } from '@/src/theme/fonts2026';
export function PlaceMapCard({ place, saved, saving, onDirections, onSave, onMap }: { place: Location; saved: boolean; saving: boolean; onDirections: () => void; onSave: () => void; onMap: () => void }) {
  const theme = useTheme();
  return <View style={styles.card}><LocationMapPreview location={place} onPress={onMap} /><View style={styles.actions} pointerEvents="box-none"><TouchableOpacity accessibilityRole="button" onPress={onDirections} style={[styles.button, { backgroundColor: theme.background, borderColor: theme.accent }]}><Text style={[styles.label, { color: theme.accent }]}>Directions</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" disabled={saving} onPress={onSave} style={[styles.button, { backgroundColor: theme.background, borderColor: theme.border }]}><Text style={[styles.label, { color: theme.text }]}>{saved ? '✓ Saved' : 'Save'}</Text></TouchableOpacity></View></View>;
}
const styles = StyleSheet.create({ card:{ borderRadius:16,overflow:'hidden' },actions:{ position:'absolute',bottom:12,left:12,right:12,flexDirection:'row',justifyContent:'space-between' },button:{ borderWidth:1,borderRadius:20,minHeight:44,paddingHorizontal:16,justifyContent:'center' },label:{ fontFamily:fonts2026.sansBold,fontSize:16 } });
