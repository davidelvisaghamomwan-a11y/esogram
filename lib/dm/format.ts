/**
 * Small formatters for the DM screens. Every time, date and duration string the
 * DM UI shows comes from here, so the inbox, the bubbles and the call screens
 * agree.
 */
import type { DmMessage } from '@/lib/dmData';

/** "9:41 AM" — the time under a bubble. */
export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** "2m", "4h", "3d", "12/03" — the compact time in an inbox row. */
export function inboxTime(iso: string): string {
  const then = new Date(iso).getTime();
  const minutes = Math.max(1, Math.floor((Date.now() - then) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'numeric' });
}

/** "Today", "Yesterday" or "4 December" — the divider between days. */
export function dayLabel(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const startOf = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const diff = Math.round((startOf(today) - startOf(date)) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }),
  });
}

/** Same calendar day, for grouping. */
export function sameDay(a: string, b: string): boolean {
  const left = new Date(a);
  const right = new Date(b);
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

/** "0:12" for a voice note or a call. */
export function duration(ms?: number): string {
  const total = Math.max(0, Math.round((ms ?? 0) / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * The one-line preview in the inbox and in message requests. A media or call
 * message says what it is, so the row is useful without a thumbnail.
 */
export function previewOf(message: DmMessage | undefined, mine = false): string {
  if (!message) return 'Say hello';
  if (message.deleted) return 'Message unsent';
  const prefix = mine ? 'You: ' : '';
  switch (message.kind) {
    case 'photo':
      return `${prefix}Sent a photo`;
    case 'video':
      return `${prefix}Sent a video`;
    case 'voice':
      return `${prefix}Voice message${message.durationMs ? ` · ${duration(message.durationMs)}` : ''}`;
    case 'gift':
      return `${prefix}Sent a gift 🎁`;
    case 'poll':
      return `${prefix}Created a poll`;
    case 'question':
      return `${prefix}Asked a question`;
    case 'quiz':
      return `${prefix}Created a quiz`;
    case 'post':
      return `${prefix}Shared a post`;
    case 'reel':
      return `${prefix}Shared a reel`;
    case 'story': {
      if (message.storyLike) return mine ? 'You liked their story' : 'Liked your story';
      const text = message.text ? `: ${message.text}` : '';
      if (message.storyHighlightId) {
        return mine ? `You replied to their highlight${text}` : `Replied to your highlight${text}`;
      }
      return mine ? `You replied to their story${text}` : `Replied to your story${text}`;
    }
    case 'location':
      return `${prefix}Shared ${message.locationName || 'a location'}`;
    case 'live_location':
      return message.liveStopped || (message.liveUntil && new Date(message.liveUntil).getTime() <= Date.now())
        ? `${prefix}Stopped sharing live location`
        : `${prefix}Sharing Live Location`;
    case 'profile':
      return `${prefix}Shared a profile`;
    case 'call':
      if (!message.call) return `${prefix}Call`;
      if (message.call.status === 'missed') return `Missed ${message.call.type} call`;
      if (message.call.status === 'declined') return mine ? 'Call declined' : 'Declined call';
      return mine ? `Outgoing ${message.call.type} call` : `Incoming ${message.call.type} call`;
    case 'link':
      return `${prefix}${message.text ?? 'Shared a link'}`;
    case 'sticker':
      return `${prefix}Sent a sticker`;
    case 'gif':
      return `${prefix}Sent a GIF`;
    case 'disappearing':
      return `${prefix}Disappearing message`;
    default:
      return `${prefix}${message.text ?? ''}`;
  }
}

/** The text of the last reaction on a message, for the "Reacted" preview. */
export function reactionSummary(message: DmMessage): string {
  return Object.keys(message.reactions).filter((emoji) => message.reactions[emoji].length > 0).join(' ');
}

/** True when the message has any media tile for the shared media grid. */
export function isMediaMessage(message: DmMessage): boolean {
  return message.kind === 'photo' || message.kind === 'video' || message.kind === 'gif';
}

/**
 * Split message text into tappable pieces.
 *
 * A link opens the browser, an @mention opens a profile and a #hashtag opens
 * the tag page, so a chat can carry a route without a card.
 */
export type TextToken = { text: string; type: 'text' | 'url' | 'mention' | 'tag' };

export function textTokens(value: string): TextToken[] {
  const pattern = /(https?:\/\/\S+|www\.\S+|@[A-Za-z0-9._]+|#[\p{L}0-9_]+)/gu;
  const tokens: TextToken[] = [];
  let last = 0;
  for (const match of value.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) tokens.push({ text: value.slice(last, index), type: 'text' });
    const piece = match[0];
    const type: TextToken['type'] = piece.startsWith('@')
      ? 'mention'
      : piece.startsWith('#')
        ? 'tag'
        : 'url';
    tokens.push({ text: piece, type });
    last = index + piece.length;
  }
  if (last < value.length) tokens.push({ text: value.slice(last), type: 'text' });
  return tokens.filter((token) => token.text.length > 0);
}
