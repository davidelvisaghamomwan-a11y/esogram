/**
 * Story GIPHY — /story/giphy (new Story flow, MAIN).
 *
 * Opened from the GIF sticker in the Sticker Tray. The old GIF sticker flow is
 * replaced by the new StoryGiphy screen: empty user photo placeholder, GIPHY
 * header with 4 colored dots, Search GIPHY bar, Trending / Stickers / GIFs
 * tabs, 3-column GIPHY grid with GIPHY badges, and black Done button.
 */
import StoryGiphy from '@/src/screens/StoryGiphy';

export default function StoryGiphyRoute() {
  return <StoryGiphy />;
}
