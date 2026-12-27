/**
 * Saved effects — /filters/saved (esogram://filters/saved)
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EffectArtwork } from '@/components/effects/EffectArtwork';
import { useTheme } from '@/lib/theme';
import { useEffectStore } from '@/store/effectStore';
import { go, goBack } from '@/utils/navigation';

export default function SavedEffectsScreen() {
  const theme = useTheme();
  const effects = useEffectStore((state) => state.effects);
  const savedIds = useEffectStore((state) => state.savedIds);
  const toggleSave = useEffectStore((state) => state.toggleSave);
  const hydrate = useEffectStore((state) => state.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const saved = effects.filter((effect) => savedIds.includes(effect.id));

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/filters')} style={styles.icon} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Saved effects</Text>
        <View style={styles.icon} />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        {saved.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="sparkles-outline" size={42} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>No saved effects yet.</Text>
          </View>
        ) : (
          saved.map((effect) => (
            <Pressable
              key={effect.id}
              onPress={() => go(`/reels/effects/${effect.id}`)}
              style={[styles.row, { borderBottomColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={`Open ${effect.name}`}>
              <View style={[styles.iconBox, { backgroundColor: theme.surface }]}>
                <EffectArtwork effect={effect} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.name, { color: theme.text }]}>{effect.name}</Text>
                <Text style={[styles.meta, { color: theme.textMuted }]}>@{effect.creator} · {effect.uses.toLocaleString('en-US')} uses</Text>
              </View>
              <Pressable onPress={() => toggleSave(effect.id)} hitSlop={8} accessibilityLabel="Unsave effect">
                <Ionicons name="bookmark" size={20} color={theme.text} />
              </Pressable>
            </Pressable>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  iconBox: { width: 44, height: 44, borderRadius: 10, overflow: 'hidden' },
  name: { fontSize: 14, fontWeight: '700' },
  meta: { fontSize: 12, marginTop: 2 },
  empty: { alignItems: 'center', gap: 10, paddingTop: 60 },
  emptyText: { fontSize: 14 },
});
