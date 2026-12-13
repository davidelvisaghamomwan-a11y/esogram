import { useLocalSearchParams } from 'expo-router';
import { fetchDiscoveryHashtag } from '@/lib/api';
import { HashtagFeedScreen, type HashtagFeedTab } from '@/screens/DiscoveryHashtagFeedScreen';
import { openExplorePost, postToExploreTile } from '@/screens/ExploreRoute';
import { goBack } from '@/utils/navigation';

async function load(tag: string, tab: HashtagFeedTab) {
  const rows = await fetchDiscoveryHashtag(tag, tab);
  return rows.map(postToExploreTile);
}

export default function HashtagFeedRoute() {
  const { tag } = useLocalSearchParams<{ tag?: string }>();
  return <HashtagFeedScreen hashtagName={typeof tag === 'string' ? tag : ''} load={load} onBack={() => goBack('/explore')} onOpenPost={openExplorePost} />;
}
