import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchDiscoveryExplore, searchDiscovery } from '@/lib/api';
import { exploreOpenPath } from '@/lib/exploreViewer';
import { feedPostFromRow, type FeedPost, type PostRow } from '@/lib/feed';
import { ExploreScreen, type ExploreSearchResponse } from '@/screens/DiscoveryExploreScreen';
import { useFeedVideoStore } from '@/store/feedVideoStore';
import { useSearchStore } from '@/store/searchStore';
import { useTabStore } from '@/store/tabStore';
import type { ExplorePost } from '@/types/ExplorePost';
import { go, goBack } from '@/utils/navigation';

export function postToExploreTile(row: PostRow): ExplorePost {
  const post = feedPostFromRow(row);
  const primary = post.media[0];
  return {
    id: post.id,
    post,
    mediaUrl: typeof primary?.thumbnail === 'string' ? primary.thumbnail : typeof primary?.url === 'string' ? primary.url : '',
    isReel: primary?.type === 'video',
    isCarousel: post.media.length > 1,
    likesCount: post.likes,
    createdAt: post.createdAt,
  };
}

export function openExplorePost(tile: ExplorePost, tiles: ExplorePost[] = []) {
  const list = tiles.length ? tiles : [tile];
  const posts = list
    .map((item) => item.post)
    .filter((item): item is FeedPost => Boolean(item));
  // Cache the whole grid page, so the photo viewer and the Reels player can
  // page through every tile in grid order, across profiles.
  if (posts.length) useFeedVideoStore.getState().rememberPosts(posts);
  go(exploreOpenPath(tile, list));
}

async function search(query: string): Promise<ExploreSearchResponse> {
  const result = await searchDiscovery(query);
  return {
    hashtags: result.hashtags,
    accounts: result.users.map((user) => ({
      username: user.username,
      displayName: user.displayName,
      avatarUrl: typeof user.avatar === 'string' ? user.avatar : undefined,
    })),
  };
}

export function ExploreRoute({ initialQuery = '' }: { initialQuery?: string }) {
  const [posts, setPosts] = useState<ExplorePost[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const sequence = useRef(0);
  const historyReady = useRef<Promise<void> | null>(null);
  const hydrateHistory = useSearchStore((state) => state.hydrate);
  const exploreTick = useTabStore((state) => state.scrollTicks.explore);
  const refresh = useCallback(async () => {
    const current = ++sequence.current;
    setRefreshing(true);
    setError('');
    try {
      const rows = await fetchDiscoveryExplore();
      if (sequence.current === current) setPosts(rows.map(postToExploreTile));
    } catch {
      if (sequence.current === current) setError('Explore is unavailable. Pull down to retry.');
    } finally {
      if (sequence.current === current) setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    historyReady.current = hydrateHistory();
    void refresh();
    return () => { sequence.current += 1; };
  }, [hydrateHistory, refresh]);

  useEffect(() => {
    if (exploreTick > 0) void refresh();
  }, [exploreTick, refresh]);

  const openTag = async (tag: string) => {
    await (historyReady.current ?? hydrateHistory());
    useSearchStore.getState().addRecent({ id: `tag:${tag}`, kind: 'tag', label: `#${tag}`, subtitle: 'Hashtag', tag });
    go(`/explore/hashtag-feed/${encodeURIComponent(tag)}`);
  };

  return <ExploreScreen
    initialQuery={initialQuery}
    explorePosts={posts}
    refreshing={refreshing}
    gridError={error}
    onRefresh={() => void refresh()}
    onBack={() => goBack('/home')}
    onBrowse={() => go('/explore/browse')}
    onOpenPost={(tile) => openExplorePost(tile, posts)}
    onOpenTag={(tag) => void openTag(tag)}
    onOpenAccount={(name) => go(`/profile/${encodeURIComponent(name)}`)}
    search={search}
  />;
}
