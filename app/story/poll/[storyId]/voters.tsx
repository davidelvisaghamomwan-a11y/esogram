/**
 * Poll voters — /story/poll/:storyId/voters
 *
 * Only the poster reaches this screen: "See voters" on the poll sticker opens
 * it. GET /api/stories/:storyId/poll/voters answers a FlatList of people, each
 * with a green "Voted Yes" or grey "Voted No" pill.
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRAND_FONT, useBrandFont } from '@/lib/brandFont';
import { useTheme } from '@/lib/theme';
import { getPollVoters, type PollVoter } from '@/utils/cloudflareApi';

export default function PollVotersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useTheme();
  const brandFontReady = useBrandFont();
  const bold = brandFontReady ? { fontFamily: BRAND_FONT } : null;
  const params = useLocalSearchParams<{ storyId?: string }>();
  const storyId = typeof params.storyId === 'string' ? params.storyId : '';

  const [voters, setVoters] = useState<PollVoter[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    if (!storyId) {
      setLoading(false);
      return () => {
        alive = false;
      };
    }
    // A slow or unreachable Worker must not leave the spinner up for ever.
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000));
    Promise.race([getPollVoters(storyId), timeout])
      .then((rows) => {
        if (alive) setVoters(rows ?? []);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [storyId]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/home'));

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={['top', 'left', 'right']}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={close}
          style={styles.headerButton}
          accessibilityRole="button"
          accessibilityLabel="Close voters"
        >
          <Ionicons name="close" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }, bold]}>{`Voters (${voters.length})`}</Text>
        <View style={styles.headerButton} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <FlatList
          data={voters}
          keyExtractor={(item) => item.username}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="people-outline" size={40} color={colors.textMuted} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No votes yet</Text>
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                The answers appear here as people vote.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const yes = item.option === 'Yes';
            return (
              <View style={[styles.row, { borderBottomColor: colors.border }]}>
                {item.avatarUrl ? (
                  <Image source={{ uri: item.avatarUrl }} style={styles.avatar} accessibilityLabel={`${item.username} photo`} />
                ) : (
                  <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: colors.surface }]}>
                    <Text style={[styles.avatarLetter, { color: colors.text }]}>
                      {item.username.slice(0, 1).toUpperCase()}
                    </Text>
                  </View>
                )}
                <Text style={[styles.name, { color: colors.text }, bold]} numberOfLines={1}>
                  {item.displayName || item.username}
                </Text>
                <View
                  style={[
                    styles.pill,
                    { backgroundColor: yes ? colors.pollYes : colors.pollTrack },
                  ]}
                >
                  <Text
                    style={[
                      styles.pillText,
                      { color: yes ? '#FFFFFF' : colors.pollText },
                      bold,
                    ]}
                  >
                    {yes ? 'Voted Yes' : 'Voted No'}
                  </Text>
                </View>
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerButton: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 22, fontWeight: '700' },
  center: { alignItems: 'center', justifyContent: 'center', paddingTop: 80, gap: 8 },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  emptyText: { fontSize: 14, textAlign: 'center', paddingHorizontal: 32 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    minHeight: 64,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { fontSize: 18, fontWeight: '700' },
  name: { flex: 1, fontSize: 18, fontWeight: '700' },
  pill: {
    minHeight: 34,
    borderRadius: 999,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: { fontSize: 14, fontWeight: '700' },
});
