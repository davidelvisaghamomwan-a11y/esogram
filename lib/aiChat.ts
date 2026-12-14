/**
 * The in-app assistant chat: the copy, the prompt chips and the replies.
 *
 * This build has no AI model connected. The replies below are written in
 * advance and picked by the words in the prompt, so the chat screen works
 * offline and without a key. When a model is connected, replace `reply()` and
 * nothing else has to change.
 *
 * The reply text is plain. A line that starts with "- " is drawn as a bullet.
 */
export type AiChatRole = 'user' | 'ai';

export type AiChatMessage = {
  id: string;
  role: AiChatRole;
  text: string;
  createdAt: string;
  /** A generated picture, drawn instead of the text. */
  imageUrl?: string;
  /** The prompt that made the picture. */
  prompt?: string;
};

export const AI_NAME = 'Esogram AI';
export const AI_SUBTITLE = 'Built into Esogram';

/** Shown as chips on the empty screen and beside the input. */
export const WELCOME_PROMPTS = [
  'Imagine me as an astronaut',
  'Help me write a caption',
  'What should I cook tonight?',
] as const;

/** Shown under the newest reply. */
export const FOLLOW_UP_PROMPTS = ['Tell me more', 'Try a different style'] as const;

/** One short line per topic, so a follow-up has something to add. */
const MORE = {
  recipe: 'You can swap the lemon for orange, and add potatoes to the same tray. One tray, 40 minutes, no extra pan.',
  caption:
    'Shorter is often better. Try one word with a full stop. "Sunday." can carry more than a long line.',
  reel: 'Film three short clips of the same moment: the wide shot, the detail, the reaction. Cut them fast on the beat.',
  style: 'Change the light, not the subject: shoot the same scene at golden hour, then at blue hour. Compare the two.',
  general: 'Ask me for a caption, a recipe, or an idea for a reel. I keep it short, and I say when I do not know.',
};

type Topic = keyof typeof MORE;

function topicOf(text: string): Topic | 'none' {
  const words = text.toLowerCase();
  if (/tell me more|more detail|go on|another/.test(words)) return 'general';
  if (/cook|recipe|dinner|lunch|food|chicken|pasta|meal/.test(words)) return 'recipe';
  if (/caption|write|words|say about|description/.test(words)) return 'caption';
  if (/reel|video|film|shoot|edit|clip|idea/.test(words)) return 'reel';
  if (/style|different|look|colour|color|light/.test(words)) return 'style';
  return 'none';
}

/**
 * The reply to one prompt. `lastReply` is the text of the new reply before it,
 * so "tell me more" has a subject.
 */
export function reply(text: string, lastReply = ''): string {
  const prompt = text.trim().toLowerCase();
  const topic = topicOf(prompt);
  const more = moreFor(prompt, topic, lastReply);

  if (/^(hi|hey|hello|yo|good (morning|afternoon|evening))\b/.test(prompt)) {
    return 'Hi! What do you need today? I can help with a caption, a recipe, or an idea for your next reel.';
  }

  if (more) return more;

  if (/imagine|astronaut|picture|photo of me|draw/.test(prompt)) {
    return 'I cannot make pictures in this build yet. The image generator is not connected.\nWhen it is, "imagine me as an astronaut" will use your profile photo as the starting point.';
  }

  if (/thank|thanks|nice|great|perfect/.test(prompt)) {
    return 'Glad it helped. Anything else?';
  }

  if (topic === 'recipe') {
    return 'Lemon herb chicken, one tray:\n- Heat the oven to 400°F (200°C).\n- Rub the chicken with salt, pepper and crushed garlic.\n- Squeeze half a lemon over it and add the slices to the tray.\n- Roast for 35 to 40 minutes, until the juices run clear.\nWant the full method or a different option?';
  }

  if (topic === 'caption') {
    return 'Three caption ideas:\n- "Golden hour, same street, new light."\n- "Small day, big thanks."\n- "Saving this one for the wall."\nTell me the photo and I will write closer to it.';
  }

  if (topic === 'reel') {
    return 'A 15-second reel for that moment:\n- Open on the wide shot, 2 seconds.\n- Cut to a close detail, 3 seconds.\n- Add the reaction or the last step, 6 seconds.\n- End on a still frame with the caption.\nKeep 5 hashtags or fewer.';
  }

  return 'I can help with a caption, a recipe, or an idea for a reel in this build. Ask me one of those, or tap a chip below.';
}

function moreFor(prompt: string, topic: Topic | 'none', lastReply: string): string | null {
  const asksMore = /tell me more|more|go on|another|different|else/.test(prompt);
  if (!asksMore) return null;
  if (topic === 'general') {
    const found = (['recipe', 'caption', 'reel', 'style'] as Topic[]).find((item) =>
      lastReply.toLowerCase().includes(item === 'recipe' ? 'chicken' : item)
    );
    return MORE[found ?? 'general'];
  }
  return MORE[topic === 'none' ? 'general' : topic] ?? MORE.general;
}

/**
 * Image prompts. The spec names two trigger phrases, "me" and "imagine me",
 * so a prompt that starts with "imagine" (or asks for a picture of you) is
 * taken to the image generator instead of the text replies.
 */
export function isImagePrompt(text: string): boolean {
  const prompt = text.trim().toLowerCase();
  return /^imagine\b/.test(prompt) || /\bimagine me\b/.test(prompt) || /^me as\b/.test(prompt);
}

/** The chips on the Imagine canvas, so a picture starts from one tap. */
export const IMAGINE_PROMPTS = [
  'Imagine me as an astronaut',
  'Imagine me in a 1970s film poster',
  'Imagine me as a watercolour painting',
] as const;

/** A new id for a message. Two messages in one tick still differ. */
export function messageId(): string {
  return `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
