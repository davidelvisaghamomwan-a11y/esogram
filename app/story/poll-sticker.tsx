/**
 * Story poll sticker — /story/poll-sticker (new Story flow, MAIN).
 *
 * Opened from the Poll sticker in the Sticker Tray. The old poll sticker flow
 * is replaced by the new StoryPollSticker screen: empty user photo placeholder,
 * white poll card with green #22C55E header and options, question + option
 * inputs, and green Done button.
 */
import StoryPollSticker from '@/src/screens/StoryPollSticker';

export default function StoryPollStickerRoute() {
  return <StoryPollSticker />;
}
