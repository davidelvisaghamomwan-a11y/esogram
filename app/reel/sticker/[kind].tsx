import { useLocalSearchParams } from 'expo-router';
import ReelStickerCountdown from '@/src/screens/ReelStickerCountdown';
import ReelStickerGif from '@/src/screens/ReelStickerGif';
import ReelStickerHashtag from '@/src/screens/ReelStickerHashtag';
import ReelStickerLink from '@/src/screens/ReelStickerLink';
import ReelStickerLocation from '@/src/screens/ReelStickerLocation';
import ReelStickerMention from '@/src/screens/ReelStickerMention';
import ReelStickerPoll from '@/src/screens/ReelStickerPoll';
import ReelStickerQuestion from '@/src/screens/ReelStickerQuestion';
import ReelStickerQuiz from '@/src/screens/ReelStickerQuiz';
import ReelStickerWeather from '@/src/screens/ReelStickerWeather';

const PAGES: Record<string, () => React.JSX.Element> = {
  location: ReelStickerLocation,
  mention: ReelStickerMention,
  hashtag: ReelStickerHashtag,
  poll: ReelStickerPoll,
  quiz: ReelStickerQuiz,
  question: ReelStickerQuestion,
  gif: ReelStickerGif,
  countdown: ReelStickerCountdown,
  link: ReelStickerLink,
  weather: ReelStickerWeather,
};

export default function ReelStickerRoute() {
  const params = useLocalSearchParams<{ kind?: string }>();
  const Page = PAGES[typeof params.kind === 'string' ? params.kind : 'location'] ?? ReelStickerLocation;
  return <Page />;
}
