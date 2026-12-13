/**
 * /story/quiz/:storyId/results — the poster's quiz results.
 *
 * One bar per answer, the right one in green, and the vote count under them.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { useTheme } from '@/lib/theme';
import { getQuizResults, type QuizResults } from '@/utils/cloudflareApi';

const DEFAULT_LABELS = ['Paris', 'London', 'Rome', 'Berlin'];

export default function QuizResultsScreen() {
  const router = useRouter();
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  const params = useLocalSearchParams<{ storyId?: string; question?: string }>();
  const storyId = typeof params.storyId === 'string' ? params.storyId : '';

  const [results, setResults] = useState<QuizResults | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    void getQuizResults(storyId).then((value) => {
      if (!alive) return;
      setResults(value);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [storyId]);

  const votes = results?.votes ?? [0, 0, 0, 0];
  const total = results?.total ?? votes.reduce((sum, value) => sum + value, 0);
  const correctIndex = results?.correctIndex ?? 0;
  const labels = DEFAULT_LABELS;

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
        <Text style={[styles.headerTitle, { color: colors.text }, bold]}>
          {typeof params.question === 'string' && params.question ? params.question : 'Quiz results'}
        </Text>
        <View style={styles.headerButton} />
      </View>

      <View style={styles.body}>
        {labels.map((label, index) => {
          const share = total > 0 ? Math.round((votes[index] / total) * 100) : 0;
          const right = index === correctIndex;
          return (
            <View key={label} style={styles.row}>
              <View style={styles.rowHead}>
                <Text style={[styles.label, { color: colors.text }, bold]}>{label}</Text>
                <Text style={[styles.share, { color: right ? colors.accent : colors.textMuted }, bold]}>
                  {`${share}%`}
                </Text>
              </View>
              <View style={[styles.track, { backgroundColor: colors.surface }]}>
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${share}%` as `${number}%`,
                      backgroundColor: right ? colors.accent : colors.textMuted,
                    },
                  ]}
                />
              </View>
            </View>
          );
        })}

        <Text style={[styles.total, { color: colors.textMuted }]}>
          {loading ? 'Loading…' : `${total} votes`}
        </Text>
      </View>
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
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700' },
  body: { padding: 16, gap: 16 },
  row: { gap: 6 },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 18, fontWeight: '700' },
  share: { fontSize: 16, fontWeight: '700' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  total: { fontSize: 14, textAlign: 'center', marginTop: 4 },
});
