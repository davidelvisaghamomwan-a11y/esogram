/**
 * Polls, questions and quizzes inside a chat.
 *
 * A card is a DM message with `kind: 'poll' | 'question' | 'quiz'` and an
 * `interactionId`. The card state lives here and in `store/pollStore.ts`, so a
 * vote changes the bubble, the detail screen and the results together.
 *
 * Demo seeds: one poll in the Jordan chat, one question from Jordan and one
 * quiz from Alex, each in a DM. A group quiz sits in the Kyoto crew thread.
 */

export type PollOption = {
  id: string;
  text: string;
  /** Usernames of the people who picked it. */
  voters: string[];
};

export type PollDuration = '1h' | '24h' | '7d' | 'never';

export type Poll = {
  id: string;
  threadId: string;
  senderId: string;
  question: string;
  options: PollOption[];
  createdAt: string;
  /** ISO time the poll closes by itself; null for "Never". */
  expiresAt: string | null;
  isClosed: boolean;
  closedBy?: string;
  allowMultiple: boolean;
  votedBy: string[];
};

export type QuestionAnswer = {
  id: string;
  userId: string;
  text: string;
  createdAt: string;
  likes: string[];
};

export type Question = {
  id: string;
  threadId: string;
  senderId: string;
  question: string;
  createdAt: string;
  answers: QuestionAnswer[];
};

export type QuizOption = {
  id: string;
  text: string;
  isCorrect: boolean;
};

export type QuizAnswer = {
  userId: string;
  optionId: string;
  correct: boolean;
  /** Milliseconds left on the timer when they answered. */
  msLeft: number;
  createdAt: string;
};

export type Quiz = {
  id: string;
  threadId: string;
  senderId: string;
  question: string;
  options: QuizOption[];
  /** Seconds to answer. */
  timeLimit: number;
  createdAt: string;
  answers: QuizAnswer[];
};

export const DURATIONS: { key: PollDuration; label: string; ms: number | null }[] = [
  { key: '1h', label: '1 hour', ms: 60 * 60 * 1000 },
  { key: '24h', label: '24 hours', ms: 24 * 60 * 60 * 1000 },
  { key: '7d', label: '7 days', ms: 7 * 24 * 60 * 60 * 1000 },
  { key: 'never', label: 'Never', ms: null },
];

export function durationEnd(ms: number | null, from = Date.now()): string | null {
  return ms === null ? null : new Date(from + ms).toISOString();
}

/** Percent of the votes an option holds, rounded. */
export function optionPercent(votes: number, total: number): number {
  if (!total) return 0;
  return Math.round((votes / total) * 100);
}

export function pollTotal(poll: Poll): number {
  return poll.options.reduce((total, option) => total + option.voters.length, 0);
}

/** The option with the most votes, or undefined on a tie with no votes. */
export function pollWinner(poll: Poll): PollOption | undefined {
  return [...poll.options].sort((a, b) => b.voters.length - a.voters.length)[0];
}

/** True when the poll can no longer take votes. */
export function pollIsOver(poll: Poll): boolean {
  return poll.isClosed || (poll.expiresAt ? new Date(poll.expiresAt).getTime() < Date.now() : false);
}

export function timeLeft(poll: Poll): string {
  if (poll.isClosed) return 'Poll closed';
  if (!poll.expiresAt) return 'No end time';
  const ms = new Date(poll.expiresAt).getTime() - Date.now();
  if (ms <= 0) return 'Poll closed';
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 24) return `${Math.floor(hours / 24)}d left`;
  if (hours >= 1) return `${hours}h left`;
  return `${Math.max(1, Math.floor(ms / 60_000))}m left`;
}

export const DEMO_POLLS: Poll[] = [
  {
    id: 'poll-dinner',
    threadId: 'dm-jordan',
    senderId: 'jordan_hikes',
    question: 'Where should we eat on Friday?',
    options: [
      { id: 'p1', text: 'Pizza place', voters: ['jordan_hikes', 'maya.films'] },
      { id: 'p2', text: 'Ramen bar', voters: ['alex_travels'] },
      { id: 'p3', text: 'Taco stand', voters: ['lina_bakes'] },
    ],
    createdAt: '2026-12-09T08:43:00.000Z',
    expiresAt: '2026-12-11T08:43:00.000Z',
    isClosed: false,
    allowMultiple: false,
    votedBy: ['alex_travels', 'maya.films', 'lina_bakes', 'jordan_hikes'],
  },
  {
    id: 'poll-trail',
    threadId: 'dm-kyoto',
    senderId: 'alex_travels',
    question: 'Which trail next?',
    options: [
      { id: 'k1', text: 'Ridge loop', voters: ['alex_travels', 'jordan_hikes'] },
      { id: 'k2', text: 'Riverside', voters: ['maya.films'] },
    ],
    createdAt: '2026-12-08T18:00:00.000Z',
    expiresAt: '2026-12-15T18:00:00.000Z',
    isClosed: false,
    allowMultiple: false,
    votedBy: ['alex_travels', 'jordan_hikes', 'maya.films'],
  },
];

export const DEMO_QUESTIONS: Question[] = [
  {
    id: 'question-ama',
    threadId: 'dm-jordan',
    senderId: 'jordan_hikes',
    question: 'Ask me anything about the ridge hike',
    createdAt: '2026-12-09T08:50:00.000Z',
    answers: [
      {
        id: 'qa-1',
        userId: 'alex_travels',
        text: 'How cold was it at the top?',
        createdAt: '2026-12-09T08:52:00.000Z',
        likes: ['jordan_hikes'],
      },
    ],
  },
];

export const DEMO_QUIZZES: Quiz[] = [
  {
    id: 'quiz-favourite',
    threadId: 'dm-jordan',
    senderId: 'jordan_hikes',
    question: 'What is my favourite coffee?',
    options: [
      { id: 'q1', text: 'Flat white', isCorrect: false },
      { id: 'q2', text: 'Filter, black', isCorrect: true },
      { id: 'q3', text: 'Oat latte', isCorrect: false },
    ],
    timeLimit: 15,
    createdAt: '2026-12-09T08:55:00.000Z',
    answers: [],
  },
  {
    id: 'quiz-group',
    threadId: 'dm-kyoto',
    senderId: 'alex_travels',
    question: 'How many days in Kyoto?',
    options: [
      { id: 'g1', text: '3 days', isCorrect: false },
      { id: 'g2', text: '5 days', isCorrect: true },
      { id: 'g3', text: '7 days', isCorrect: false },
    ],
    timeLimit: 10,
    createdAt: '2026-12-08T19:30:00.000Z',
    answers: [
      { userId: 'jordan_hikes', optionId: 'g2', correct: true, msLeft: 6200, createdAt: '2026-12-08T19:31:00.000Z' },
      { userId: 'maya.films', optionId: 'g1', correct: false, msLeft: 4000, createdAt: '2026-12-08T19:32:00.000Z' },
    ],
  },
];
