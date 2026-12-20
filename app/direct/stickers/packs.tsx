/**
 * My packs.
 *
 * Route: /direct/stickers/packs
 * Deep links: esogram://direct/stickers/packs, https://esogram.app/direct/stickers/packs
 *
 * Opened from Settings → Stickers. Shows every pack with Add / Remove, and a
 * row to the pack page.
 */
import { Ionicons } from '@expo/vector-icons';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { STICKER_PACKS } from '@/data/mockStickers';
import { useStickerStore } from '@/store/stickerStore';
import { go, goBack } from '@/utils/navigation';

export default function StickerPacksRoute() {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const packs = useStickerStore((state) => state.packs);
  const addPack = useStickerStore((state) => state.addPack);
  const removePack = useStickerStore((state) => state.removePack);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/settings/stickers')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Sticker packs</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: safeBottom + 24 }}>
        {STICKER_PACKS.map((pack) => {
          const added = packs.includes(pack.id);
          return (
            <Pressable
              key={pack.id}
              onPress={() => go(`/direct/stickers/pack/${pack.id}`)}
              style={[styles.row, { borderBottomColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={`${pack.name} pack`}>
              <View style={[styles.cover, { backgroundColor: theme.surface }]}>
                <Text style={{ fontSize: 26 }}>{pack.cover}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.name, { color: theme.text }]}>{pack.name}</Text>
                <Text style={[styles.meta, { color: theme.textMuted }]}>
                  {pack.creator} · {pack.count} stickers
                </Text>
              </View>
              <Pressable
                onPress={() => (added ? removePack(pack.id) : addPack(pack.id))}
                style={[styles.action, { backgroundColor: added ? theme.dmInput : theme.accent }]}
                accessibilityRole="button"
                accessibilityLabel={`${added ? 'Remove' : 'Add'} ${pack.name}`}>
                <Text style={{ color: added ? theme.text : theme.onAccent, fontWeight: '700', fontSize: 12 }}>
                  {added ? 'Remove' : 'Add'}
                </Text>
              </Pressable>
            </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 68, borderBottomWidth: StyleSheet.hairlineWidth },
  cover: { width: 46, height: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 15, fontWeight: '600' },
  meta: { fontSize: 12, marginTop: 2 },
  action: { minWidth: 64, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
});
