import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, SafeAreaView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ClearAllBottomSheet } from '@/components/ClearAllBottomSheet';
import { RecentSearchRow } from '@/components/RecentSearchRow';
import { RecentSearchesList } from '@/components/RecentSearchesList';
import { searchAll, type SearchResults } from '@/lib/api';
import { auth } from '@/lib/firebase';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { useSearchStore } from '@/store/searchStore';
import type { RecentSearch } from '@/types/RecentSearch';
import { clearAllRecentSearches, getRecentSearches, removeRecentSearch, saveRecentSearch } from '@/utils/recentSearches';
import { go, goBack } from '@/utils/navigation';

const EMPTY: string[] = [];
export function ExploreScreen() {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const following = useProfileStore((state) => state.following[state.me] ?? EMPTY);
  const blocked = useProfileStore((state) => state.blocked);
  const paused = useSearchStore((state) => state.paused);
  const hydrate = useSearchStore((state) => state.hydrate);
  const account = auth?.currentUser?.uid ?? me;
  const currentAccount = useRef(account);
  currentAccount.current = account;
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<RecentSearch[]>([]);
  const [rowsAccount, setRowsAccount] = useState(account);
  const [results, setResults] = useState<SearchResults>({ users: [], hashtags: [], posts: [] });
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { void hydrate(); }, [hydrate]);
  useFocusEffect(useCallback(() => {
    let alive = true;
    setRows([]);
    setRowsAccount(account);
    void getRecentSearches(account).then((data) => { if (alive) setRows(data); }).catch(() => { if (alive) setNotice('Could not load recent searches.'); });
    return () => { alive = false; };
  }, [account]));
  useEffect(() => {
    let alive = true;
    const value = query.trim();
    if (!value) { setResults({ users: [], hashtags: [], posts: [] }); setLoading(false); return () => { alive = false; }; }
    setLoading(true);
    const timer = setTimeout(() => {
      void searchAll(value).then((data) => { if (alive) { setResults(data); setNotice(''); } }).catch(() => { if (alive) { setResults({ users: [], hashtags: [], posts: [] }); setNotice('Search is unavailable. Try again.'); } }).finally(() => { if (alive) setLoading(false); });
    }, 300);
    return () => { alive = false; clearTimeout(timer); };
  }, [query]);
  const open = (row: RecentSearch) => {
    if (!paused) void saveRecentSearch(account, { ...row, timestamp: Date.now() }).then((next) => { if (currentAccount.current === account) setRows(next); }).catch(() => { if (currentAccount.current === account) setNotice('Could not save recent search.'); });
    if (row.type === 'person') go(`/profile/${encodeURIComponent(row.username ?? row.name)}`);
    else go(`/explore/tags/${encodeURIComponent(row.hashtagName ?? row.name)}`);
  };
  const remove = (row: RecentSearch) => {
    void removeRecentSearch(account, row.type, row.id).then((next) => { if (currentAccount.current === account) { setRows(next); setNotice('Removed'); } }).catch(() => { if (currentAccount.current === account) setNotice('Could not remove recent search.'); });
  };
  const clear = () => {
    void clearAllRecentSearches(account).then(() => { if (currentAccount.current === account) { setRows([]); setConfirm(false); setNotice('Recent searches cleared'); } }).catch(() => { if (currentAccount.current === account) setNotice('Could not clear recent searches.'); });
  };
  const resultRows: RecentSearch[] = [
    ...results.users.filter((user) => !blocked.includes(user.username)).map((user) => ({ id: user.id, type: 'person' as const, username: user.username, name: user.displayName || user.username, photoUrl: typeof user.avatar === 'string' ? user.avatar : typeof user.avatar === 'object' && user.avatar ? user.avatar.uri : undefined, timestamp: 0 })),
    ...results.hashtags.map((name) => ({ id: name.toLowerCase(), type: 'hashtag' as const, name, hashtagName: name, timestamp: 0 })),
  ];
  return <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
    <View style={styles.header}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={() => goBack('/explore')}><Ionicons name="chevron-back" size={28} color={theme.text} /></TouchableOpacity><Text style={[styles.title, { color: theme.text }]}>Search</Text><View style={{ width:28 }} /></View>
    <View style={styles.searchRow}><View style={[styles.inputBox, { backgroundColor: theme.surface }]}><Ionicons name="search" size={20} color={theme.textMuted} /><TextInput accessibilityLabel="Search" value={query} onChangeText={setQuery} placeholder="Search" placeholderTextColor={theme.textMuted} autoCapitalize="none" autoCorrect={false} style={[styles.input, { color: theme.text }]} /></View>{query ? <TouchableOpacity accessibilityRole="button" onPress={() => setQuery('')}><Text style={[styles.cancel, { color: theme.accent }]}>Cancel</Text></TouchableOpacity> : null}</View>
    {notice ? <Text accessibilityLiveRegion="polite" style={[styles.notice, { color: theme.textMuted }]}>{notice}</Text> : null}
    {query.trim() ? loading ? <ActivityIndicator style={{ margin:24 }} color={theme.accent} /> : <FlatList data={resultRows} keyboardShouldPersistTaps="handled" keyExtractor={(item) => `${item.type}:${item.id}`} ListEmptyComponent={<Text style={[styles.empty, { color: theme.textMuted }]}>No results found</Text>} renderItem={({ item }) => <RecentSearchRow item={item} following={following.includes(item.username ?? '')} onOpen={() => open(item)} />} /> : <RecentSearchesList rows={(rowsAccount === account ? rows : []).filter((row) => row.type !== 'person' || !blocked.includes(row.username ?? ''))} following={following} onOpen={open} onRemove={remove} onClear={() => setConfirm(true)} />}
    <ClearAllBottomSheet visible={confirm} onCancel={() => setConfirm(false)} onClear={clear} />
  </SafeAreaView>;
}
const styles = StyleSheet.create({ screen:{ flex:1 }, header:{ flexDirection:'row', alignItems:'center', justifyContent:'space-between', paddingHorizontal:16, height:56 }, title:{ fontFamily:'Poppins-Bold', fontSize:24 }, searchRow:{ flexDirection:'row', alignItems:'center', gap:10, paddingHorizontal:16, paddingVertical:10 }, inputBox:{ flex:1, flexDirection:'row', alignItems:'center', gap:10, borderRadius:16, paddingHorizontal:12, minHeight:48 }, input:{ flex:1, fontFamily:'Inter-Regular', fontSize:16, paddingVertical:8 }, cancel:{ fontFamily:'Poppins-Bold', fontSize:16 }, notice:{ paddingHorizontal:16, paddingTop:8 }, empty:{ padding:16, fontFamily:'Inter-Regular', fontSize:15 } });
