import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { fonts2026 } from '@/src/theme/fonts2026';
import { useCallback, useState } from 'react';
import { FlatList, Image, SafeAreaView, Share, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { FollowedHashtagsList } from '@/components/FollowedHashtagsList';
import { HashtagFollowButton } from '@/components/HashtagFollowButton';
import { Sheet, ListRow } from '@/components/profile/ui';
import { loadFollowedHashtags, loadHashtag, setHashtagFollow, setHashtagMuted, type HashtagFeed } from '@/lib/hashtagApi';
import { toImageSource, feedPostFromRow, type PostRow } from '@/lib/feed';
import { useFeedVideoStore } from '@/store/feedVideoStore';
import { useTheme } from '@/lib/theme';
import { auth } from '@/lib/firebase';
import { useProfileStore } from '@/store/profileStore';
import { useSearchStore } from '@/store/searchStore';
import { saveRecentSearch } from '@/utils/recentSearches';
import type { FollowedHashtag } from '@/types/FollowedHashtag';
import { go, goBack } from '@/utils/navigation';

type Tab = 'top' | 'recent' | 'reels';
export function HashtagFeedScreen() {
  const { tag: raw } = useLocalSearchParams<{ tag?: string }>();
  const tag = (typeof raw === 'string' ? raw : '').replace(/^#/, '').toLowerCase();
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<Tab>('top');
  const [feed, setFeed] = useState<HashtagFeed | null>(null);
  const [followed, setFollowed] = useState<FollowedHashtag[]>([]);
  const [notice, setNotice] = useState('');
  const [options, setOptions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  useFocusEffect(useCallback(() => {
    let alive = true;
    if (!tag) return () => { alive = false; };
    void loadHashtag(tag, tab === 'top' ? 'top' : 'recent').then((data) => { if (alive) { setFeed(data); setNotice(''); } }).catch(() => { if (alive) { setFeed(null); setNotice('Could not load this hashtag.'); } });
    void loadFollowedHashtags().then((data) => { if (alive) setFollowed(data.items); }).catch(() => { if (alive) setFollowed([]); });
    return () => { alive = false; };
  }, [tag, tab, reload]));
  const update = async (kind: 'follow' | 'mute') => {
    if (!feed || busy) return;
    setBusy(true); setOptions(false);
    try {
      if (kind === 'follow') await setHashtagFollow(tag, !feed.following);
      else await setHashtagMuted(tag, !feed.muted);
      setReload((value) => value + 1);
    } catch { setNotice('Could not save. Please try again.'); }
    finally { setBusy(false); }
  };
  const posts = (feed?.posts ?? []).filter((post) => tab !== 'reels' || post.media_type === 'video');
  const renderPost = ({ item }: { item: PostRow }) => {
    const source = item.media_type === 'video' ? item.poster_url : item.thumb_url || item.image_url;
    return <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Open post by ${item.username}`} onPress={() => { if (!useSearchStore.getState().paused) void saveRecentSearch(auth?.currentUser?.uid ?? me, { id:tag, type:'hashtag', name:tag, hashtagName:tag, timestamp:Date.now() }).catch(() => {}); if (item.media_type === 'video') { useFeedVideoStore.getState().rememberPost(feedPostFromRow(item)); go(`/reel/${encodeURIComponent(item.id)}?source=explore`); return; } go(`/post/${encodeURIComponent(item.id)}?from=explore`); }} style={[styles.tile, { width: (width - 4) / 3, backgroundColor: theme.skeleton }]}>{source ? <Image source={toImageSource(source)} style={styles.image} /> : <Text style={{ color: theme.textMuted }}>▶</Text>}</TouchableOpacity>;
  };
  return <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
    <View style={styles.nav}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={() => goBack('/explore')}><Text style={[styles.back, { color: theme.text }]}>‹</Text></TouchableOpacity><Text numberOfLines={1} style={[styles.heading, { color: theme.text }]}>#{tag}</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Share hashtag" onPress={() => void Share.share({ message: `https://esogram.app/explore/tags/${encodeURIComponent(tag)}` }).catch(() => {})}><Text style={[styles.more, { color: theme.text }]}>•••</Text></TouchableOpacity></View>
    <FlatList data={posts} keyExtractor={(item) => item.id} renderItem={renderPost} numColumns={3} columnWrapperStyle={styles.columns} ListHeaderComponent={<View>
      <View style={styles.info}><View style={[styles.icon, { backgroundColor: theme.closeFriendBg }]}><Text style={[styles.iconText, { color: theme.closeFriend }]}>#</Text></View><View style={styles.infoText}><Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>{tag}</Text><Text style={{ color: theme.textMuted }}>{(feed?.count ?? 0).toLocaleString()} posts · {(feed?.followers ?? 0).toLocaleString()} followers</Text></View><HashtagFollowButton following={Boolean(feed?.following)} disabled={!feed || busy} onPress={() => feed?.following ? setOptions(true) : void update('follow')} /></View>
      <View style={[styles.tabs, { borderColor: theme.border }]}>{(['top', 'recent', 'reels'] as Tab[]).map((item) => <TouchableOpacity key={item} accessibilityRole="tab" accessibilityState={{ selected: tab === item }} onPress={() => setTab(item)} style={[styles.tab, tab === item && { borderBottomColor: theme.text, borderBottomWidth: 2 }]}><Text style={{ color: theme.text, fontFamily: fonts2026.sansBold }}>{item[0].toUpperCase() + item.slice(1)}</Text></TouchableOpacity>)}</View>
      <FollowedHashtagsList items={followed} />
      {notice ? <Text accessibilityLiveRegion="polite" style={{ color: theme.danger, padding: 12 }}>{notice}</Text> : null}
    </View>} ListEmptyComponent={<Text style={{ color: theme.textMuted, padding: 16 }}>No posts yet.</Text>} />
    <Sheet visible={options} onClose={() => setOptions(false)} title={`#${tag}`}><ListRow title="Unfollow" onPress={() => void update('follow')} /><ListRow title={feed?.muted ? 'Unmute' : 'Mute'} onPress={() => void update('mute')} /><ListRow title="Cancel" onPress={() => setOptions(false)} /></Sheet>
  </SafeAreaView>;
}
const styles = StyleSheet.create({ screen: { flex: 1 }, nav: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 12 }, back: { fontSize: 36 }, heading: { flex: 1, fontFamily: fonts2026.sansBold, fontSize: 22, textAlign: 'center' }, more: { fontSize: 20 }, info: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16 }, icon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' }, iconText: { fontSize: 30 }, infoText: { flex: 1 }, name: { fontFamily: fonts2026.sansBold, fontSize: 20 }, tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth }, tab: { flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center' }, columns: { gap: 2, marginBottom: 2 }, tile: { aspectRatio: 1, justifyContent: 'center', alignItems: 'center' }, image: { width: '100%', height: '100%' } });
