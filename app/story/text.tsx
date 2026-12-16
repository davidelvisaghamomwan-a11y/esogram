/**
 * Story text tool — /story/text (new Story flow, MAIN).
 *
 * The old text sheet inside StoryEditor is gone. The Editor's Aa / Text tool
 * and a tap on an existing text layer open this route, which renders the new
 * black StoryText screen: gray preview with typing, font pills, colour
 * circles, size slider, align + animation controls, Done saves.
 */
import StoryText from '@/src/screens/StoryText';

export default function StoryTextRoute() {
  return <StoryText />;
}
