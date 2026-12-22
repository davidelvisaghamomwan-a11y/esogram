import { useFocusEffect } from 'expo-router';
import { fonts2026 } from '@/src/theme/fonts2026';
import { useCallback, useState } from 'react';
import { FlatList, SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { HashtagFollowButton } from '@/components/HashtagFollowButton';
import { Sheet, ListRow } from '@/components/profile/ui';
import { loadFollowedHashtags, setHashtagFollow, setHashtagMuted } from '@/lib/hashtagApi';
import { useTheme } from '@/lib/theme';
import type { FollowedHashtag } from '@/types/FollowedHashtag';
import { go, goBack } from '@/utils/navigation';

export function FollowedHashtagsScreen() {
  const theme = useTheme();
  const [items, setItems] = useState<FollowedHashtag[]>([]);
  const [selected, setSelected] = useState<FollowedHashtag | null>(null);
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    void loadFollowedHashtags().then((data) => { if (active) { setItems(data.items); setNotice(''); } }).catch(() => { if (active) setNotice('Could not load followed hashtags.'); });
    return () => { active = false; };
  }, [reload]));
  const update = async (action: 'follow' | 'mute') => {
    if (!selected) return;
    try {
      if (action === 'follow') await setHashtagFollow(selected.name, false);
      else await setHashtagMuted(selected.name, !selected.isMuted);
      setSelected(null); setReload((value) => value + 1);
    } catch { setNotice('Could not save. Please try again.'); }
  };
  return <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
    <View style={styles.nav}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={() => goBack('/explore')}><Text style={[styles.back, { color: theme.text }]}>‹</Text></TouchableOpacity><Text style={[styles.title, { color: theme.text }]}>Followed hashtags</Text></View>
    {notice ? <Text style={{ color: theme.danger, padding: 12 }}>{notice}</Text> : null}
    <FlatList data={items} keyExtractor={(item) => item.name} ListEmptyComponent={<Text style={{ color: theme.textMuted, padding: 16 }}>No followed hashtags yet.</Text>}
      renderItem={({ item }) => <View style={styles.row}><TouchableOpacity accessibilityRole="button" onPress={() => go(`/explore/tags/${encodeURIComponent(item.name)}`)} style={styles.info}><Text style={[styles.name, { color: theme.text }]}>#{item.name}</Text><Text style={{ color: theme.textMuted }}>{item.postsCount.toLocaleString()} posts · {item.followersCount.toLocaleString()} followers{item.isMuted ? ' · Muted' : ''}</Text></TouchableOpacity><HashtagFollowButton following onPress={() => setSelected(item)} /></View>} />
    <Sheet visible={Boolean(selected)} onClose={() => setSelected(null)} title={`#${selected?.name ?? ''}`}><ListRow title="Unfollow" onPress={() => void update('follow')} /><ListRow title={selected?.isMuted ? 'Unmute' : 'Mute'} onPress={() => void update('mute')} /><ListRow title="Cancel" onPress={() => setSelected(null)} /></Sheet>
  </SafeAreaView>;
}
const styles = StyleSheet.create({ screen: { flex: 1 }, nav: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, minHeight: 56 }, back: { fontSize: 36 }, title: { fontFamily: fonts2026.sansBold, fontSize: 22 }, row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }, info: { flex: 1 }, name: { fontFamily: fonts2026.sansBold, fontSize: 18 } });
