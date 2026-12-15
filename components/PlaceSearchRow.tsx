import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '@/lib/theme';
import type { Location } from '@/lib/mockLocations';
import { fonts2026 } from '@/src/theme/fonts2026';
export function PlaceSearchRow({ place, onPress }: { place: Location; onPress: () => void }) {
  const theme = useTheme();
  return <TouchableOpacity onPress={onPress} accessibilityRole="button" accessibilityLabel={`Open ${place.name}`} style={styles.row}><View style={[styles.pin, { backgroundColor: theme.surface }]}><Ionicons name="location-outline" size={24} color={theme.textMuted} /></View><View style={styles.text}><Text style={[styles.name, { color: theme.text }]}>{place.name}</Text><Text style={[styles.detail, { color: theme.textMuted }]}>{[place.city || place.address, `${place.postsCount.toLocaleString()} ${place.postsCount === 1 ? 'post' : 'posts'}`].filter(Boolean).join(' · ')}</Text></View><Ionicons name="chevron-forward" size={22} color={theme.textMuted} /></TouchableOpacity>;
}
const styles = StyleSheet.create({ row:{ flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:16,paddingVertical:10,minHeight:64 },pin:{ width:48,height:48,borderRadius:24,alignItems:'center',justifyContent:'center' },text:{ flex:1 },name:{ fontFamily:fonts2026.sansBold,fontSize:18 },detail:{ fontFamily:fonts2026.body,fontSize:14 } });
