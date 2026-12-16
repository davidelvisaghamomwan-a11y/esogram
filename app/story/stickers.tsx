/**
 * Story stickers — /story/stickers (new Story flow, MAIN).
 *
 * The old sticker tray inside StoryEditor is gone. The Editor's Sticker tool
 * opens this route, which renders the new StoryStickers screen: empty user
 * photo placeholder box, white bottom sheet, search bar, 4-column grid with
 * exact icon colours, and a sticker editor that places the sticker on top of
 * the photo box on Done.
 */
import StoryStickers from '@/src/screens/StoryStickers';

export default function StoryStickersRoute() {
  return <StoryStickers />;
}
