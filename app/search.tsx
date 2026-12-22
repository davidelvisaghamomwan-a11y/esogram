/**
 * Search — /search
 *
 * Deep links: esogram://search, esogram://search,
 *             https://esogram.app/search
 *
 * The keyboard opens with the screen, because the first thing anyone does here
 * is type. Two states keep it fast:
 *
 *   empty    recent searches (20 kept, swipe or X to remove, Clear all) and
 *            "Trending now": tags, accounts and audio
 *   typing   live results after 300 ms, in five tabs with sort and type filters
 *            (`components/search/SearchResultsView.tsx`)
 *
 * Sub-links:
 *   /search/:query            fixed results + Share
 *   /search/users/:query      results with the Accounts tab
 *   /search/tags/:query       results with the Tags tab
 *   /search/places/:query     results with the Places tab
 *   /search/audio/:query      results with the Audio tab
 *   /search/settings          clear history, pause history
 */
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { sendRankingSignal } from '@/lib/rankingApi';
import { SearchBar } from '@/components/search/SearchBar';
import { SearchResultsView } from '@/components/search/SearchResultsView';
import { SwipeToDelete } from '@/components/search/SwipeToDelete';
import { TrendingNow } from '@/components/search/TrendingNow';
import { useSearchStore } from '@/store/searchStore';
import { go, goBack } from '@/utils/navigation';

export default function SearchScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ q?: string }>();
  const inputRef = useRef<TextInput>(null);
  const history = useSearchStore((state) => state.history);
  const paused = useSearchStore((state) => state.paused);
  const addHistory = useSearchStore((state) => state.addHistory);
  const removeHistory = useSearchStore((state) => state.removeHistory);
  const clearHistory = useSearchStore((state) => state.clearHistory);

  const [query, setQuery] = useState(typeof params.q === 'string' ? params.q : '');
  const [debounced, setDebounced] = useState('');

  // 300 ms is short enough to feel live and long enough to skip half words.
  useEffect(() => {
    const text = query.trim();
    if (!text) {
      setDebounced('');
      return;
    }
    const timer = setTimeout(() => setDebounced(text), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const openResult = (value: string) => {
    addHistory(value);
    sendRankingSignal({ signal: 'search', query: value });
    go(`/search/${encodeURIComponent(value)}`);
  };

  const typing = query.trim().length > 0;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <SearchBar
        ref={inputRef}
        value={query}
        onChangeText={setQuery}
        onClose={() => goBack('/explore')}
        onSubmit={() => {
          if (typing) openResult(query.trim());
        }}
      />

      {typing ? (
        debounced ? (
          <SearchResultsView query={debounced} />
        ) : (
          <View style={styles.loading}>
            <ActivityIndicator color={theme.textMuted} />
          </View>
        )
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}>
          <View style={styles.sectionRow}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Recent searches</Text>
            <View style={styles.sectionActions}>
              {history.length > 0 ? (
                <Pressable
                  onPress={clearHistory}
                  accessibilityRole="button"
                  accessibilityLabel="Clear all recent searches"
                  hitSlop={8}>
                  <Text style={[styles.clearAll, { color: theme.accent }]}>Clear all</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => go('/search/settings')}
                accessibilityRole="button"
                accessibilityLabel="Search settings"
                hitSlop={8}>
                <Ionicons name="settings-outline" size={18} color={theme.textMuted} />
              </Pressable>
            </View>
          </View>

          {history.length === 0 ? (
            <Text style={[styles.emptyHistory, { color: theme.textMuted }]}>
              {paused
                ? 'Search history is paused. Turn it back on in Search settings.'
                : 'Searches you make will appear here.'}
            </Text>
          ) : (
            history.map((item) => (
              <SwipeToDelete
                key={item}
                onDelete={() => removeHistory(item)}
                accessibilityLabel={`Delete ${item} from recent searches`}>
                <Pressable
                  onPress={() => openResult(item)}
                  style={styles.historyRow}
                  accessibilityRole="button"
                  accessibilityLabel={`Search ${item} again`}>
                  <Ionicons name="time-outline" size={20} color={theme.textMuted} />
                  <Text style={[styles.historyText, { color: theme.text }]} numberOfLines={1}>
                    {item}
                  </Text>
                  <Pressable
                    onPress={() => removeHistory(item)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${item} from history`}>
                    <Ionicons name="close" size={18} color={theme.textMuted} />
                  </Pressable>
                </Pressable>
              </SwipeToDelete>
            ))
          )}

          <TrendingNow
            onPickQuery={(value) => {
              setQuery(value);
              inputRef.current?.focus();
            }}
          />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  loading: { paddingTop: 48, alignItems: 'center' },
  scroll: { paddingBottom: 40 },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 4,
    gap: 8,
  },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  sectionActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  clearAll: { fontSize: 13, fontWeight: '600' },
  emptyHistory: { fontSize: 13, paddingHorizontal: 14, paddingVertical: 10 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    minHeight: 48,
  },
  historyText: { flex: 1, fontSize: 14 },
});
