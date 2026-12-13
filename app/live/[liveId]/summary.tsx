/**
 * Live Ended summary — /live/[liveId]/summary
 *
 * The screen a host sees when the broadcast stops. The room sends them here
 * (`app/live.jsx` → `router.replace`), so this is the end of a real Live, not a
 * mock room.
 *
 *   check + Live Ended
 *   photo with the pink-to-purple ring, @host
 *   You earned $X
 *   Duration · Viewers · Gifts · Earnings
 *   Top gifters (three, by gift count)  → their profile
 *   Save Replay · Share · Done
 *
 * Numbers come from the Worker: `GET /api/live/:id/summary` for the totals and
 * `GET /api/live/:id/gifts/leaderboard` for the gifters. Save Replay asks the
 * Worker to keep the recording; Share sends a text card; Done goes home.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Notice, useNotice } from '@/components/profile/ui';
import {
  apiRequest,
  fetchLiveGiftLeaderboard,
  saveLiveReplay,
  type LiveGiftLeaderboardEntry,
  type LiveHistoryEntry,
} from '@/lib/api';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { COIN_VALUE_USD, RECEIVER_SHARE } from '@/data/mockGifts';
import { useAdStore } from '@/store/adStore';
import { useProfileStore } from '@/store/profileStore';
import { useTopGifterStore } from '@/store/topGifterStore';
import { shareLiveLink } from '@/utils/liveDeepLink';
import { go, goReplace } from '@/utils/navigation';

const TOP_GIFTERS = 3;

export default function LiveSummaryScreen() {
  const { liveId } = useLocalSearchParams<{ liveId: string }>();
  const theme = useTheme();
  const layout = useLayout();
  const { notice, show } = useNotice();
  const me = useProfileStore((state) => state.me);
  const myAvatar = useProfileStore((state) => state.users[state.me]?.avatar ?? '');

  const [entry, setEntry] = useState<LiveHistoryEntry | null>(null);
  const [gifters, setGifters] = useState<LiveGiftLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(
    async (active: () => boolean = () => true) => {
      setLoading(true);
      setLoadError(false);
      try {
        const [summary, leaderboard] = await Promise.all([
          apiRequest<{ summary: LiveHistoryEntry }>(
            `/api/live/${encodeURIComponent(liveId)}/summary`
          ),
          fetchLiveGiftLeaderboard(liveId).catch(() => [] as LiveGiftLeaderboardEntry[]),
        ]);
        if (!active()) return;
        setEntry(summary.summary);
        // The summary counts gifts, so the top three are ranked by gift count.
        const top = [...leaderboard]
          .sort((left, right) => right.gifts_count - left.gifts_count)
          .slice(0, TOP_GIFTERS);
        setGifters(top);
        if (top[0]?.username && me) {
          // The winner keeps the crown on their profile for 24 hours.
          useTopGifterStore.getState().award(top[0].username, me);
        }
      } catch {
        if (active()) {
          setEntry(null);
          setLoadError(true);
        }
      } finally {
        if (active()) setLoading(false);
      }
    },
    [liveId, me]
  );

  useEffect(() => {
    let active = true;
    void load(() => active);
    return () => {
      active = false;
    };
  }, [load]);

  // The ad break belongs after the broadcast, never during it.
  useEffect(() => {
    useAdStore.getState().showInterstitial('live_end');
  }, []);

  const earningsUSD = (entry?.gifts_coins ?? 0) * RECEIVER_SHARE * COIN_VALUE_USD;
  const hostAvatar = myAvatar || `https://picsum.photos/seed/${encodeURIComponent(me)}/160/160`;

  const saveReplay = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await saveLiveReplay(liveId);
      setSaved(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      show('Replay saved to your profile');
      await load();
    } catch (error) {
      show(
        error instanceof Error
          ? error.message
          : 'Replay is still processing. Try again shortly.'
      );
    } finally {
      setSaving(false);
    }
  };

  const shareSummary = async () => {
    const url = shareLiveLink(liveId);
    const message = `Live Ended · I earned ${money(earningsUSD)} with ${formatViewers(
      entry?.viewers_count ?? 0
    )} viewers on Esogram · ${url}`;
    try {
      await Share.share({ message, url });
    } catch {
      show('Could not open the share sheet.');
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
      {loading ? (
        <View style={styles.centre}>
          <ActivityIndicator color={theme.accent} />
        </View>
      ) : loadError ? (
        <View style={styles.centre}>
          <Ionicons name="cloud-offline-outline" size={34} color={theme.textMuted} />
          <Text style={[styles.errorTitle, { color: theme.text }]}>Live insights are not ready</Text>
          <Text style={[styles.errorText, { color: theme.textMuted }]}>
            The recording is still processing. Try again in a moment.
          </Text>
          <Pressable
            onPress={() => void load()}
            style={[styles.retry, { backgroundColor: theme.accent }]}
            accessibilityRole="button"
            accessibilityLabel="Retry">
            <Text style={[styles.retryText, { color: theme.onAccent }]}>Retry</Text>
          </Pressable>
          <Pressable
            onPress={() => goReplace('/home')}
            style={styles.ghost}
            accessibilityRole="button"
            accessibilityLabel="Done">
            <Text style={[styles.ghostText, { color: theme.textMuted }]}>Done</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <ScrollView
            contentContainerStyle={[styles.scroll, { paddingHorizontal: layout.gutter }]}
            showsVerticalScrollIndicator={false}>
            <View style={styles.titleRow}>
              <Ionicons name="checkmark-circle" size={26} color={theme.textMuted} />
              <Text style={[styles.title, { color: theme.text }]}>Live Ended</Text>
            </View>

            {/* No gradient library: a pink disc with a purple half over it. */}
            <View style={styles.ring}>
              <View style={[styles.ringBase, { backgroundColor: theme.aiGradientEnd }]} />
              <View style={[styles.ringTint, { backgroundColor: theme.ai }]} />
              <View style={[styles.ringInner, { backgroundColor: theme.background }]}>
                <Image source={{ uri: hostAvatar }} style={styles.avatar} />
              </View>
            </View>
            <Text style={[styles.handle, { color: theme.textMuted }]}>@{me}</Text>
            <Text style={[styles.earned, { color: theme.text }]}>You earned {money(earningsUSD)}</Text>

            <View style={styles.grid}>
              <SummaryCard
                icon="time-outline"
                label="Duration"
                value={summaryDuration(entry?.duration_seconds ?? 0)}
              />
              <SummaryCard
                icon="eye-outline"
                label="Viewers"
                value={formatViewers(entry?.viewers_count ?? 0)}
              />
              <SummaryCard icon="people-outline" label="Peak viewers" value={formatViewers(entry?.peak_viewers ?? 0)} />
              <SummaryCard icon="chatbubble-outline" label="Comments" value={`${entry?.comments_count ?? 0}`} />
              <SummaryCard icon="gift-outline" label="Gifts" value={`${entry?.gifts_count ?? 0}`} />
              <SummaryCard icon="cash-outline" label="Earnings" value={money(earningsUSD)} />
            </View>

            <Text style={[styles.section, { color: theme.text }]}>Top gifters</Text>
            {gifters.length === 0 ? (
              <Text style={[styles.empty, { color: theme.textMuted }]}>No gifts this time.</Text>
            ) : (
              gifters.map((row) => (
                <Pressable
                  key={row.user_id}
                  onPress={() => go(`/profile/${encodeURIComponent(row.username)}`)}
                  style={styles.gifterRow}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${row.username}`}>
                  <Image
                    source={{
                      uri:
                        row.avatar_url ||
                        `https://i.pravatar.cc/104?u=${encodeURIComponent(row.username)}`,
                    }}
                    style={styles.gifterAvatar}
                  />
                  <Text style={[styles.gifterName, { color: theme.text }]} numberOfLines={1}>
                    {row.username}
                  </Text>
                  <Ionicons name="gift" size={18} color={theme.heartAccent} />
                  <Text style={[styles.gifterCount, { color: theme.text }]}>
                    {row.gifts_count}
                  </Text>
                </Pressable>
              ))
            )}
          </ScrollView>

          <View
            style={[
              styles.footer,
              {
                borderTopColor: theme.border,
                paddingBottom: layout.safeBottom + 12,
                backgroundColor: theme.background,
              },
            ]}>
            <Pressable
              onPress={() => void saveReplay()}
              disabled={saving}
              style={[
                styles.outlineButton,
                { backgroundColor: theme.elevated, borderColor: theme.border },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Save replay">
              <Ionicons name="download-outline" size={18} color={theme.text} />
              <Text
                style={[styles.outlineText, { color: theme.text }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}>
                {saved ? 'Saved' : saving ? 'Saving…' : 'Save Replay'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void shareSummary()}
              style={[
                styles.outlineButton,
                { backgroundColor: theme.elevated, borderColor: theme.border },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Share live summary">
              <Ionicons name="share-outline" size={18} color={theme.text} />
              <Text style={[styles.outlineText, { color: theme.text }]} numberOfLines={1}>
                Share
              </Text>
            </Pressable>
            <Pressable
              onPress={() => goReplace('/home')}
              style={[styles.doneButton, { backgroundColor: theme.text }]}
              accessibilityRole="button"
              accessibilityLabel="Done">
              <Text style={[styles.doneText, { color: theme.background }]}>Done</Text>
            </Pressable>
          </View>
        </>
      )}

      <Notice message={notice} />
    </SafeAreaView>
  );
}

/** One of the four summary cards: icon, grey label, bold value. */
function SummaryCard({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      <Ionicons name={icon} size={22} color={theme.text} />
      <View style={styles.cardText}>
        <Text style={[styles.cardLabel, { color: theme.textMuted }]}>{label}</Text>
        <Text style={[styles.cardValue, { color: theme.text }]}>{value}</Text>
      </View>
    </View>
  );
}

/** 2700 -> "45 min"; 4800 -> "1h 20m". */
function summaryDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  if (safe < 3600) return `${Math.max(1, Math.round(safe / 60))} min`;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.round((safe % 3600) / 60);
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

/** 250 -> "$250"; 1.34 -> "$1.34". */
function money(usd: number): string {
  const rounded = Math.round((Number.isFinite(usd) ? usd : 0) * 100) / 100;
  return rounded % 1 === 0 ? `$${rounded}` : `$${rounded.toFixed(2)}`;
}

/** 12400 -> "12.4K". */
function formatViewers(value: number): string {
  if (value < 1000) return String(value);
  const short = Math.round(value / 100) / 10;
  return `${short}K`;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 28 },
  errorTitle: { fontSize: 18, fontWeight: '800', textAlign: 'center' },
  errorText: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  retry: {
    minHeight: 46,
    minWidth: 160,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  retryText: { fontSize: 16, fontWeight: '700' },
  ghost: { minHeight: 44, minWidth: 120, alignItems: 'center', justifyContent: 'center' },
  ghostText: { fontSize: 15, fontWeight: '600' },

  scroll: { paddingTop: 18, paddingBottom: 24, width: '100%', maxWidth: 600, alignSelf: 'center' },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingBottom: 14,
  },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.3 },
  ring: { alignSelf: 'center', width: 122, height: 122, borderRadius: 61, overflow: 'hidden' },
  ringBase: { ...StyleSheet.absoluteFillObject },
  ringTint: { position: 'absolute', top: -20, bottom: -20, right: -20, width: '62%' },
  ringInner: { position: 'absolute', top: 4, left: 4, right: 4, bottom: 4, borderRadius: 57 },
  avatar: { width: '100%', height: '100%', borderRadius: 57 },
  handle: { fontSize: 14, textAlign: 'center', paddingTop: 10 },
  earned: { fontSize: 26, fontWeight: '800', textAlign: 'center', paddingTop: 10 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingTop: 16 },
  card: {
    flexGrow: 1,
    flexBasis: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 16,
    minHeight: 84,
  },
  cardText: { flex: 1, gap: 2 },
  cardLabel: { fontSize: 14 },
  cardValue: { fontSize: 20, fontWeight: '800' },

  section: { fontSize: 22, fontWeight: '800', paddingTop: 20, paddingBottom: 4 },
  empty: { fontSize: 14, paddingVertical: 20 },
  gifterRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64 },
  gifterAvatar: { width: 52, height: 52, borderRadius: 26 },
  gifterName: { flex: 1, fontSize: 18, fontWeight: '700' },
  gifterCount: { fontSize: 18, fontWeight: '700', minWidth: 28, textAlign: 'right' },

  footer: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
  },
  outlineButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 48,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
  },
  outlineText: { fontSize: 17, fontWeight: '700', flexShrink: 1 },
  doneButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: 10,
  },
  doneText: { fontSize: 17, fontWeight: '700' },
});
