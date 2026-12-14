/**
 * The small state changes behind the spec's interactions.
 *
 * Kept as pure functions so a test can prove the rule without a device:
 * a reaction toggles on the second tap, a follow becomes a request for a
 * private account, and a poll vote can change but not double up.
 */

export type FollowState = 'follow' | 'following' | 'requested';

/** The next follow state after one tap. */
export function nextFollow(state: FollowState, isPrivate: boolean): FollowState {
  if (state === 'follow') return isPrivate ? 'requested' : 'following';
  if (state === 'requested') return 'follow';
  return 'follow';
}

/** The label the button shows for a state. */
export function followLabel(state: FollowState): string {
  if (state === 'following') return 'Following';
  if (state === 'requested') return 'Requested';
  return 'Follow';
}

/**
 * Add the emoji, or remove it when the same person taps it twice.
 * The map is keyed by emoji, so one message holds its own map.
 */
export function toggleReaction(
  reactions: Record<string, string[]>,
  emoji: string,
  me: string
): Record<string, string[]> {
  const current = reactions[emoji] ?? [];
  const has = current.includes(me);
  const next = has ? current.filter((name) => name !== me) : [...current, me];
  const copy = { ...reactions };
  if (next.length === 0) delete copy[emoji];
  else copy[emoji] = next;
  return copy;
}

/** How many people picked each emoji on one message. */
export function reactionCounts(reactions: Record<string, string[]>): { emoji: string; count: number }[] {
  return Object.entries(reactions)
    .map(([emoji, people]) => ({ emoji, count: people.length }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count);
}

export type Poll = { options: string[]; votes: number[] };

/** One vote per person, replaceable. */
export function vote(poll: Poll, choice: number, previous: number | null): Poll {
  if (choice < 0 || choice >= poll.options.length) return poll;
  const votes = [...poll.votes];
  if (previous !== null && previous !== choice && votes[previous] > 0) {
    votes[previous] -= 1;
  }
  if (previous !== choice) votes[choice] += 1;
  return { ...poll, votes };
}

/** Share of the votes per option, rounded to a whole percent. */
export function pollPercent(poll: Poll): number[] {
  const total = poll.votes.reduce((sum, value) => sum + value, 0);
  if (total === 0) return poll.votes.map(() => 0);
  return poll.votes.map((value) => Math.round((value / total) * 100));
}

/** True when the tap is in the right half of the screen (next story). */
export function tapSide(x: number, width: number): 'next' | 'previous' {
  return x >= width / 2 ? 'next' : 'previous';
}
