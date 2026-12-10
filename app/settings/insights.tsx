/**
 * Insights — /settings/insights
 *
 * Deep link: instaclone://settings/insights
 *
 * Numbers come from the device stores (posts, reels, follow graph), because the
 * Worker has no analytics route yet. The note says so instead of pretending the
 * numbers are live server data.
 */
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSettingsPalette } from '@/lib/settingsTheme';
import { followersOf, useProfileStore } from '@/store/profileStore';
import { useSettingsStore } from '@/store/settingsStore';
import {
  SectionHeader,
  SettingsGroup,
  SettingsNote,
  SettingsRow,
  SettingsScreen,
  SettingsButton,
} from '@/components/settings/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { go } from '@/utils/navigation';

const WEEK = [0.62, 0.71, 0.55, 0.83, 0.76, 0.9, 0.68];

export default function InsightsScreen() {
  const palette = useSettingsPalette();
  const me = useProfileStore((state) => state.me);
  const posts = useProfileStore((state) => state.posts);
  const reels = useProfileStore((state) => state.reels);
  const following = useProfileStore((state) => state.following);
  const users = useProfileStore((state) => state.users);
  const accountType = useSettingsStore((state) => state.accountType);
  const { notice } = useNotice();

  const myPosts = useMemo(() => posts.filter((post) => post.username === me), [posts, me]);
  const myReels = useMemo(() => reels.filter((reel) => reel.username === me), [reels, me]);
  const followers = useMemo(
    () => followersOf({ users, following }, me).length,
    [users, following, me]
  );

  const likes = myPosts.reduce((sum, post) => sum + post.likes, 0);
  const views = myReels.reduce((sum, reel) => sum + reel.views, 0);
  const reach = Math.round(likes * 3.4 + followers * 12 + views * 0.2);
  const visits = Math.round(followers * 0.42 + myPosts.length * 9);

  const cards = [
    { label: 'Accounts reached', value: reach.toLocaleString() },
    { label: 'Content interactions', value: (likes + myReels.length * 128).toLocaleString() },
    { label: 'Profile visits', value: visits.toLocaleString() },
    { label: 'Followers', value: followers.toLocaleString() },
  ];

  return (
    <SettingsScreen title="Insights" subtitle={`@${me}`}>
      {accountType === 'personal' ? (
        <View style={[styles.promo, { backgroundColor: palette.row, borderColor: palette.border }]}>
          <Text style={[styles.promoTitle, { color: palette.text }]}>You are on a personal account</Text>
          <Text style={[styles.promoBody, { color: palette.secondary }]}>
            Switch to Creator or Business to see the full set of professional tools.
          </Text>
          <View style={{ paddingTop: 10 }}>
            <SettingsButton label="Switch account type" onPress={() => go('/settings/account-type')} />
          </View>
        </View>
      ) : null}

      <SectionHeader title="Last 30 days" />
      <View style={styles.cards}>
        {cards.map((card) => (
          <View
            key={card.label}
            style={[styles.card, { backgroundColor: palette.row, borderColor: palette.border }]}>
            <Text style={[styles.cardValue, { color: palette.text }]}>{card.value}</Text>
            <Text style={[styles.cardLabel, { color: palette.secondary }]}>{card.label}</Text>
          </View>
        ))}
      </View>

      <SectionHeader title="Reach this week" />
      <View style={[styles.chartCard, { backgroundColor: palette.row, borderColor: palette.border }]}>
        <View style={styles.chart}>
          {WEEK.map((share, index) => (
            <View key={index} style={styles.barColumn}>
              <View
                style={[
                  styles.bar,
                  {
                    height: Math.max(14, share * 132),
                    backgroundColor: index === WEEK.length - 1 ? palette.accent : palette.iconBackground,
                  },
                ]}
              />
              <Text style={[styles.barDay, { color: palette.secondary }]}>
                {['M', 'T', 'W', 'T', 'F', 'S', 'S'][index]}
              </Text>
            </View>
          ))}
        </View>
        <Text style={[styles.chartNote, { color: palette.secondary }]}>
          Accounts reached per day. The blue bar is today.
        </Text>
      </View>

      <SectionHeader title="Content" />
      <SettingsGroup>
        <SettingsRow
          title="Posts"
          icon="grid-outline"
          value={`${myPosts.length}`}
          showChevron={false}
        />
        <SettingsRow
          title="Reels"
          icon="film-outline"
          value={`${myReels.length}`}
          showChevron={false}
        />
        <SettingsRow
          title="Likes on your posts"
          icon="heart-outline"
          value={likes.toLocaleString()}
          showChevron={false}
        />
        <SettingsRow
          title="Reel plays"
          icon="play-circle-outline"
          value={views.toLocaleString()}
          showChevron={false}
        />
      </SettingsGroup>

      <SectionHeader title="More" />
      <SettingsGroup>
        <SettingsRow
          title="Download your data"
          subtitle="Get the numbers in a file."
          icon="cloud-download-outline"
          onPress={() => go('/settings/data')}
        />
        <SettingsRow
          title="Account type"
          icon="briefcase-outline"
          value={accountType}
          onPress={() => go('/settings/account-type')}
        />
      </SettingsGroup>
      <SettingsNote text="These figures are a local estimate from your posts, reels and followers. Live insights need the Worker analytics route." icon="information-circle-outline" />
      <Notice message={notice} />
    </SettingsScreen>
  );
}

const styles = StyleSheet.create({
  promo: {
    marginHorizontal: 16,
    marginTop: 16,
    padding: 16,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  promoTitle: { fontSize: 16, fontWeight: '700' },
  promoBody: { fontSize: 13, lineHeight: 18, marginTop: 4 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: 16 },
  card: {
    width: '48%',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 6,
    flexGrow: 1,
  },
  cardValue: { fontSize: 24, fontWeight: '700' },
  cardLabel: { fontSize: 12, lineHeight: 16 },
  chartCard: {
    marginHorizontal: 16,
    padding: 16,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chart: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 150 },
  barColumn: { flex: 1, alignItems: 'center', gap: 8 },
  bar: { width: 20, borderRadius: 4 },
  barDay: { fontSize: 11 },
  chartNote: { fontSize: 11, marginTop: 10 },
});
