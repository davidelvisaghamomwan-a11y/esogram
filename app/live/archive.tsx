/**
 * Live archive and insights — /live/archive
 *
 * Deep link: esogram://live/archive
 *
 * Top: the insights across every past live (total views, best peak, comments,
 * gifts earned, new followers). Below: one row per live with its thumbnail,
 * date, views and length, and three actions:
 *
 *   Share as Reel  creates a replay reel and opens it (`/reel/:id`)
 *   Download       copies a summary and opens the share sheet
 *   Delete         confirms, then removes the row (DELETE /live/:id)
 *
 * The rows come from `liveStore.archive`, which a finished live adds to, so a
 * stream you end appears here at once.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Image, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { confirm } from '@/utils/confirm';
import {
  LIVE,
  formatLiveDuration,
  formatViewers,
  type LiveArchiveItem,
} from '@/lib/mockLive';
import { useLiveStore } from '@/store/liveStore';
import { useProfileStore } from '@/store/profileStore';
import { guardRestrictedAction } from '@/lib/restrictedActions';
import { Notice, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

export default function LiveArchiveScreen() {
  const archive = useLiveStore((state) => state.archive);
  const deleteArchive = useLiveStore((state) => state.deleteArchive);
  const attachReel = useLiveStore((state) => state.attachReel);
  const addReel = useProfileStore((state) => state.addReel);
  const { notice, show } = useNotice();
  const [busyId, setBusyId] = useState<string | null>(null);

  const insights = archive.reduce(
    (sum, item) => ({
      views: sum.views + item.views,
      peak: Math.max(sum.peak, item.peakViewers),
      comments: sum.comments + item.comments,
      gifts: sum.gifts + item.giftsEarned,
      followers: sum.followers + item.newFollowers,
    }),
    { views: 0, peak: 0, comments: 0, gifts: 0, followers: 0 }
  );

  const asReel = (item: LiveArchiveItem) => {
    if (!guardRestrictedAction('post')) return;
    if (item.reelId) {
      go(`/reel/${item.reelId}`);
      return;
    }
    const reelId = addReel(item.thumbnail, `${item.title} · Live replay`, {
      tagged: [],
    });
    attachReel(item.id, reelId);
    show('Replay saved as a reel');
    go(`/reel/${reelId}`);
  };

  const download = async (item: LiveArchiveItem) => {
    setBusyId(item.id);
    const summary = [
      `Instagram live: ${item.title}`,
      `Ended: ${new Date(item.endedAt).toLocaleString()}`,
      `Length: ${formatLiveDuration(item.durationSec)}`,
      `Views: ${item.views} · Peak: ${item.peakViewers}`,
      `Comments: ${item.comments} · Gifts: $${item.giftsEarned}`,
    ].join('\n');
    await Clipboard.setStringAsync(summary);
    setBusyId(null);
    try {
      await Share.share({ message: summary, title: item.title });
    } catch {
      show('Summary copied. Paste it where you want it.');
    }
  };

  const remove = async (item: LiveArchiveItem) => {
    const ok = await confirm({
      title: 'Delete this live?',
      message: 'The replay, its comments and its insights are removed for good.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    deleteArchive(item.id);
    show('Live deleted');
  };

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable
            onPress={() => goBack('/live/go')}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={24} color={LIVE.text} />
          </Pressable>
          <View style={styles.headerCenter}>
            <Text style={styles.title}>Live archive</Text>
            <Text style={styles.subtitle}>{archive.length} past lives</Text>
          </View>
          <Pressable
            onPress={() => go('/live/schedule')}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Schedule a live">
            <Ionicons name="calendar-outline" size={21} color={LIVE.text} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.section}>Insights</Text>
          <View style={styles.insightGrid}>
            <Insight label="Total views" value={formatViewers(insights.views)} icon="eye-outline" />
            <Insight label="Peak viewers" value={formatViewers(insights.peak)} icon="trending-up-outline" />
            <Insight label="Comments" value={formatViewers(insights.comments)} icon="chatbubble-outline" />
            <Insight label="Gifts earned" value={`$${insights.gifts}`} icon="gift-outline" />
            <Insight label="New followers" value={`+${formatViewers(insights.followers)}`} icon="person-add-outline" />
            <Insight label="Lives" value={`${archive.length}`} icon="videocam-outline" />
          </View>

          <Text style={styles.section}>Past lives</Text>
          {archive.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="videocam-off-outline" size={30} color={LIVE.muted} />
              <Text style={styles.emptyText}>No past lives. Start one from Go live.</Text>
            </View>
          ) : (
            archive.map((item) => (
              <View key={item.id} style={styles.card}>
                <Pressable
                  onPress={() => (item.reelId ? go(`/reel/${item.reelId}`) : asReel(item))}
                  style={styles.cardTop}
                  accessibilityRole="button"
                  accessibilityLabel={`Open replay of ${item.title}`}>
                  <Image source={{ uri: item.thumbnail }} style={styles.thumb} />
                  <View style={styles.cardBody}>
                    <Text style={styles.cardTitle} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <Text style={styles.cardMeta}>
                      {new Date(item.endedAt).toLocaleDateString([], {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </Text>
                    <View style={styles.metaRow}>
                      <Ionicons name="eye-outline" size={13} color={LIVE.muted} />
                      <Text style={styles.metaText}>{formatViewers(item.views)}</Text>
                      <Ionicons name="time-outline" size={13} color={LIVE.muted} />
                      <Text style={styles.metaText}>{formatLiveDuration(item.durationSec)}</Text>
                    </View>
                    <Text style={styles.cardMoney}>{item.giftsEarned} coins in gifts</Text>
                    {item.topGifters?.[0] ? (
                      <Text style={styles.cardTopGifter} numberOfLines={1}>
                        👑 Top gifter @{item.topGifters[0].username} ·{' '}
                        {item.topGifters[0].coins.toLocaleString('en-US')} coins
                      </Text>
                    ) : null}
                  </View>
                </Pressable>

                <View style={styles.actions}>
                  <Action
                    icon="film-outline"
                    label={item.reelId ? 'Open reel' : 'Share as Reel'}
                    onPress={() => asReel(item)}
                  />
                  <Action
                    icon="download-outline"
                    label={busyId === item.id ? 'Working…' : 'Download'}
                    onPress={() => void download(item)}
                  />
                  <Action
                    icon="trash-outline"
                    label="Delete"
                    destructive
                    onPress={() => void remove(item)}
                  />
                </View>
              </View>
            ))
          )}
        </ScrollView>
      </SafeAreaView>
      <Notice message={notice} />
    </View>
  );
}

function Insight({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <View style={styles.insight}>
      <Ionicons name={icon} size={17} color={LIVE.muted} />
      <Text style={styles.insightValue}>{value}</Text>
      <Text style={styles.insightLabel}>{label}</Text>
    </View>
  );
}

function Action({
  icon,
  label,
  onPress,
  destructive = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  destructive?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.actionButton}>
      <Ionicons name={icon} size={16} color={destructive ? LIVE.red : LIVE.text} />
      <Text style={[styles.actionLabel, destructive ? styles.actionDanger : null]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: LIVE.background },
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: LIVE.border,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerCenter: { flex: 1, alignItems: 'center' },
  title: { color: LIVE.text, fontSize: 17, fontWeight: '700' },
  subtitle: { color: LIVE.muted, fontSize: 11, marginTop: 1 },
  content: { padding: 16, paddingBottom: 40, gap: 10 },
  section: { color: LIVE.text, fontSize: 13, fontWeight: '700', marginTop: 10 },
  insightGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  insight: {
    width: '31%',
    flexGrow: 1,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LIVE.border,
    padding: 12,
    gap: 2,
  },
  insightValue: { color: LIVE.text, fontSize: 18, fontWeight: '800', marginTop: 4 },
  insightLabel: { color: LIVE.muted, fontSize: 11 },
  card: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LIVE.border,
    overflow: 'hidden',
  },
  cardTop: { flexDirection: 'row', gap: 12, padding: 10 },
  thumb: { width: 76, height: 106, borderRadius: 8, backgroundColor: '#1C1C1C' },
  cardBody: { flex: 1, justifyContent: 'center', gap: 3 },
  cardTitle: { color: LIVE.text, fontSize: 14, fontWeight: '700' },
  cardMeta: { color: LIVE.muted, fontSize: 12 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  metaText: { color: LIVE.muted, fontSize: 12, marginRight: 6 },
  cardMoney: { color: LIVE.green, fontSize: 12, fontWeight: '600', marginTop: 2 },
  cardTopGifter: { color: LIVE.gold, fontSize: 12, fontWeight: '600', marginTop: 2 },
  actions: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: LIVE.border,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 44,
    paddingHorizontal: 4,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: LIVE.border,
  },
  actionLabel: { color: LIVE.text, fontSize: 11, fontWeight: '600' },
  actionDanger: { color: LIVE.red },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 36 },
  emptyText: { color: LIVE.muted, fontSize: 13 },
});
