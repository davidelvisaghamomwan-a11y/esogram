/**
 * Effect page — /reels/effects/:effectId
 *
 * Deep link: instaclone://reels/effects/glitter
 *            https://instaclone.app/reels/effects/glitter
 *
 * Shows who made the effect, how many reels use it and every reel that used it.
 * [Use effect] opens the reel camera with the effect's filter applied, so the
 * effect leads straight into a new reel.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useReelsStore } from '@/store/reelsStore';
import { effectById, formatCount, reelsUsingEffect, REEL_EFFECTS } from '@/lib/reels';
import { ReelGrid } from '@/components/reels/ReelGrid';
import { REEL_COLORS, ReelPage, ReelPageHeader } from '@/components/reels/ReelPage';
import { go } from '@/utils/navigation';

export default function ReelEffectScreen() {
  const { effectId: raw } = useLocalSearchParams<{ effectId?: string }>();
  const effectId = typeof raw === 'string' ? raw : 'glitter';
  const effect = effectById(effectId) ?? REEL_EFFECTS[0];

  const reels = useReelsStore((state) => state.reels);
  const status = useReelsStore((state) => state.status);
  const load = useReelsStore((state) => state.load);

  useEffect(() => {
    if (status === 'idle') void load();
  }, [status, load]);

  const matches = useMemo(() => reelsUsingEffect(reels, effect.id), [reels, effect.id]);
  const others = REEL_EFFECTS.filter((item) => item.id !== effect.id);

  return (
    <ReelPage>
      <ReelPageHeader
        title={effect.name}
        subtitle={`@${effect.creator}`}
        fallback="/reels"
      />

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={[styles.effectIcon, { backgroundColor: `${effect.tint}33` }]}>
            <Ionicons name={effect.icon as never} size={34} color={effect.tint} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{effect.name}</Text>
            <Pressable
              onPress={() => go(`/profile/${effect.creator}`)}
              accessibilityRole="button"
              accessibilityLabel={`Open ${effect.creator}`}>
              <Text style={styles.creator}>@{effect.creator}</Text>
            </Pressable>
            <Text style={styles.meta}>
              {formatCount(effect.uses)} videos · {matches.length} on Esogram
            </Text>
          </View>
        </View>

        <Text style={styles.description}>{effect.description}</Text>

        <Pressable
          onPress={() => go(`/create/reel?effectId=${effect.id}`)}
          style={styles.useButton}
          accessibilityRole="button"
          accessibilityLabel={`Use the ${effect.name} effect`}>
          <Ionicons name="camera" size={18} color="#FFFFFF" />
          <Text style={styles.useText}>Use effect</Text>
        </Pressable>

        <Text style={styles.section}>Reels using this effect</Text>
        <ReelGrid
          reels={matches}
          onPressReel={(reel) => go(`/reel/${reel.id}`)}
          emptyText="No reels use this effect yet. Record the first one."
        />

        <Text style={styles.section}>More effects</Text>
        <View style={styles.moreList}>
          {others.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => go(`/reels/effects/${item.id}`)}
              style={styles.moreRow}
              accessibilityRole="button"
              accessibilityLabel={`Open the ${item.name} effect`}>
              <View style={[styles.moreIcon, { backgroundColor: `${item.tint}33` }]}>
                <Ionicons name={item.icon as never} size={18} color={item.tint} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.moreName}>{item.name}</Text>
                <Text style={styles.moreMeta}>@{item.creator}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={REEL_COLORS.muted} />
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </ReelPage>
  );
}

const styles = StyleSheet.create({
  body: { paddingBottom: 40 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  effectIcon: {
    width: 76,
    height: 76,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { color: REEL_COLORS.text, fontSize: 18, fontWeight: '700' },
  creator: { color: REEL_COLORS.muted, fontSize: 13, marginTop: 3 },
  meta: { color: REEL_COLORS.muted, fontSize: 11, marginTop: 4 },
  description: {
    color: REEL_COLORS.muted,
    fontSize: 13,
    lineHeight: 19,
    paddingHorizontal: 16,
  },
  useButton: {
    margin: 16,
    minHeight: 46,
    borderRadius: 8,
    backgroundColor: REEL_COLORS.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  useText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  section: {
    color: REEL_COLORS.text,
    fontSize: 14,
    fontWeight: '700',
    paddingHorizontal: 16,
    marginTop: 22,
    marginBottom: 10,
  },
  moreList: { paddingHorizontal: 16 },
  moreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 58,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: REEL_COLORS.border,
  },
  moreIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreName: { color: REEL_COLORS.text, fontSize: 14, fontWeight: '600' },
  moreMeta: { color: REEL_COLORS.muted, fontSize: 11, marginTop: 2 },
});
