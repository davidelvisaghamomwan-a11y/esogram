/**
 * Story insights — /story/:storyId/insights
 * Deep links: instaclone://story/123/insights and
 *             https://instaclone.app/story/123/insights
 *
 * Owner only: a 403 shows the locked card, never a metric.
 *
 * The numbers come from `store/storyViewersStore.ts`, which builds them from
 * the same viewer rows the sheet shows, so "Total views" here equals the count
 * behind the eye icon. Cards follow Instagram's order: views, likes, replies,
 * shares, profile visits, follows, link clicks, exits.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/Avatar';
import { StoryViewersLocked } from '@/components/story/StoryViewersSheet';
import { useProfileStore } from '@/store/profileStore';
import { useStoryStore } from '@/store/storyStore';
import { useStoryViewersStore } from '@/store/storyViewersStore';
import { go, goBack } from '@/utils/navigation';

const C = {
  background: '#FFFFFF',
  text: '#000000',
  secondary: '#737373',
  border: '#DBDBDB',
  blue: '#0095F6',
  heart: '#FF3040',
  track: '#EFEFEF',
} as const;

export default function StoryInsightsScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ username?: string; storyId?: string }>();
  const raw = typeof params.username === 'string' ? params.username : typeof params.storyId === 'string' ? params.storyId : '';
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);

  const story = useStoryStore((state) => {
    const byId = state.storyById(raw);
    return byId ?? state.stories[raw]?.[0] ?? null;
  });

  const ensure = useStoryViewersStore((state) => state.ensure);
  const insightsOf = useStoryViewersStore((state) => state.insights);
  // Subscribe to the rows, so building them on mount re-renders this screen.
  const rows = useStoryViewersStore((state) => (story ? state.viewers[story.id] : undefined));

  useEffect(() => {
    if (story && story.username === me) ensure(story.id);
  }, [ensure, me, story]);

  const close = () => goBack(story ? `/story/${story.id}` : '/home');

  // The `rows` subscription above re-renders this screen after `ensure()`
  // builds the list, so the cards are never built from an empty store.
  const data = story && story.username === me && rows ? insightsOf(story.id) : null;

  if (!story) return <StoryViewersLocked onClose={() => go('/home')} />;
  // Privacy: insights are owner-only, like the viewer list itself.
  if (story.username !== me) return <StoryViewersLocked onClose={close} />;

  if (!data) {
    return (
      <View style={[styles.screen, styles.loading]}>
        <Text style={styles.emptyText}>Building insights…</Text>
      </View>
    );
  }

  const cards = [
    { label: 'Total Views', value: data.views, icon: 'eye' as const },
    { label: 'Likes', value: data.likes, icon: 'heart' as const },
    { label: 'Replies', value: data.replies, icon: 'chatbubble' as const },
    { label: 'Shares', value: data.shares, icon: 'paper-plane' as const },
    { label: 'Profile Visits', value: data.profileVisits, icon: 'person' as const },
    { label: 'Follows from Story', value: data.follows, icon: 'person-add' as const },
    { label: 'Link Clicks', value: data.linkClicks, icon: 'link' as const },
    { label: 'Exits', value: data.exits, icon: 'exit' as const },
  ];
  const peak = Math.max(...data.hourly.map((bar) => bar.views), 1);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={close} hitSlop={10} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={C.text} />
        </Pressable>
        <Text style={styles.title}>Story insights</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
        <View style={styles.hero}>
          {story.image ? (
            <Image source={{ uri: story.image }} style={styles.thumb} contentFit="cover" />
          ) : (
            <View style={[styles.thumb, styles.thumbFallback]}>
              <Ionicons name="image" size={22} color={C.secondary} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>Your story</Text>
            <Text style={styles.heroMeta}>
              {new Date(story.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} •{' '}
              {data.views} views
            </Text>
          </View>
          <Pressable onPress={() => go(`/story/${story.id}/viewers`)} accessibilityLabel="Open viewers" hitSlop={8}>
            <Ionicons name="eye-outline" size={20} color={C.secondary} />
          </Pressable>
        </View>

        <View style={styles.grid}>
          {cards.map((card) => (
            <View key={card.label} style={styles.card}>
              <Ionicons name={card.icon} size={15} color={C.secondary} />
              <Text style={styles.cardValue}>{card.value}</Text>
              <Text style={styles.cardLabel}>{card.label}</Text>
            </View>
          ))}
        </View>

        <Text style={styles.sectionTitle}>Views over time</Text>
        <View style={styles.chart}>
          {data.hourly.map((bar) => (
            <View key={bar.hour} style={styles.barColumn}>
              <Text style={styles.barValue}>{bar.views}</Text>
              <View style={[styles.bar, { height: Math.max(4, (bar.views / peak) * 90) }]} />
              <Text style={styles.barLabel}>{bar.hour}</Text>
            </View>
          ))}
        </View>

        <Text style={styles.sectionTitle}>Demographics</Text>
        <View style={styles.cardBlock}>
          <Text style={styles.blockTitle}>Audience</Text>
          <Progress label={`Followers ${data.followerShare}%`} value={data.followerShare} />
          <Progress label={`Non-followers ${data.nonFollowerShare}%`} value={data.nonFollowerShare} />
          <View style={styles.spacer} />
          <Text style={styles.blockTitle}>Top locations</Text>
          {data.locations.map((row) => (
            <View key={row.city} style={styles.lineRow}>
              <Text style={styles.lineLabel}>{row.city}</Text>
              <Text style={styles.lineValue}>{row.share}%</Text>
            </View>
          ))}
          <View style={styles.spacer} />
          <Text style={styles.blockTitle}>Age</Text>
          {data.ages.map((row) => (
            <Progress key={row.range} label={row.range} value={row.share} />
          ))}
        </View>

        <Text style={styles.sectionTitle}>Top viewers</Text>
        <View style={styles.cardBlock}>
          {data.topViewers.length ? (
            data.topViewers.map((row) => (
              <Pressable
                key={row.id}
                onPress={() => go(`/profile/${row.username}`)}
                style={styles.personRow}
                accessibilityRole="button"
                accessibilityLabel={`Open ${row.username}`}
              >
                <Avatar source={users[row.username]?.avatar} name={row.username} size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.personName}>{row.username}</Text>
                  <Text style={styles.personMeta}>Watched all your stories this week</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={C.secondary} />
              </Pressable>
            ))
          ) : (
            <Text style={styles.emptyText}>No viewers yet this week.</Text>
          )}
        </View>

        <Pressable
          onPress={() => go('/create/promote')}
          style={styles.primaryButton}
          accessibilityRole="button"
          accessibilityLabel="Promote story"
        >
          <Ionicons name="megaphone-outline" size={17} color="#FFFFFF" />
          <Text style={styles.primaryText}>Promote Story</Text>
        </Pressable>
        <Pressable
          onPress={() => go('/profile/highlight/create')}
          style={styles.secondaryButton}
          accessibilityRole="button"
          accessibilityLabel="Add to highlight"
        >
          <Ionicons name="add-circle-outline" size={17} color={C.text} />
          <Text style={styles.secondaryText}>Add to Highlight</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function Progress({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.progressRow}>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${Math.min(100, Math.max(0, value))}%` }]} />
      </View>
      <Text style={styles.progressLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  loading: { alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  title: { fontSize: 16, fontWeight: '700', color: C.text },
  content: { paddingHorizontal: 14, gap: 16, width: '100%', maxWidth: 600, alignSelf: 'center' },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 46, height: 62, borderRadius: 8, backgroundColor: C.track },
  thumbFallback: { alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontSize: 15, fontWeight: '700', color: C.text },
  heroMeta: { fontSize: 12, color: C.secondary, marginTop: 3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: {
    width: '31%',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 9,
    gap: 3,
  },
  cardValue: { fontSize: 18, fontWeight: '700', color: C.text },
  cardLabel: { fontSize: 10, color: C.secondary, lineHeight: 13 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: C.text },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 140, paddingTop: 10 },
  barColumn: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 3 },
  barValue: { fontSize: 8, color: C.secondary },
  bar: { width: '70%', backgroundColor: C.blue, borderRadius: 3 },
  barLabel: { fontSize: 8, color: C.secondary },
  cardBlock: { borderWidth: StyleSheet.hairlineWidth, borderColor: C.border, borderRadius: 12, padding: 12, gap: 8 },
  blockTitle: { fontSize: 13, fontWeight: '600', color: C.text },
  spacer: { height: 4 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  progressTrack: { flex: 1, height: 7, borderRadius: 4, backgroundColor: C.track, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4, backgroundColor: C.blue },
  progressLabel: { fontSize: 11, color: C.secondary, minWidth: 90, textAlign: 'right' },
  lineRow: { flexDirection: 'row', justifyContent: 'space-between' },
  lineLabel: { fontSize: 12, color: C.text },
  lineValue: { fontSize: 12, color: C.secondary },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  personName: { fontSize: 13, fontWeight: '700', color: C.text },
  personMeta: { fontSize: 11, color: C.secondary, marginTop: 1 },
  emptyText: { fontSize: 12, color: C.secondary },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: C.blue,
    borderRadius: 10,
    paddingVertical: 12,
  },
  primaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: C.track,
    borderRadius: 10,
    paddingVertical: 12,
  },
  secondaryText: { color: C.text, fontSize: 14, fontWeight: '700' },
});
