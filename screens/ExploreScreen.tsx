import { Ionicons } from '@expo/vector-icons';
import { fonts2026 } from '@/src/theme/fonts2026';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as LocationService from 'expo-location';
import { PlaceSearchRow } from '@/components/PlaceSearchRow';
import { searchLocations, nearbyLocations } from '@/lib/locationApi';
import type { Location } from '@/lib/mockLocations';
import { toImageSource } from '@/lib/feed';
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
export function ExploreScreen({ initialFilter = 'Top', initialQuery = '' }: { initialFilter?: 'Top' | 'Accounts' | 'Hashtags' | 'Places' | 'Reels'; initialQuery?: string }) {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const following = useProfileStore((state) => state.following[state.me] ?? EMPTY);
  const blocked = useProfileStore((state) => state.blocked);
  const paused = useSearchStore((state) => state.paused);
  const hydrate = useSearchStore((state) => state.hydrate);
  const account = auth?.currentUser?.uid ?? me;
  const currentAccount = useRef(account);
  currentAccount.current = account;
  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState(initialFilter);
  const [places, setPlaces] = useState<Location[]>([]);
  const [point, setPoint] = useState<{lat:number;lng:number} | null>(null);
  const [rows, setRows] = useState<RecentSearch[]>([]);
  const [rowsAccount, setRowsAccount] = useState(account);
  const [results, setResults] = useState<SearchResults>({ users: [], hashtags: [], posts: [] });
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { void hydrate(); }, [hydrate]);
  useEffect(() => {
    if (filter !== 'Places' || point) return;
    let active = true;
    void LocationService.getForegroundPermissionsAsync().then(async (permission) => {
      if (!permission.granted) return;
      const fix = await LocationService.getCurrentPositionAsync({accuracy:LocationService.Accuracy.Balanced});
      if (active) setPoint({lat:fix.coords.latitude,lng:fix.coords.longitude});
    }).catch(() => {});
    return () => { active = false; };
  }, [filter, point]);
  useEffect(() => {
    if (filter !== 'Places') return;
    let active = true;
    const timer = setTimeout(() => {
      const request = query.trim() ? searchLocations(query) : point ? nearbyLocations(point.lat,point.lng) : null;
      if (!request) { setPlaces([]); return; }
      setLoading(true);
      void request.then((result) => { if (active) { if (result.ok) { setPlaces(result.data); setNotice(''); } else { setPlaces([]); setNotice('Could not load places.'); } } }).finally(() => { if (active) setLoading(false); });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [filter,query,point]);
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
    if (filter === 'Places') return () => { alive = false; };
    if (!value) { setResults({ users: [], hashtags: [], posts: [] }); setLoading(false); return () => { alive = false; }; }
    setLoading(true);
    const timer = setTimeout(() => {
      void searchAll(value).then((data) => { if (alive) { setResults(data); setNotice(''); } }).catch(() => { if (alive) { setResults({ users: [], hashtags: [], posts: [] }); setNotice('Search is unavailable. Try again.'); } }).finally(() => { if (alive) setLoading(false); });
    }, 300);
    return () => { alive = false; clearTimeout(timer); };
  }, [query,filter]);
  const open = (row: RecentSearch) => {
    if (!paused) void saveRecentSearch(account, { ...row, timestamp: Date.now() }).then((next) => { if (currentAccount.current === account) setRows(next); }).catch(() => { if (currentAccount.current === account) setNotice('Could not save recent search.'); });
    if (row.type === 'person') go(`/profile/${encodeURIComponent(row.username ?? row.name)}`);
    else if (row.type === 'place') go(`/explore/place/${encodeURIComponent(row.id)}`);
    else go(`/explore/tags/${encodeURIComponent(row.hashtagName ?? row.name)}`);
  };
  const remove = (row: RecentSearch) => {
    void removeRecentSearch(account, row.type, row.id).then((next) => { if (currentAccount.current === account) { setRows(next); setNotice('Removed'); } }).catch(() => { if (currentAccount.current === account) setNotice('Could not remove recent search.'); });
  };
  const clear = () => {
    void clearAllRecentSearches(account).then(() => { if (currentAccount.current === account) { setRows([]); setConfirm(false); setNotice('Recent searches cleared'); } }).catch(() => { if (currentAccount.current === account) setNotice('Could not clear recent searches.'); });
  };
  const resultRows: RecentSearch[] = [
    ...(filter === 'Top' || filter === 'Accounts' ? results.users.filter((user) => !blocked.includes(user.username)).map((user) => ({ id: user.id, type: 'person' as const, username: user.username, name: user.displayName || user.username, photoUrl: typeof user.avatar === 'string' ? user.avatar : typeof user.avatar === 'object' && user.avatar ? user.avatar.uri : undefined, timestamp: 0 })) : []),
    ...(filter === 'Top' || filter === 'Hashtags' ? results.hashtags.map((name) => ({ id: name.toLowerCase(), type: 'hashtag' as const, name, hashtagName: name, timestamp: 0 })) : []),
  ];
  return <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
    <View style={styles.header}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={() => goBack('/explore')}><Ionicons name="chevron-back" size={28} color={theme.text} /></TouchableOpacity><Text style={[styles.title, { color: theme.text }]}>Search</Text><View style={{ width:28 }} /></View>
    <View style={styles.searchRow}><View style={[styles.inputBox, { backgroundColor: theme.surface }]}><Ionicons name="search" size={20} color={theme.textMuted} /><TextInput accessibilityLabel="Search" value={query} onChangeText={setQuery} placeholder={filter === 'Places' ? 'Search places' : 'Search'} placeholderTextColor={theme.textMuted} autoCapitalize="none" autoCorrect={false} style={[styles.input, { color: theme.text }]} />{query ? <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')}><Ionicons name="close-circle" size={20} color={theme.textMuted} /></TouchableOpacity> : null}</View>{query ? <TouchableOpacity accessibilityRole="button" onPress={() => setQuery('')}><Text style={[styles.cancel, { color: theme.accent }]}>Cancel</Text></TouchableOpacity> : null}</View>
    <View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{paddingHorizontal:12,gap:18}}>{(['Top','Accounts','Hashtags','Places','Reels'] as const).map((item) => <TouchableOpacity accessibilityRole="tab" accessibilityState={{selected:filter===item}} key={item} onPress={() => {setFilter(item);setNotice('');}} style={{paddingVertical:12,borderBottomWidth:filter===item?2:0,borderColor:theme.accent}}><Text style={{color:theme.text,fontFamily:fonts2026.sansBold}}>{item}</Text></TouchableOpacity>)}</ScrollView></View>
    {notice ? <Text accessibilityLiveRegion="polite" style={[styles.notice, { color: theme.textMuted }]}>{notice}</Text> : null}
    {filter === 'Places' ? <FlatList data={places} keyboardShouldPersistTaps="handled" keyExtractor={(item) => item.id} ListHeaderComponent={<View><Text style={[styles.empty,{color:theme.text}]}>{query.trim() ? `Places results for ${query}` : 'Nearby Places'}</Text>{!query.trim() && !point ? <TouchableOpacity onPress={() => void LocationService.requestForegroundPermissionsAsync().then(async (permission) => { if (!permission.granted) {setNotice('Allow location access to find nearby places.');return;} const fix=await LocationService.getCurrentPositionAsync({accuracy:LocationService.Accuracy.Balanced});setPoint({lat:fix.coords.latitude,lng:fix.coords.longitude}); }).catch(() => setNotice('Could not determine your location.'))}><Text style={[styles.empty,{color:theme.accent}]}>Use current location</Text></TouchableOpacity> : null}</View>} ListEmptyComponent={<Text style={[styles.empty,{color:theme.textMuted}]}>{loading ? 'Loading places…' : 'No places found.'}</Text>} renderItem={({item}) => <PlaceSearchRow place={item} onPress={() => open({id:item.id,type:'place',name:item.name,timestamp:Date.now()})} />} /> : filter === 'Reels' && query.trim() ? <FlatList data={results.posts.filter((post) => post.mediaType === 'video')} keyExtractor={(item) => item.id} ListEmptyComponent={<Text style={[styles.empty,{color:theme.textMuted}]}>No reels found.</Text>} renderItem={({item}) => <TouchableOpacity onPress={() => go(`/reel/${encodeURIComponent(item.id)}?source=explore`)} style={{padding:12,flexDirection:'row',alignItems:'center',gap:12}}><Image source={toImageSource(item.image)} style={{width:64,height:64}} /><Text style={{color:theme.text}}>Open video</Text></TouchableOpacity>} /> : query.trim() ? loading ? <ActivityIndicator style={{ margin:24 }} color={theme.accent} /> : <FlatList data={resultRows} keyboardShouldPersistTaps="handled" keyExtractor={(item) => `${item.type}:${item.id}`} ListEmptyComponent={<Text style={[styles.empty, { color: theme.textMuted }]}>No results found</Text>} renderItem={({ item }) => <RecentSearchRow item={item} following={following.includes(item.username ?? '')} onOpen={() => open(item)} />} /> : <RecentSearchesList rows={(rowsAccount === account ? rows : []).filter((row) => row.type !== 'person' || !blocked.includes(row.username ?? ''))} following={following} onOpen={open} onRemove={remove} onClear={() => setConfirm(true)} />}
    <ClearAllBottomSheet visible={confirm} onCancel={() => setConfirm(false)} onClear={clear} />
  </SafeAreaView>;
}
const styles = StyleSheet.create({ screen:{ flex:1 }, header:{ flexDirection:'row', alignItems:'center', justifyContent:'space-between', paddingHorizontal:16, height:56 }, title:{ fontFamily:fonts2026.sansBold, fontSize:24 }, searchRow:{ flexDirection:'row', alignItems:'center', gap:10, paddingHorizontal:16, paddingVertical:10 }, inputBox:{ flex:1, flexDirection:'row', alignItems:'center', gap:10, borderRadius:16, paddingHorizontal:12, minHeight:48 }, input:{ flex:1, fontFamily:fonts2026.body, fontSize:16, paddingVertical:8 }, cancel:{ fontFamily:fonts2026.sansBold, fontSize:16 }, notice:{ paddingHorizontal:16, paddingTop:8 }, empty:{ padding:16, fontFamily:fonts2026.body, fontSize:15 } });
