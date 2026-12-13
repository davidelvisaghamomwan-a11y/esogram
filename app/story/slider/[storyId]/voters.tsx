/**
 * /story/slider/:storyId/voters — the poster's list of emoji slider answers.
 *
 * The Worker answers the list only to the poster, so this screen is the one
 * place a name and a value sit together.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { answerTimeAgo } from '@/lib/questionDraft';
import { useTheme } from '@/lib/theme';
import { getSliderResults, type SliderVoter } from '@/utils/cloudflareApi';

export default function SliderVotersScreen() {
  const router = useRouter();
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  const params = useLocalSearchParams<{ storyId?: string; emoji?: string }>();
  const storyId = typeof params.storyId === 'string' ? params.storyId : '';
  const emoji = typeof params.emoji === 'string' ? params.emoji : '😍';

  const [voters, setVoters] = useState<SliderVoter[]>([]);
  const [average, setAverage] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    void getSliderResults(storyId).then((result) => {
      if (!alive) return;
      if (result) {
        setVoters(result.voters);
        setAverage(result.average);
      }
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [storyId]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top', 'left', 'right']}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }, bold]}>Slider Voters</Text>
        <View style={styles.headerButton} />
      </View>

      <FlatList
        data={voters}
        keyExtractor={(row) => row.username}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.summary}>
            <Text style={styles.emoji}>{emoji}</Text>
            <Text style={[styles.average, { color: colors.text }, bold]}>{`Average ${average}%`}</Text>
            <Text style={[styles.count, { color: colors.textMuted }]}>{`${voters.length} votes`}</Text>
          </View>
        }
        ListEmptyComponent={
          <Text style={[styles.empty, { color: colors.textMuted }]}>
            {loading ? 'Loading…' : 'No answers yet'}
          </Text>
        }
        ItemSeparatorComponent={() => <View style={[styles.separator, { backgroundColor: colors.border }]} />}
        renderItem={({ item }) => (
          <View style={styles.row}>
            {item.avatarUrl ? (
              <Image source={{ uri: item.avatarUrl }} style={styles.avatar} accessibilityLabel={`${item.username} photo`} />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: colors.surface }]}>
                <Text style={[styles.avatarLetter, bold, { color: colors.text }]}>
                  {item.username.slice(0, 1).toUpperCase()}
                </Text>
              </View>
            )}
            <View style={styles.text}>
              <Text style={[styles.username, { color: colors.text }, bold]} numberOfLines={1}>
                {item.displayName || item.username}
              </Text>
              <Text style={[styles.meta, { color: colors.textMuted }]} numberOfLines={1}>
                {answerTimeAgo(new Date().toISOString())}
              </Text>
            </View>
            <Text style={[styles.value, { color: colors.text }, bold]}>{`${item.value}%`}</Text>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
  },
  headerButton: { minWidth: 56, paddingHorizontal: 8, paddingVertical: 8 },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 20, fontWeight: '700' },
  list: { padding: 16, gap: 6 },
  summary: { alignItems: 'center', gap: 4, paddingBottom: 12 },
  emoji: { fontSize: 44 },
  average: { fontSize: 18, fontWeight: '700' },
  count: { fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  separator: { height: StyleSheet.hairlineWidth },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { fontSize: 18, fontWeight: '700' },
  text: { flex: 1 },
  username: { fontSize: 16, fontWeight: '700' },
  meta: { fontSize: 13 },
  value: { fontSize: 16, fontWeight: '700' },
  empty: { textAlign: 'center', paddingVertical: 32, fontSize: 15 },
});
