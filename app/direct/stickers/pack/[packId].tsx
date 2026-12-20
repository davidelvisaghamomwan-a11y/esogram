/**
 * One sticker pack.
 *
 * Route: /direct/stickers/pack/:packId
 * Deep links:
 *   esogram://direct/stickers/pack/456
 *   https://esogram.com/direct/stickers/pack/456
 *
 * A tap sends the sticker to your most recent chat and opens it. Add Pack puts
 * the pack at the top of My Packs in the picker.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Share, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { STICKERS, STICKER_PACKS } from '@/data/mockStickers';
import { useStickerStore } from '@/store/stickerStore';
import { useDmStore } from '@/store/dmStore';
import { Notice, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

export default function StickerPackRoute() {
  const { packId } = useLocalSearchParams<{ packId: string }>();
  return <StickerPackScreen packId={String(packId)} />;
}

function StickerPackScreen({ packId }: { packId: string }) {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const { notice, show } = useNotice();
  const packs = useStickerStore((state) => state.packs);
  const addPack = useStickerStore((state) => state.addPack);
  const removePack = useStickerStore((state) => state.removePack);
  const favoriteStickers = useStickerStore((state) => state.favoriteStickers);
  const toggleFavorite = useStickerStore((state) => state.toggleFavorite);
  const addRecent = useStickerStore((state) => state.addRecent);
  const threads = useDmStore((state) => state.threads);

  const pack = STICKER_PACKS.find((item) => item.id === packId) ?? STICKER_PACKS[0];
  const stickers = STICKERS.filter((item) => item.packId === pack.id);
  const added = packs.includes(pack.id);

  const send = (stickerId: string, glyph: string) => {
    const thread = threads[0];
    if (!thread) {
      show('Open a chat first');
      return;
    }
    useDmStore.getState().send(thread.id, { kind: 'sticker', text: glyph });
    addRecent('sticker', stickerId);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    show('Sticker sent');
    go(`/direct/t/${thread.id}`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/direct/inbox')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {pack.name}
        </Text>
        <Pressable
          onPress={() => void Share.share({ message: `https://esogram.com/direct/stickers/pack/${pack.id}` })}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Share pack">
          <Ionicons name="share-outline" size={22} color={theme.text} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: safeBottom + 30 }}>
        <View style={styles.hero}>
          <View style={styles.cover}>
            <Text style={{ fontSize: 54 }}>{pack.cover}</Text>
          </View>
          <Text style={[styles.name, { color: theme.text }]}>{pack.name}</Text>
          <Text style={[styles.meta, { color: theme.textMuted }]}>
            {pack.creator} · {stickers.length} stickers
          </Text>
          <Pressable
            onPress={() => {
              if (added) {
                removePack(pack.id);
                show('Pack removed');
              } else {
                addPack(pack.id);
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                show('Pack added');
              }
            }}
            style={[styles.addButton, { backgroundColor: added ? theme.dmInput : theme.accent }]}
            accessibilityRole="button">
            <Text style={{ color: added ? theme.text : theme.onAccent, fontWeight: '700' }}>
              {added ? 'Added' : 'Add pack'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.grid}>
          {stickers.map((item) => {
            const favorite = favoriteStickers.includes(item.id);
            return (
              <Pressable
                key={item.id}
                onPress={() => send(item.id, item.glyph)}
                onLongPress={() => {
                  toggleFavorite('sticker', item.id);
                  show(favorite ? 'Removed from favorites' : 'Added to favorites');
                }}
                delayLongPress={320}
                style={styles.tile}
                accessibilityRole="button"
                accessibilityLabel={`${item.name} sticker`}>
                <Text style={styles.glyph}>{item.glyph}</Text>
                {favorite ? (
                  <Ionicons name="star" size={14} color={theme.accent} style={styles.star} />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  hero: { alignItems: 'center', paddingVertical: 18, gap: 6 },
  cover: { width: 96, height: 96, borderRadius: 22, backgroundColor: '#F5F5F5', alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 18, fontWeight: '700' },
  meta: { fontSize: 12 },
  addButton: { marginTop: 8, height: 40, minWidth: 120, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16 },
  tile: { width: '23%', aspectRatio: 1, borderRadius: 14, backgroundColor: '#F5F5F5', borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  glyph: { fontSize: 42 },
  star: { position: 'absolute', top: 5, right: 5 },
});
