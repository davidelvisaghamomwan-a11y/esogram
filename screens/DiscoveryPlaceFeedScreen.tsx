import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ExploreGrid } from '@/components/explore/ExploreGrid';
import { fetchDiscoveryLocation } from '@/lib/api';
import { fetchLocation } from '@/lib/locationApi';
import type { Location } from '@/lib/mockLocations';
import { useTheme } from '@/lib/theme';
import { openExplorePost, postToExploreTile } from '@/screens/ExploreRoute';
import type { ExplorePost } from '@/types/ExplorePost';
import { goBack } from '@/utils/navigation';

export function PlaceFeedScreen({ locationId }: { locationId: string }) {
  const theme = useTheme();
  const [place, setPlace] = useState<Location | null>(null);
  const [posts, setPosts] = useState<ExplorePost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setPlace(null); setPosts([]);
    void Promise.all([fetchLocation(locationId), fetchDiscoveryLocation(locationId)]).then(([result, rows]) => {
      if (!active) return;
      if (!result.ok) { setError('Could not load this place.'); return; }
      setPlace(result.data); setPosts(rows.map(postToExploreTile));
    }).catch(() => { if (active) setError('Could not load this place.'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [locationId]);
  const header = <View><View style={styles.header}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={() => goBack('/home')} style={styles.back}><Ionicons name="chevron-back" size={26} color={theme.text} /></TouchableOpacity>
    <Text numberOfLines={1} style={[styles.title, { color: theme.text }]}>{place?.name ?? 'Place'}</Text><View style={styles.back} />
  </View>{place ? <Text style={[styles.address, { color: theme.textMuted }]}>{[place.address, place.city, place.country].filter(Boolean).filter((value, index, values) => values.indexOf(value) === index).join(' · ')}</Text> : null}</View>;
  return <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.background }]}>
    <ExploreGrid posts={posts} onPress={(post) => openExplorePost(post, posts)} header={header} empty={loading ? <ActivityIndicator color={theme.accent} style={styles.empty} /> : <Text style={[styles.empty, { color: theme.textMuted }]}>{error || 'No posts at this place yet.'}</Text>} />
  </SafeAreaView>;
}
const styles = StyleSheet.create({ screen: { flex: 1 }, header: { flexDirection: 'row', alignItems: 'center', minHeight: 56 }, back: { width: 48, alignItems: 'center' }, title: { flex: 1, textAlign: 'center', fontSize: 22, fontWeight: '700' }, address: { textAlign: 'center', marginBottom: 20, marginHorizontal: 16 }, empty: { textAlign: 'center', marginTop: 32 } });
