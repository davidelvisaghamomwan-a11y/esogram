/**
 * Story question sticker — /story/question-sticker (new Story flow, MAIN).
 *
 * Opened from the Question sticker in the Sticker Tray. The old question
 * sticker flow is replaced by the new StoryQuestionSticker screen: empty user
 * photo placeholder, white question card with orange #F97316 header and gray
 * answer box, prompt input with orange chat icon, and orange Done button.
 */
import StoryQuestionSticker from '@/src/screens/StoryQuestionSticker';

export default function StoryQuestionStickerRoute() {
  return <StoryQuestionSticker />;
}
