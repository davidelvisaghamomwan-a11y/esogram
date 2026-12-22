import { Ionicons } from '@expo/vector-icons';
import { fonts2026 } from '@/src/theme/fonts2026';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Keyboard, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ExploreGrid } from '@/components/explore/ExploreGrid';
import { HashtagSearchRow } from '@/components/explore/HashtagSearchRow';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import type { ExplorePost } from '@/types/ExplorePost';
import type { HashtagSearchResult } from '@/types/HashtagSearchResult';

export type ExploreSearchAccount = { username: string; displayName: string; avatarUrl?: string };
export type ExploreSearchResponse = { hashtags: HashtagSearchResult[]; accounts: ExploreSearchAccount[] };
type SearchItem =
  | { kind: 'heading'; id: string; title: string }
  | { kind: 'tag'; id: string; value: HashtagSearchResult }
  | { kind: 'account'; id: string; value: ExploreSearchAccount };

type Props = {
  initialQuery?: string;
  explorePosts: ExplorePost[];
  refreshing: boolean;
  gridError?: string;
  onRefresh: () => void;
  onBack: () => void;
  onBrowse: () => void;
  onOpenPost: (post: ExplorePost) => void;
  onOpenTag: (tag: string) => void;
  onOpenAccount: (username: string) => void;
  search: (query: string) => Promise<ExploreSearchResponse>;
};

export function ExploreScreen({ initialQuery = '', explorePosts, refreshing, gridError = '', onRefresh, onBack, onBrowse, onOpenPost, onOpenTag, onOpenAccount, search }: Props) {
  const theme = useTheme();
  const { gutter, contentMax } = useLayout();
  const inputRef = useRef<TextInput>(null);
  const fontsLoaded = true; // Shared fonts are loaded by the root navigator.
  const [searchText, setSearchText] = useState(initialQuery);
  const [results, setResults] = useState<ExploreSearchResponse>({ hashtags: [], accounts: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const query = searchText.trim();
  const showHashtagResults = query.startsWith('#');

  useEffect(() => {
    let active = true;
    setResults({ hashtags: [], accounts: [] });
    setError('');
    if (!query || query === '#') {
      setLoading(false);
      return () => { active = false; };
    }
    setLoading(true);
    const timer = setTimeout(() => {
      void search(query).then((response) => {
        if (active) setResults(response);
      }).catch(() => {
        if (active) setError('Search is unavailable. Please try again.');
      }).finally(() => {
        if (active) setLoading(false);
      });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [query, search]);

  const rows: SearchItem[] = [];
  if (!showHashtagResults && results.accounts.length) {
    rows.push({ kind: 'heading', id: 'accounts', title: 'PEOPLE' });
    results.accounts.forEach((account) => rows.push({ kind: 'account', id: `account-${account.username}`, value: account }));
  }
  if (results.hashtags.length) {
    rows.push({ kind: 'heading', id: 'hashtags', title: 'HASHTAGS' });
    results.hashtags.forEach((tag) => rows.push({ kind: 'tag', id: `tag-${tag.name}`, value: tag }));
  }

  const header = (
    <View>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
          <Ionicons name="chevron-back" size={27} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: theme.text }, fontsLoaded && styles.bold]}>Search</Text>
        <View style={styles.back} />
      </View>
      <TouchableOpacity activeOpacity={1} onPress={() => inputRef.current?.focus()} style={[styles.search, { backgroundColor: theme.input, marginHorizontal: gutter }]}>
        <Ionicons name="search-outline" size={23} color={theme.textMuted} />
        <TextInput
          ref={inputRef}
          value={searchText}
          onChangeText={setSearchText}
          placeholder="Search"
          placeholderTextColor={theme.textMuted}
          accessibilityLabel="Search"
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.input, { color: theme.text }, fontsLoaded && styles.regular]}
        />
        {searchText.length > 0 ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Cancel search"
            onPress={() => { setSearchText(''); inputRef.current?.blur(); Keyboard.dismiss(); }}
            style={styles.cancel}>
            <Text style={[styles.cancelText, { color: theme.accent }, fontsLoaded && styles.bold]}>Cancel</Text>
          </TouchableOpacity>
        ) : null}
      </TouchableOpacity>
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={{ width: contentMax, alignSelf: 'center', flex: 1 }}>
      {header}
      {query ? (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={loading ? <ActivityIndicator color={theme.accent} style={styles.empty} /> : (
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>{error || 'No results found.'}</Text>
          )}
          renderItem={({ item }) => {
            if (item.kind === 'heading') return <Text style={[styles.heading, { color: theme.textMuted, paddingHorizontal: gutter }, fontsLoaded && styles.regular]}>{item.title}</Text>;
            if (item.kind === 'tag') return <HashtagSearchRow result={item.value} onPress={onOpenTag} />;
            return (
              <TouchableOpacity onPress={() => onOpenAccount(item.value.username)} accessibilityRole="button" style={[styles.account, { paddingHorizontal: gutter }]}>
                {item.value.avatarUrl ? <Image source={{ uri: item.value.avatarUrl }} style={styles.avatar} /> : <View style={[styles.avatar, { backgroundColor: theme.input }]} />}
                <View style={styles.accountText}>
                  <Text numberOfLines={1} style={[styles.accountName, { color: theme.text }, fontsLoaded && styles.bold]}>{item.value.username}</Text>
                  <Text numberOfLines={1} style={[styles.subtitle, { color: theme.textMuted }, fontsLoaded && styles.regular]}>{item.value.displayName}</Text>
                </View>
                <Ionicons name="chevron-forward" size={22} color={theme.textMuted} />
              </TouchableOpacity>
            );
          }}
        />
      ) : (
        <ExploreGrid posts={explorePosts} onPress={onOpenPost} onRefresh={onRefresh} refreshing={refreshing} largeTiles
          empty={!refreshing ? <Text style={[styles.emptyText, { color: theme.textMuted }]}>{gridError || 'No posts to explore yet.'}</Text> : null}
          footer={<TouchableOpacity accessibilityRole="button" onPress={onBrowse} style={styles.browse}><Text style={[styles.browseText, { color: theme.accent }]}>Browse categories and preferences</Text></TouchableOpacity>}
        />
      )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  browse: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  browseText: { fontSize: 14, fontWeight: '600' },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center' },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 24, fontWeight: '700' },
  bold: { fontFamily: fonts2026.sansBold, fontWeight: 'normal' },
  regular: { fontFamily: fonts2026.body },
  search: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, marginHorizontal: 16, marginBottom: 16, minHeight: 48, paddingLeft: 12, gap: 8 },
  input: { flex: 1, minWidth: 0, minHeight: 48, fontSize: 16, paddingVertical: 0 },
  cancel: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 12 },
  cancelText: { fontSize: 16, fontWeight: '700' },
  heading: { fontSize: 13, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  account: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, paddingHorizontal: 16, paddingVertical: 8 },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  accountText: { flex: 1 },
  accountName: { fontSize: 18, fontWeight: '700' },
  subtitle: { fontSize: 14 },
  empty: { marginTop: 32 },
  emptyText: { marginTop: 28, marginHorizontal: 16, textAlign: 'center' },
});
