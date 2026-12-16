/**
 * Story mention sticker — /story/mention-sticker (new Story flow, MAIN).
 *
 * Opened from the Mention sticker in the Sticker Tray. The old mention sticker
 * flow is replaced by the new StoryMentionSticker screen: empty user photo
 * placeholder, purple #9333EA mention pill preview, search people bar, gray
 * avatar rows with purple @, and purple Done button.
 */
import StoryMentionSticker from '@/src/screens/StoryMentionSticker';

export default function StoryMentionStickerRoute() {
  return <StoryMentionSticker />;
}
