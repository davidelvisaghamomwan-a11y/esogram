/**
 * Following categories — /profile/:username/following/categories
 *
 * Deep link: instaclone://profile/alex_travels/following/categories
 *
 * The explanation page behind the chips on the Following list. Each card
 * opens the list with that category selected. Only the owner sees it, because
 * the categories describe the owner's feed and interactions.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  FOLLOW_CATEGORIES,
  compactFollowCount,
  matchesFollowCategory,
  toFollowUser,
  type FollowCategory,
} from '@/data/mockFollowers';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { usePrivateStore } from '@/store/privateStore';
import { useSettingsStore } from '@/store/settingsStore';
import { ScreenHeader } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

export default function FollowingCategoriesScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ username?: string }>();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const following = useProfileStore((state) => state.following);
  const requested = usePrivateStore((state) => state.requested);
  const closeFriends = useSettingsStore((state) => state.closeFriends);

  const username =
    typeof params.username === 'string' && params.username ? params.username : me;
  const isMe = username === me;

  const rows = isMe
    ? (following[me] ?? [])
        .filter((handle) => users[handle])
        .map((handle) =>
          toFollowUser({
            user: users[handle],
            me,
            following,
            requested,
            closeFriends,
          })
        )
    : [];

  const counts = new Map<FollowCategory, number>();
  for (const category of FOLLOW_CATEGORIES) {
    counts.set(category.id, rows.filter((row) => matchesFollowCategory(row, category.id)).length);
  }

  const open = (category: FollowCategory) => {
    const suffix =
      category === 'all' ? '' : `?category=${encodeURIComponent(category)}`;
    go(`/profile/${encodeURIComponent(username)}/following${suffix}`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <ScreenHeader
        title="Following categories"
        subtitle={`@${username}`}
        onBack={() => goBack(`/profile/${encodeURIComponent(username)}/following`)}
      />
      {isMe ? (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text style={[styles.intro, { color: theme.textMuted }]}>
            Categories help you clean up the accounts you follow. They use your likes, comments and
            how often each account appears in your feed.
          </Text>
          {FOLLOW_CATEGORIES.map((category) => (
            <Pressable
              key={category.id}
              onPress={() => open(category.id)}
              accessibilityRole="button"
              accessibilityLabel={`${category.label}: ${category.description}`}
              style={({ pressed }) => [
                styles.card,
                {
                  backgroundColor: pressed ? theme.surface : theme.background,
                  borderColor: theme.border,
                },
              ]}>
              <View style={[styles.icon, { backgroundColor: theme.surface }]}>
                <Ionicons
                  name={category.icon as keyof typeof Ionicons.glyphMap}
                  size={21}
                  color={theme.text}
                />
              </View>
              <View style={styles.cardText}>
                <View style={styles.cardTitleRow}>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>{category.label}</Text>
                  <Text style={[styles.count, { color: theme.textMuted }]}>
                    {compactFollowCount(counts.get(category.id) ?? 0)}
                  </Text>
                </View>
                <Text style={[styles.description, { color: theme.textMuted }]}>
                  {category.description}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
            </Pressable>
          ))}
          <Text style={[styles.footnote, { color: theme.textMuted }]}>
            A follow is never removed automatically. You choose every unfollow.
          </Text>
        </ScrollView>
      ) : (
        <View style={styles.gate}>
          <Ionicons name="lock-closed-outline" size={38} color={theme.textMuted} />
          <Text style={[styles.gateTitle, { color: theme.text }]}>Only the owner can see this</Text>
          <Text style={[styles.gateText, { color: theme.textMuted }]}>
            These categories are based on @{username}&apos;s private activity.
          </Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, paddingBottom: 42, gap: 10 },
  intro: { fontSize: 13, lineHeight: 19, marginBottom: 4 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 72,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  cardText: { flex: 1, minWidth: 0 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, fontSize: 15, fontWeight: '700' },
  count: { fontSize: 13, fontWeight: '600' },
  description: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  footnote: { fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 10 },
  gate: { flex: 1, alignItems: 'center', paddingTop: 70, paddingHorizontal: 32, gap: 10 },
  gateTitle: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  gateText: { fontSize: 14, lineHeight: 19, textAlign: 'center' },
});
