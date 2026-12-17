/**
 * Story quiz sticker — /story/quiz-sticker (new Story flow, MAIN).
 *
 * Opened from the Quiz sticker in the Sticker Tray. The old quiz sticker flow
 * is replaced by the new StoryQuizSticker screen: empty user photo placeholder,
 * white quiz card with yellow #FACC15 header and colored A/B/C/D circles,
 * question + four option inputs, and yellow Done button.
 */
import StoryQuizSticker from '@/src/screens/StoryQuizSticker';

export default function StoryQuizStickerRoute() {
  return <StoryQuizSticker />;
}
